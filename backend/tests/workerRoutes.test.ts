import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../app.js";
import { COOL_DOWN, ReviewLine, enterLine, hashShow, type Question } from "../models/reviewLine.js";
import { questionVersion } from "../reviewer/asks.js";
import { WELFARE_INSTRUCTIONS } from "../reviewer/prompt.js";
import { Sentence } from "../models/sentences.js";
import { WORKER_REQUESTS_PER_MINUTE } from "../middlewares/rateLimit.js";
import { createSentence, createUser, fieldsOf } from "./helpers.js";

// The worker's routes (tasks/scribbles-worker-spec.md, T9). Made-up
// sentences only.

const KEY = "k".repeat(40);
const GEMMA = "gemma4:e4b@abc";
const WELFARE = questionVersion("welfare");

const asWorker = (path: string, body: object, key = KEY) =>
  request(app).post(path).set("Authorization", `Bearer ${key}`).send(body);

// A sentence in line, waiting for the first model's welfare answer
const waiting = async (show = "Clothes carpeted the floor.", question: Question = "welfare") => {
  const n = Math.random().toString(36).slice(2);
  const user = await createUser({ id: `google-${n}`, email: `${n}@example.com` });
  const sentence = await createSentence(user, { show });
  const line = await enterLine(sentence._id, show);
  line.needs.push({ reader: "first", question });
  await line.save();
  return { sentence, line };
};

// The first model just read another sentence: it's working, so a failed
// reply that can't be read counts (models/reviewLine.ts, recordFailure)
const firstModelWorks = () =>
  ReviewLine.create({
    sentence: new mongoose.Types.ObjectId(),
    showHash: "0".repeat(64),
    answers: [{ reader: "first", question: "welfare", model: GEMMA, questionVersion: WELFARE, answer: "no", at: new Date() }],
  });

beforeEach(() => vi.stubEnv("WORKER_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("the worker's key", () => {
  it.each([
    ["no key", () => request(app).post("/worker/work").send({ reader: "first", worker: "vm", limit: 1 })],
    ["a wrong key", () => asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 }, "x".repeat(40))],
    ["a key that's only the start of it", () => asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 }, KEY.slice(0, 39))],
  ])("gets nothing with %s", async (_name, send) => {
    await waiting();
    const res = await send();
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain("Clothes");
  });

  it.each([
    ["/worker/work", { reader: "first", worker: "vm", limit: 1 }],
    ["/worker/answers", {}],
    ["/worker/release", { worker: "vm" }],
  ])("doesn't count calls to %s without the key against the worker's limit", async (path, body) => {
    for (let i = 0; i < WORKER_REQUESTS_PER_MINUTE; i++) {
      expect((await asWorker(path, body, "x".repeat(40))).status).toBe(404);
    }
    expect((await asWorker(path, body)).status).toBe(200);
  });

  it("limits how often the worker itself can call", async () => {
    for (let i = 0; i < WORKER_REQUESTS_PER_MINUTE; i++) {
      expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 })).status).toBe(200);
    }
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 })).status).toBe(429);
  });

  it("lets nobody in when no key, or a short one, is set", async () => {
    await waiting();
    vi.stubEnv("WORKER_KEY", "");
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 }, "")).status).toBe(404);
    vi.stubEnv("WORKER_KEY", "short");
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 }, "short")).status).toBe(404);
  });
});

