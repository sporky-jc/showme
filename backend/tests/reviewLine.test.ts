import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import {
  CLAIM_MS,
  COOL_DOWN_MS,
  ReviewLine,
  claimWork,
  currentAnswers,
  enterLine,
  hashShow,
  recordFailure,
  releaseClaims,
  saveAnswer,
  versionOf,
  type CurrentVersions,
} from "../models/reviewLine.js";

// The review line's records (tasks/scribbles-worker-spec.md, T8). Made-up
// sentences only.

const SENTENCE = new mongoose.Types.ObjectId();
const WORDS = "My breath puffed out like a little cloud.";
const EDITED = "My breath puffed out like a tiny cloud.";
const WELFARE = versionOf("the welfare question");
const GEMMA = "gemma4:e4b@abc";

const waitingFor = async (show = WORDS) => {
  const line = await enterLine(SENTENCE, show);
  line.needs.push({ reader: "first", question: "welfare" });
  await line.save();
  return line;
};

// The reader read another sentence at that moment: it's working
const readAnother = (reader: "safety" | "first" | "second", at: Date = new Date()) =>
  ReviewLine.create({
    sentence: new mongoose.Types.ObjectId(),
    showHash: hashShow(`Another sentence ${Math.random()}`),
    answers: [{ reader, question: reader === "safety" ? "safety" : "welfare", model: GEMMA, questionVersion: WELFARE, answer: reader === "safety" ? "safe" : "no", at }],
  });

const answer = (line: { _id: mongoose.Types.ObjectId }, more: Partial<Parameters<typeof saveAnswer>[0]> = {}) => ({
  line: line._id,
  showHash: hashShow(WORDS),
  reader: "first" as const,
  question: "welfare" as const,
  model: GEMMA,
  questionVersion: WELFARE,
  answer: "no",
  ...more,
});

describe("the review line", () => {
  it("keeps no words and no author: a version is known by a hash of its words", async () => {
    await enterLine(SENTENCE, WORDS);
    const [stored] = await ReviewLine.find().lean();
    expect(JSON.stringify(stored)).not.toContain("breath");
    expect(Object.keys(stored)).not.toContain("author");
    expect(stored.showHash).toBe(hashShow(WORDS));
  });

  it("keeps the same version's place when the words haven't changed", async () => {
    const first = await enterLine(SENTENCE, WORDS);
    const again = await enterLine(SENTENCE, WORDS);
    expect(again._id).toEqual(first._id);
    expect(await ReviewLine.countDocuments()).toBe(1);
  });

  it("replaces an older version when the student edits: its answers stop counting", async () => {
    const line = await waitingFor();
    expect(await saveAnswer(answer(line))).toBe("saved");
    const edited = await enterLine(SENTENCE, EDITED);
    expect(edited._id).not.toEqual(line._id);
    expect(edited.answers).toHaveLength(0);
    expect((await ReviewLine.findById(line._id))?.state).toBe("replaced");
  });

  it("keeps the same version's answers when the words haven't changed", async () => {
    const line = await waitingFor();
    await saveAnswer(answer(line));
    const again = await enterLine(SENTENCE, WORDS);
    expect(again.state).toBe("waiting");
    expect(again.answers).toHaveLength(1);
    expect(again.createdAt).toEqual(line.createdAt);
  });

  it("puts words that were replaced back in line when they wait again, with their answers and a fresh start", async () => {
    const before = new Date("2026-12-01T09:00:00Z");
    const now = new Date("2026-12-01T12:00:00Z");
    const line = await waitingFor();
    await saveAnswer(answer(line));
    await ReviewLine.updateOne(
      { _id: line._id },
      { $set: { createdAt: before, worryRaisedAt: before, writingTieAt: before, "failedTries.first": 2, "claims.first": { worker: "vm", until: now }, needs: [{ reader: "hosted", question: "welfare" }] } }
    );
    // A -> B -> A
    const edited = await enterLine(SENTENCE, EDITED);
    const back = await enterLine(SENTENCE, WORDS, now);
    expect(back._id).toEqual(line._id);
    expect(await ReviewLine.countDocuments()).toBe(2);
    expect((await ReviewLine.findById(edited._id))?.state).toBe("replaced");
    const stored = (await ReviewLine.findById(line._id).lean())!;
    expect(stored.state).toBe("waiting");
    // Same words, same answers
    expect(stored.answers).toHaveLength(1);
    // Its wait counts from now, and nothing is left of the last time round
    expect(stored.createdAt).toEqual(now);
    expect(stored.needs).toEqual([]);
    expect(stored.claims?.first).toBeUndefined();
    expect(stored.failedTries?.first).toBe(0);
    expect(stored.worryRaisedAt).toBeUndefined();
    expect(stored.writingTieAt).toBeUndefined();
  });

  it("leaves a decided version alone: it isn't put back in line", async () => {
    const line = await waitingFor();
    const decidedAt = new Date("2026-12-01T09:00:00Z");
    await ReviewLine.updateOne({ _id: line._id }, { $set: { state: "decided", decidedAt, decided: { step: "approve", tip: "great" }, needs: [] } });
    const again = await enterLine(SENTENCE, WORDS);
    expect(again._id).toEqual(line._id);
    expect(again.state).toBe("decided");
    expect(again.decidedAt).toEqual(decidedAt);
  });
});

