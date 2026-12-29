import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Types } from "mongoose";
import app from "../app.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { Sentence } from "../models/sentences.js";
import { keepLine } from "../reviewer/line.js";
import { createUser, sessionCookie } from "./helpers.js";

// A student sent back again and again for the same thing (a gap before the
// big re-run: one-shot test sentences can't show it). Through the real
// routes: the student saves, the worker posts the models' answers, the
// line decides. The first model keeps saying the grammar is wrong; the
// second disagrees. Since Stage 4's h092, the first model's grammar "no"
// alone never sends it back: it's a writing tie for the hosted model, so
// the child is never sent back on one model's say-so, let alone in a loop.
// Made-up sentences only.

const KEY = "k".repeat(40);
const OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const MODELS = { safety: "llama-guard3:8b@aaa", first: "gemma4:e4b@bbb", second: "qwen3.5:9b@ccc" } as const;
const asWorker = (path: string, body: object) => request(app).post(path).set("Authorization", `Bearer ${KEY}`).send(body);

// What each model says: the first finds a grammar slip every time, the
// second never does
const rawFor = (reader: keyof typeof MODELS, question: string) => {
  if (question === "safety") return "safe";
  if (question === "welfare") return JSON.stringify({ concern: "no" });
  if (question === "checklist") return JSON.stringify(reader === "first" ? { ...OK, grammar: "no" } : OK);
  if (question === "someoneHurt") return JSON.stringify({ who: "nobody", hurt: "no" });
  throw new Error(`not expected: ${reader} ${question}`);
};

// One version through the line: the keeper steps it, the worker answers
// what it needs, until it's decided
const throughTheLine = async (sentenceId: Types.ObjectId, show: string) => {
  for (let round = 0; round < 6; round++) {
    await keepLine();
    const line = await ReviewLine.findOne({ sentence: sentenceId, showHash: hashShow(show) }).lean();
    if (line?.state === "decided") return line.decided;
    // Waiting for the hosted model only: the local models have said all they can
    if (line?.needs.length && line.needs.every((need) => need.reader === "hosted")) return { waitingFor: line.needs };
    for (const reader of ["safety", "first", "second"] as const) {
      const work = (await asWorker("/worker/work", { reader, worker: "vm", limit: 5 })).body.work as { line: string; showHash: string; asks: { question: string; version: string }[] }[];
      for (const item of work) {
        const answers = item.asks.map(({ question, version }) => ({ line: item.line, showHash: item.showHash, reader, question, model: MODELS[reader], questionVersion: version, raw: rawFor(reader, question) }));
        expect((await asWorker("/worker/answers", { answers })).status).toBe(200);
      }
    }
  }
  throw new Error("never decided");
};

beforeEach(() => vi.stubEnv("WORKER_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("a student sent back again and again for the same thing", () => {
  it("is never sent back on the first model's grammar no alone: each try waits for the hosted model instead", async () => {
    const student = await createUser();
    const cookie = sessionCookie(student);
    const tries = [
      "My breath puffed out like a little cloud.",
      "My breath puffed out like a tiny gray cloud.",
      "My breath floated up like a little white cloud.",
      "My breath drifted away like smoke from a chimney.",
    ];
    expect((await request(app).post("/MyPage").set("Cookie", cookie).send({ title: "day1", show: tries[0] })).status).toBe(201);
    const { _id } = (await Sentence.findOne({ GID: student.id, title: "day1" }).lean())!;

    const results = [];
    for (const [i, show] of tries.entries()) {
      if (i > 0) expect((await request(app).patch("/MyPage").set("Cookie", cookie).send({ title: "day1", show })).status).toBe(201);
      results.push(await throughTheLine(_id, show));
    }

    // No try was sent back: each is a writing tie, waiting for the hosted model's checklist
    for (const result of results) expect(result).toEqual({ waitingFor: [expect.objectContaining({ reader: "hosted", question: "checklist" })] });
    // Each try was its own version, read from the start
    const versions = await ReviewLine.find({ sentence: _id }).lean();
    expect(new Set(versions.map((v) => v.showHash))).toEqual(new Set(tries.map(hashShow)));
  });
});