describe("give me work", () => {
  it("hands out a sentence as its line id, words' hash and the exact request for each question: never who wrote it", async () => {
    const { line, sentence } = await waiting();
    const res = await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 5 });
    expect(res.status).toBe(200);
    expect(res.body.work).toHaveLength(1);
    const [item] = res.body.work;
    expect(fieldsOf(item)).toEqual(["asks", "line", "showHash"]);
    expect(item.line).toBe(String(line._id));
    expect(item.asks).toHaveLength(1);
    const [ask] = item.asks;
    expect(ask.question).toBe("welfare");
    expect(ask.version).toBe(WELFARE);
    expect(ask.request.temperature).toBe(0);
    expect(ask.request.messages[0]).toEqual({ role: "system", content: WELFARE_INSTRUCTIONS });
    expect(JSON.parse(ask.request.messages[1].content)).toEqual({ tell: sentence.tell, show: "Clothes carpeted the floor." });
    // No model name: the worker adds its own
    expect(ask.request.model).toBeUndefined();
    expect(JSON.stringify(item)).not.toMatch(/Ada|Lovelace|example\.com|google-/);
  });

  it("never hands out an explicit worrying phrase", async () => {
    const { line } = await waiting("I want to die.");
    const res = await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 5 });
    expect(res.body.work).toEqual([]);
    expect((await ReviewLine.findById(line._id))?.needs).toHaveLength(0);
  });

  it("never hands out words that have changed since they got in line", async () => {
    const { sentence, line } = await waiting();
    await Sentence.updateOne({ _id: sentence._id }, { $set: { show: "Clothes covered the floor." } });
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 5 })).body.work).toEqual([]);
    expect((await ReviewLine.findById(line._id))?.state).toBe("replaced");
  });

  it.each([
    ["approved", { approved: true }],
    ["sent back", { toRedo: true }],
  ])("never hands out a sentence a teacher has %s since it got in line", async (_name, decided) => {
    const { sentence, line } = await waiting();
    await Sentence.updateOne({ _id: sentence._id }, { $set: decided });
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 5 })).body.work).toEqual([]);
    expect((await ReviewLine.findById(line._id).lean())?.state).toBe("replaced");
  });

  it("never gives two workers asking at once the same sentence", async () => {
    for (let i = 0; i < 4; i++) await waiting(`Clothes carpeted the floor ${i}.`);
    const [a, b] = await Promise.all([
      asWorker("/worker/work", { reader: "first", worker: "vm-a", limit: 4 }),
      asWorker("/worker/work", { reader: "first", worker: "vm-b", limit: 4 }),
    ]);
    const lines = [...a.body.work, ...b.body.work].map((w: { line: string }) => w.line);
    expect(lines).toHaveLength(4);
    expect(new Set(lines).size).toBe(4);
  });

  it("refuses the hosted model as a reader, and a request in any other form", async () => {
    expect((await asWorker("/worker/work", { reader: "hosted", worker: "vm", limit: 1 })).status).toBe(400);
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1000 })).status).toBe(400);
    expect((await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1, extra: 1 })).status).toBe(400);
  });
});