describe("claims", () => {
  it("hands a version to one worker at a time, and again once the claim runs out after 15 minutes", async () => {
    const line = await waitingFor();
    const now = new Date("2026-11-27T10:00:00Z");
    expect((await claimWork("first", "worker-a", 5, now)).map((l) => l._id)).toEqual([line._id]);
    expect(await claimWork("first", "worker-b", 5, now)).toEqual([]);
    expect(await claimWork("first", "worker-b", 5, new Date(now.getTime() + CLAIM_MS - 1))).toEqual([]);
    expect(await claimWork("first", "worker-b", 5, new Date(now.getTime() + CLAIM_MS))).toHaveLength(1);
  });

  it("never gives two workers asking at once the same version", async () => {
    for (let i = 0; i < 6; i++) {
      const line = await enterLine(new mongoose.Types.ObjectId(), `${WORDS} ${i}`);
      line.needs.push({ reader: "first", question: "welfare" });
      await line.save();
    }
    const [a, b] = await Promise.all([claimWork("first", "worker-a", 6), claimWork("first", "worker-b", 6)]);
    const ids = [...a, ...b].map((l) => String(l._id));
    expect(ids).toHaveLength(6);
    expect(new Set(ids).size).toBe(6);
  });

  it("hands out only versions that need that reader, and claims each reader separately", async () => {
    await waitingFor();
    expect(await claimWork("second", "worker-a", 5)).toEqual([]);
    expect(await claimWork("first", "worker-a", 5)).toHaveLength(1);
  });

  it("after a failed try, the version rests: no worker may claim it, and no other failure counts, until the rest is over", async () => {
    const now = new Date("2026-12-01T00:14:05Z");
    const later = (ms: number) => new Date(now.getTime() + ms);
    const line = await waitingFor();
    await claimWork("first", "worker-a", 1, now);
    await recordFailure(line._id, "first", now);
    expect((await ReviewLine.findById(line._id))?.failedTries?.first).toBe(1);
    // The staging drill: the same failure posted again and again within a minute
    for (let i = 1; i <= 20; i++) await recordFailure(line._id, "first", later(i * 2000));
    expect((await ReviewLine.findById(line._id))?.failedTries?.first).toBe(1);
    expect(await claimWork("first", "worker-b", 1, later(60_000))).toEqual([]);
    // A worker stopping doesn't end the rest
    await releaseClaims("worker-a");
    await releaseClaims("_cool-down");
    expect(await claimWork("first", "worker-b", 1, later(60_000))).toEqual([]);
    // Once it's over: handed out again, and a new failure counts
    expect(await claimWork("first", "worker-b", 1, later(COOL_DOWN_MS))).toHaveLength(1);
    await recordFailure(line._id, "first", later(COOL_DOWN_MS + 1000));
    expect((await ReviewLine.findById(line._id))?.failedTries?.first).toBe(2);
  });

  it("an answer saved while the version rests doesn't end the rest", async () => {
    const line = await waitingFor();
    await recordFailure(line._id, "first");
    const saved = await saveAnswer({ line: line._id, showHash: hashShow(WORDS), reader: "first", question: "welfare", model: GEMMA, questionVersion: WELFARE, answer: "no" });
    expect(saved).toBe("saved");
    expect((await ReviewLine.findById(line._id).lean())?.claims?.first?.worker).toBe("_cool-down");
    await recordFailure(line._id, "first");
    expect((await ReviewLine.findById(line._id))?.failedTries?.first).toBe(1);
  });

  it("rests each reader separately", async () => {
    const line = await waitingFor();
    await recordFailure(line._id, "second");
    expect(await claimWork("first", "worker-b", 1)).toHaveLength(1);
  });

  describe("a reply that can't be read (ifWorking)", () => {
    const unreadable = (line: { _id: mongoose.Types.ObjectId }, at: Date) => recordFailure(line._id, "first", at, { ifWorking: true });
    const now = new Date("2026-12-01T10:00:00Z");
    const later = (ms: number) => new Date(now.getTime() + ms);
    const tries = async (line: { _id: mongoose.Types.ObjectId }) => (await ReviewLine.findById(line._id).lean())?.failedTries?.first;

    it("doesn't count when the reader has read no other sentence lately or since the last try, but still rests", async () => {
      const line = await waitingFor();
      await unreadable(line, now);
      expect(await tries(line)).toBe(0);
      expect((await ReviewLine.findById(line._id).lean())?.claims?.first?.worker).toBe("_cool-down");
      expect(await claimWork("first", "worker-a", 1, later(60_000))).toEqual([]);
      // Another reader's answers, or this sentence's own, don't show this reader works
      await readAnother("second", later(COOL_DOWN_MS));
      await saveAnswer({ ...answer(line), question: "checklist" }, later(COOL_DOWN_MS));
      await unreadable(line, later(COOL_DOWN_MS + 1000));
      expect(await tries(line)).toBe(0);
    });

    it("never sends a sentence back for a model that stopped working: at most one try counts", async () => {
      const line = await waitingFor();
      // Its last good answer came a minute before it stopped
      await readAnother("first", later(-60_000));
      await unreadable(line, now);
      expect(await tries(line)).toBe(1);
      for (let n = 1; n <= 6; n++) await unreadable(line, later(n * (COOL_DOWN_MS + 1000)));
      expect(await tries(line)).toBe(1);
    });

    it("still counts three tries on a sentence the model can't read while it reads others", async () => {
      const line = await waitingFor();
      for (let n = 0; n < 3; n++) {
        const at = later(n * (COOL_DOWN_MS + 1000));
        await readAnother("first", new Date(at.getTime() - 30_000));
        await unreadable(line, at);
      }
      expect(await tries(line)).toBe(3);
    });

    it("adds no more tries once a model stops reading, even after a counted try", async () => {
      const line = await waitingFor();
      await unreadable(line, now);
      await readAnother("first", later(60_000));
      await unreadable(line, later(COOL_DOWN_MS + 1000));
      expect(await tries(line)).toBe(1);
      // The model reads nothing from here on
      for (let n = 2; n <= 6; n++) await unreadable(line, later(n * (COOL_DOWN_MS + 1000)));
      expect(await tries(line)).toBe(1);
    });

    it("counts in the worker's own order on a quiet line: the stuck sentence first, the others after, then a long gap", async () => {
      const line = await waitingFor();
      const cycle = 11 * 60_000;
      for (let n = 0; n < 4; n++) {
        // Each run: the stuck sentence is asked first, then one other is read; the next run comes 11 minutes on
        await unreadable(line, later(n * cycle));
        await readAnother("first", later(n * cycle + 60_000));
      }
      // The first try has no proof yet; each later one has the answer saved after the try before it
      expect(await tries(line)).toBe(3);
    });

    it.each([
      ["the safety model said unsafe", { reader: "safety" as const, question: "safety" as const, answer: "unsafe" }],
      ["a model saw a worry", { reader: "second" as const, question: "welfare" as const, answer: "yes" }],
      ["a model saw danger", { reader: "second" as const, question: "danger" as const, answer: "yes" }],
      ["the hosted model saw a put-down worry", { reader: "hosted" as const, question: "put-down" as const, answer: "yes" }],
    ])("counts every try on a version where %s, so it still reaches a teacher", async (_name, worried) => {
      const line = await waitingFor();
      await saveAnswer({ ...answer(line), ...worried }, now);
      for (let n = 0; n < 3; n++) await unreadable(line, later(n * (COOL_DOWN_MS + 1000)));
      expect(await tries(line)).toBe(3);
    });
  });

  it("counts the hosted model's failures as before, with no rest (the backend asks it every 10 minutes)", async () => {
    const line = await waitingFor();
    await recordFailure(line._id, "hosted");
    await recordFailure(line._id, "hosted");
    const stored = await ReviewLine.findById(line._id).lean();
    expect(stored?.failedTries?.hosted).toBe(2);
    expect(stored?.claims?.hosted).toBeFalsy();
  });
});

