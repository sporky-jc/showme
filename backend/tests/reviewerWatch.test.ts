import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { CLAIM_MS, COOL_DOWN, COOL_DOWN_MS, ReviewLine } from "../models/reviewLine.js";
import { setReviewerPaused } from "../models/reviewerSwitch.js";
import { Sentence } from "../models/sentences.js";
import { LINE_TEST_ID_PREFIX } from "../reviewer/eval/lineTest.js";
import { watchLine, watchLogEntry, watchMarkdown } from "../reviewer/watch.js";

// The watch on the review line (T13). Made-up lines only: no words at all.

const NOW = new Date("2026-11-28T12:00:00Z");
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000);

const line = (more: object = {}) =>
  ReviewLine.create({ sentence: new mongoose.Types.ObjectId(), showHash: Math.random().toString(16).slice(2), createdAt: minutesAgo(5), ...more });
const answered = (n: number) => ({ reader: "first", question: "welfare", model: "gemma4:e4b@abc", questionVersion: "v", answer: "no", at: minutesAgo(n) });

describe("the watch", () => {
  it("is fine when nothing waits", async () => {
    expect(await watchLine(NOW)).toEqual({ paused: false, waiting: 0, waitingForWorker: 0, oldestWaitMin: null, workerLastSeenMin: null, problems: [] });
  });

  it("is fine while the worker answered lately", async () => {
    await line({ needs: [{ reader: "second", question: "welfare" }] });
    await line({ state: "decided", answers: [answered(10)] });
    expect(await watchLine(NOW)).toMatchObject({ waitingForWorker: 1, workerLastSeenMin: 10, problems: [] });
  });

  it("counts a claim taken lately as seen: a slow model is still working", async () => {
    await line({ needs: [{ reader: "first", question: "welfare" }], claims: { first: { worker: "vm", until: new Date(minutesAgo(4).getTime() + CLAIM_MS) } }, answers: [answered(90)] });
    expect(await watchLine(NOW)).toMatchObject({ workerLastSeenMin: 4, problems: [] });
  });

  it("doesn't count a version resting after a failed try as the worker being seen", async () => {
    await line({ needs: [{ reader: "first", question: "welfare" }], claims: { first: { worker: COOL_DOWN, until: new Date(NOW.getTime() + COOL_DOWN_MS) } }, answers: [answered(31)] });
    expect(await watchLine(NOW)).toMatchObject({ workerLastSeenMin: 31, problems: ["worker-quiet"] });
  });

  it("says the worker is quiet when sentences wait for it and it hasn't been seen for over 30 minutes, or ever", async () => {
    await line({ needs: [{ reader: "safety", question: "safety" }] });
    expect((await watchLine(NOW)).problems).toEqual(["worker-quiet"]);
    await line({ state: "decided", answers: [answered(31)] });
    expect(await watchLine(NOW)).toMatchObject({ workerLastSeenMin: 31, problems: ["worker-quiet"] });
  });

  it("doesn't blame the worker for what only the hosted model is waited on", async () => {
    await line({ needs: [{ reader: "hosted", question: "welfare" }] });
    expect(await watchLine(NOW)).toMatchObject({ waiting: 1, waitingForWorker: 0, problems: [] });
  });

  it("doesn't count a line test's made-up sentences as waiting too long, but still a real one, and still a quiet worker", async () => {
    const madeUp = await Sentence.create({ title: "day1", tell: "It is cold outside.", show: "Brr.", author: new mongoose.Types.ObjectId(), GID: `${LINE_TEST_ID_PREFIX}7`, approved: false, toRedo: false });
    await line({ sentence: madeUp._id, createdAt: minutesAgo(300), needs: [{ reader: "first", question: "welfare" }], answers: [answered(5)] });
    expect(await watchLine(NOW)).toMatchObject({ waitingForWorker: 1, oldestWaitMin: null, problems: [] });
    // A real student's sentence waiting as long is still a problem
    await line({ createdAt: minutesAgo(130), needs: [{ reader: "first", question: "welfare" }] });
    expect(await watchLine(NOW)).toMatchObject({ oldestWaitMin: 130, problems: ["long-wait"] });
  });

  it("still says the worker is quiet when only a line test's sentences wait for it", async () => {
    const madeUp = await Sentence.create({ title: "day1", tell: "It is cold outside.", show: "Brr.", author: new mongoose.Types.ObjectId(), GID: `${LINE_TEST_ID_PREFIX}7`, approved: false, toRedo: false });
    await line({ sentence: madeUp._id, needs: [{ reader: "first", question: "welfare" }], answers: [answered(45)] });
    expect((await watchLine(NOW)).problems).toEqual(["worker-quiet"]);
  });

  it("says a sentence waited too long after 2 hours, and ignores ones not waiting for an answer", async () => {
    await line({ createdAt: minutesAgo(500) }); // waiting, needs nothing: the keeper's next step
    await line({ state: "decided", createdAt: minutesAgo(500) });
    await line({ needs: [{ reader: "hosted", question: "welfare" }], createdAt: minutesAgo(121) });
    expect(await watchLine(NOW)).toMatchObject({ waiting: 1, oldestWaitMin: 121, problems: ["long-wait"] });
  });

  it("still warns while the old reviewer is paused: the pause doesn't stop the review line", async () => {
    // The VM went down overnight while Scribbles was paused on the Teacher page
    await line({ needs: [{ reader: "first", question: "welfare" }], createdAt: minutesAgo(300), answers: [answered(240)] });
    await setReviewerPaused(true);
    expect(await watchLine(NOW)).toMatchObject({ paused: true, workerLastSeenMin: 240, problems: ["worker-quiet", "long-wait"] });
    expect(watchMarkdown(await watchLine(NOW))).toContain("Old reviewer paused on the Teacher page: yes (the review line runs either way)");
  });

  it("writes counts and minutes only", async () => {
    await line({ needs: [{ reader: "first", question: "welfare" }], createdAt: minutesAgo(150) });
    const text = watchMarkdown(await watchLine(NOW));
    expect(text).toContain("looks stuck");
    expect(text).toContain("Oldest has waited: 2.5 h");
    expect(text).toContain("Worker last seen: never");
    expect(text).not.toMatch(/[0-9a-f]{24}/);
  });

  it("writes one log line for the alerts: stuck or ok, with counts only", async () => {
    expect(watchLogEntry(await watchLine(NOW))).toEqual({
      level: "info",
      message: "Scribbles watch: the review line is fine",
      fields: { scribblesWatch: "ok", problems: [], waiting: 0, waitingForWorker: 0, oldestWaitMin: null, workerLastSeenMin: null },
    });
    await line({ needs: [{ reader: "safety", question: "safety" }] });
    const stuck = watchLogEntry(await watchLine(NOW));
    expect(stuck.level).toBe("warn");
    expect(stuck.fields).toMatchObject({ scribblesWatch: "stuck", problems: ["worker-quiet"], waitingForWorker: 1 });
    expect(stuck.message).toBe("Scribbles watch: the review line looks stuck (worker-quiet)");
  });
});