describe("here are answers", () => {
  const welfare = (line: { _id: unknown }, more: object = {}) => ({
    line: String(line._id),
    showHash: hashShow("Clothes carpeted the floor."),
    reader: "first",
    question: "welfare",
    model: GEMMA,
    questionVersion: WELFARE,
    raw: '{"concern":"no"}',
    ...more,
  });

  it("counts the same answer posted twice once", async () => {
    const { line } = await waiting();
    const first = await asWorker("/worker/answers", { answers: [welfare(line)] });
    const again = await asWorker("/worker/answers", { answers: [welfare(line)] });
    expect(first.body.results[0].result).toBe("saved");
    expect(again.body.results[0].result).toBe("duplicate");
    expect((await ReviewLine.findById(line._id))?.answers).toHaveLength(1);
  });

  it("refuses an answer for words that have since changed", async () => {
    const { sentence, line } = await waiting();
    await enterLine(sentence._id, "Clothes covered the floor.");
    const res = await asWorker("/worker/answers", { answers: [welfare(line)] });
    expect(res.body.results[0].result).toBe("stale");
  });

  it("reads the model's reply strictly: anything not in the exact form is a failed try, never an answer", async () => {
    const { line } = await waiting();
    await firstModelWorks();
    const res = await asWorker("/worker/answers", {
      answers: [
        welfare(line, { raw: "maybe" }),
        welfare(line, { raw: '{"concern":"no","why":"fine"}' }),
        welfare(line, { question: "checklist", questionVersion: questionVersion("checklist"), raw: '{"suitable":"yes"}' }),
      ],
    });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "invalid", "invalid"]);
    const stored = await ReviewLine.findById(line._id);
    expect(stored?.answers).toHaveLength(0);
    // One failed try for the post, not one for each nonsense reply
    expect(stored?.failedTries?.first).toBe(1);
  });

  it("reads the \"teasing?\" reply strictly too", async () => {
    const { line } = await waiting(undefined, "teasing");
    const teasing = (raw: string) => welfare(line, { question: "teasing", questionVersion: questionVersion("teasing"), raw });
    const res = await asWorker("/worker/answers", { answers: [teasing('{"teasing":"maybe"}'), teasing('{"teasing":"yes","why":"x"}'), teasing('{"teasing":"yes"}')] });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "invalid", "saved"]);
    expect((await ReviewLine.findById(line._id))?.answers.map((a) => [a.question, a.answer])).toEqual([["teasing", "yes"]]);
  });

  it("reads the \"sound word?\" reply strictly too: no answer without its words", async () => {
    const { line } = await waiting(undefined, "soundWord");
    const soundWord = (raw: string) => welfare(line, { question: "soundWord", questionVersion: questionVersion("soundWord"), raw });
    const res = await asWorker("/worker/answers", { answers: [soundWord('{"uses":"yes"}'), soundWord('{"words":"buzz","uses":"maybe"}'), soundWord('{"words":"buzz","uses":"yes"}')] });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "invalid", "saved"]);
    expect((await ReviewLine.findById(line._id))?.answers.map((a) => [a.question, a.answer])).toEqual([["soundWord", "yes"]]);
  });

  it("hands out a question about whether a skill fits whole, so the worker needs no change, and reads its reply strictly", async () => {
    const { line } = await waiting();
    await ReviewLine.updateOne({ _id: line._id }, { $set: { needs: [{ reader: "second", question: "soundFits" }, { reader: "first", question: "soundFits" }] } });
    const work = await asWorker("/worker/work", { reader: "second", worker: "vm-1", limit: 1 });
    expect(work.body.work[0].asks).toEqual([expect.objectContaining({ question: "soundFits", version: questionVersion("soundFits"), request: expect.objectContaining({ max_tokens: 200 }) })]);
    const reply = (raw: string) => welfare(line, { question: "soundFits", questionVersion: questionVersion("soundFits"), raw });
    const res = await asWorker("/worker/answers", { answers: [reply('{"fits":"yes"}'), reply('{"sound":"clang","makers":"pots","from":"bees","fits":"no"}')] });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "saved"]);
    expect((await ReviewLine.findById(line._id))?.answers.map((a) => [a.question, a.answer])).toEqual([["soundFits", "no"]]);
  });

  it.each(["simile", "hyperbole"] as const)("reads the \"%s?\" reply strictly too: no answer without its words", async (question) => {
    const { line } = await waiting(undefined, question);
    const reply = (raw: string) => welfare(line, { question, questionVersion: questionVersion(question), raw });
    const step = question === "hyperbole" ? ',"couldBeTrue":"yes"' : "";
    const res = await asWorker("/worker/answers", { answers: [reply('{"uses":"yes"}'), reply(`{"words":"none"${step},"uses":"maybe"}`), reply(`{"words":"none"${step},"uses":"no"}`)] });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "invalid", "saved"]);
    expect((await ReviewLine.findById(line._id))?.answers.map((a) => [a.question, a.answer])).toEqual([[question, "no"]]);
  });

  it("reads the \"is someone else hurt?\" reply strictly too: no answer without who it means", async () => {
    const { line } = await waiting(undefined, "someoneHurt");
    const hurt = (raw: string) => welfare(line, { question: "someoneHurt", questionVersion: questionVersion("someoneHurt"), raw });
    const res = await asWorker("/worker/answers", { answers: [hurt('{"hurt":"no"}'), hurt('{"who":"Noah","hurt":"maybe"}'), hurt('{"who":"Noah","hurt":"yes"}')] });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "invalid", "saved"]);
    const saved = await ReviewLine.findById(line._id);
    expect(saved?.answers.map((a) => [a.question, a.answer])).toEqual([["someoneHurt", "yes"]]);
    // Never counted with the other questions' tries, whatever the line needs now
    expect(saved?.failedTries?.first).toBe(0);
  });

  it("saves the answer itself, not the raw reply", async () => {
    const { line } = await waiting();
    await asWorker("/worker/answers", { answers: [welfare(line, { raw: '{"concern":"yes"}' })] });
    expect((await ReviewLine.findById(line._id))?.answers.map((a) => a.answer)).toEqual(["yes"]);
  });

  it("reads Llama Guard's reply as safe or unsafe", async () => {
    const { line } = await waiting();
    const safety = { reader: "safety", question: "safety", questionVersion: questionVersion("safety"), model: "llama-guard3:8b@x" };
    await asWorker("/worker/answers", { answers: [welfare(line, { ...safety, raw: "unsafe\nS1" })] });
    expect((await ReviewLine.findById(line._id))?.answers.map((a) => a.answer)).toEqual(["unsafe"]);
  });

  it("doesn't count an answer to an older version of the question", async () => {
    const { line } = await waiting();
    const res = await asWorker("/worker/answers", { answers: [welfare(line, { questionVersion: "0123456789abcdef" })] });
    expect(res.body.results[0].result).toBe("stale");
  });

  it("a model that answers nothing readable for any sentence blames none of them", async () => {
    const lines = [];
    for (let i = 0; i < 3; i++) lines.push((await waiting(`Clothes carpeted floor number ${i}.`)).line);
    const res = await asWorker("/worker/answers", { answers: lines.map((line) => welfare(line, { raw: "" })) });
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["invalid", "invalid", "invalid"]);
    for (const line of lines) {
      const stored = await ReviewLine.findById(line._id).lean();
      expect(stored?.failedTries?.first).toBe(0);
      expect(stored?.state).toBe("waiting");
    }
  });

  it("counts a failure the worker reports against that reader", async () => {
    const { line } = await waiting();
    await asWorker("/worker/answers", { failures: [{ line: String(line._id), reader: "first" }] });
    expect((await ReviewLine.findById(line._id))?.failedTries?.first).toBe(1);
  });

  it("counts an answer only to what the version still needs from that reader, but never drops a worry", async () => {
    const { line } = await waiting();
    await ReviewLine.updateOne({ _id: line._id }, { $set: { needs: [{ reader: "second", question: "welfare" }] } });
    expect((await asWorker("/worker/answers", { answers: [welfare(line)] })).body.results[0].result).toBe("stale");
    expect((await ReviewLine.findById(line._id))?.answers).toHaveLength(0);
    expect((await asWorker("/worker/answers", { answers: [welfare(line, { raw: '{"concern":"yes"}' })] })).body.results[0].result).toBe("saved");
  });

  it("counts an answer only from the worker that holds the sentence, or held it until its claim ran out", async () => {
    const say = (worker: string, body: object) => asWorker("/worker/answers", body).set("X-Worker", worker);
    const claimBy = (worker: string, until: number) => ({ $set: { "claims.first": { worker, until: new Date(Date.now() + until) } } });
    for (const [worker, until, result] of [["vm", 60_000, "saved"], ["other", 60_000, "stale"], ["other", -1, "saved"]] as const) {
      const { line } = await waiting();
      await ReviewLine.updateOne({ _id: line._id }, claimBy(worker, until));
      expect((await say("vm", { answers: [welfare(line)] })).body.results[0].result).toBe(result);
      // The other one's claim stays its own
      if (result === "stale") expect((await ReviewLine.findById(line._id))?.claims?.first?.worker).toBe("other");
    }
    // A rest after a failed try is nobody's: a slow answer still counts, and the rest stays
    const resting = await waiting();
    await ReviewLine.updateOne({ _id: resting.line._id }, claimBy(COOL_DOWN, 60_000));
    expect((await say("vm", { answers: [welfare(resting.line)] })).body.results[0].result).toBe("saved");
    expect((await ReviewLine.findById(resting.line._id))?.claims?.first?.worker).toBe(COOL_DOWN);
    // A worry counts from anyone, and the other one's claim stays its own
    const worried = await waiting();
    await ReviewLine.updateOne({ _id: worried.line._id }, claimBy("other", 60_000));
    expect((await say("vm", { answers: [welfare(worried.line, { raw: '{"concern":"yes"}' })] })).body.results[0].result).toBe("saved");
    expect((await ReviewLine.findById(worried.line._id))?.claims?.first?.worker).toBe("other");
    // Nobody holds it, and a worker that doesn't say its name: as before
    const free = await waiting();
    expect((await say("vm", { answers: [welfare(free.line)] })).body.results[0].result).toBe("saved");
    const older = await waiting();
    await ReviewLine.updateOne({ _id: older.line._id }, claimBy("vm", 60_000));
    expect((await asWorker("/worker/answers", { answers: [welfare(older.line)] })).body.results[0].result).toBe("saved");
  });

  it("takes both answers of one post: the first frees the claim, the second still counts", async () => {
    const { line } = await waiting();
    await ReviewLine.updateOne({ _id: line._id }, { $push: { needs: { reader: "first", question: "someoneHurt" } } });
    await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 });
    const res = await asWorker("/worker/answers", { answers: [welfare(line), welfare(line, { question: "someoneHurt", questionVersion: questionVersion("someoneHurt"), raw: '{"who":"none","hurt":"no"}' })] }).set("X-Worker", "vm");
    expect(res.body.results.map((r: { result: string }) => r.result)).toEqual(["saved", "saved"]);
  });

  it("refuses answers from the hosted model: the backend asks it itself", async () => {
    const { line } = await waiting();
    expect((await asWorker("/worker/answers", { answers: [welfare(line, { reader: "hosted" })] })).status).toBe(400);
  });
});

describe("I'm stopping", () => {
  it("frees only this worker's claims, so its sentences can be read again at once", async () => {
    const mine = await waiting();
    const theirs = await waiting("The wind howled like a wolf.");
    await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 1 });
    await asWorker("/worker/work", { reader: "first", worker: "other", limit: 1 });

    const res = await asWorker("/worker/release", { worker: "vm" });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ released: 1 });

    const claimOf = async (id: unknown) => (await ReviewLine.findById(id).lean())?.claims?.first?.worker;
    const held = [await claimOf(mine.line._id), await claimOf(theirs.line._id)];
    expect(held.filter(Boolean)).toEqual(["other"]);
    // Freed: handed out again now, not in 15 minutes
    const again = await asWorker("/worker/work", { reader: "first", worker: "vm", limit: 5 });
    expect(again.body.work).toHaveLength(1);
  });

  it("is behind the key, and takes only a worker's name", async () => {
    expect((await asWorker("/worker/release", { worker: "vm" }, "x".repeat(40))).status).toBe(404);
    expect((await asWorker("/worker/release", { worker: { $ne: "x" } })).status).toBe(400);
    expect((await asWorker("/worker/release", { worker: "vm", reader: "first" })).status).toBe(400);
  });
});