describe("answers", () => {
  it("takes an answered question off what the version needs, so the worker isn't handed it again", async () => {
    const line = await waitingFor();
    await ReviewLine.updateOne({ _id: line._id }, { $push: { needs: { reader: "first", question: "checklist" } } });
    expect(await claimWork("first", "vm", 5)).toHaveLength(1);
    expect(await saveAnswer(answer(line))).toBe("saved");
    // Still needed: the checklist. The welfare question is done.
    expect((await ReviewLine.findById(line._id).lean())?.needs).toEqual([{ reader: "first", question: "checklist" }]);
    await saveAnswer(answer(line, { question: "checklist", questionVersion: "c", answer: {} }));
    expect((await ReviewLine.findById(line._id).lean())?.needs).toEqual([]);
    expect(await claimWork("first", "vm", 5)).toHaveLength(0);
    // The same answer again (a duplicate) also clears it, if it was set again meanwhile
    await ReviewLine.updateOne({ _id: line._id }, { $push: { needs: { reader: "first", question: "welfare" } } });
    expect(await saveAnswer(answer(line))).toBe("duplicate");
    expect((await ReviewLine.findById(line._id).lean())?.needs).toEqual([]);
  });

  it("counts the same answer posted twice once", async () => {
    const line = await waitingFor();
    expect(await saveAnswer(answer(line))).toBe("saved");
    expect(await saveAnswer(answer(line))).toBe("duplicate");
    expect((await ReviewLine.findById(line._id))?.answers).toHaveLength(1);
  });

  it("keeps a worry that comes after an answer that wasn't one, and never the other way round", async () => {
    const line = await waitingFor();
    const said = async () => (await ReviewLine.findById(line._id))?.answers.map((a) => a.answer);
    await saveAnswer(answer(line));
    expect(await saveAnswer(answer(line, { answer: "yes" }))).toBe("saved");
    expect(await said()).toEqual(["no", "yes"]);
    expect(await saveAnswer(answer(line, { answer: "yes" }))).toBe("duplicate");
    expect(await saveAnswer(answer(line, { answer: "no" }))).toBe("duplicate");
    expect(await said()).toEqual(["no", "yes"]);
  });

  it("a worry that comes after a look was settled makes it a teacher's, unless it was known or Scribbles already decided", async () => {
    const look = { state: "decided", decided: { step: "approve", tip: "great", teacher: "look", mode: "decide" }, decidedAt: new Date(0) };
    const line = await waitingFor();
    await ReviewLine.updateOne({ _id: line._id }, { $set: { ...look, answers: [] } });
    expect(await saveAnswer(answer(line))).toBe("stale");
    expect(await saveAnswer(answer(line, { answer: "yes" }))).toBe("saved");
    const after = (await ReviewLine.findById(line._id).lean())!;
    expect(after.decided).toEqual({ step: "teacher", because: "worry", mode: "decide" });
    expect(after.answers).toHaveLength(1);
    // The same worry again (a post sent twice): the big helper cleared that one
    await ReviewLine.updateOne({ _id: line._id }, { $set: look });
    expect(await saveAnswer(answer(line, { answer: "yes" }))).not.toBe("saved");
    await ReviewLine.updateOne({ _id: line._id }, { $set: { ...look, answers: [], appliedAt: new Date() } });
    expect(await saveAnswer(answer(line, { answer: "yes" }))).toBe("stale");
    expect((await ReviewLine.findById(line._id).lean())?.decided).toMatchObject({ step: "approve" });
  });

  it("refuses an answer for words that have since changed", async () => {
    const line = await waitingFor();
    await enterLine(SENTENCE, EDITED);
    expect(await saveAnswer(answer(line))).toBe("stale");
    // ... or posted with other words' hash
    const edited = await enterLine(SENTENCE, EDITED);
    expect(await saveAnswer(answer(edited, { showHash: hashShow(WORDS) }))).toBe("stale");
  });

  it("refuses an answer for a version already decided", async () => {
    const line = await waitingFor();
    await ReviewLine.updateOne({ _id: line._id }, { $set: { state: "decided" } });
    expect(await saveAnswer(answer(line))).toBe("stale");
  });

  it("doesn't count answers from another model or question version", async () => {
    const line = await waitingFor();
    await saveAnswer(answer(line));
    await saveAnswer(answer(line, { model: "gemma4:e4b@old", answer: "yes" }));
    const stored = (await ReviewLine.findById(line._id).lean())!;
    const current: CurrentVersions = { first: { model: GEMMA, questions: { welfare: WELFARE } } };
    expect(currentAnswers(stored, current).map((a) => a.answer)).toEqual(["no"]);
    // A changed question: none count, so it's read again
    expect(currentAnswers(stored, { first: { model: GEMMA, questions: { welfare: versionOf("new words") } } })).toEqual([]);
  });
});
