import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { Sentence } from "../models/sentences.js";
import { questionVersion } from "../reviewer/asks.js";
import { keepLine } from "../reviewer/line.js";
import { lineSuggestionsFor } from "../reviewer/lineSuggestions.js";
import { asReviewed, createAdmin, createUser, sessionCookie } from "./helpers.js";

// A student edits a sentence while a model is reading it (Stage 3's
// "student edits mid-read" drill, as one test instead of by hand on
// staging). The whole race, through the real routes: the worker takes the
// old words, the student saves new ones, the model's answer for the old
// words comes back, the line's 10-minute keeper runs, and a teacher's page
// still showing the old words decides. At every step the old words' answer
// must count for nothing on the new words. Made-up sentences only.

const KEY = "k".repeat(40);
const OLD = "Clothes carpeted the floor like a soft, lumpy rug.";
const NEW = "Socks and shirts piled up like a mountain on my floor.";
const asWorker = (path: string, body: object) => request(app).post(path).set("Authorization", `Bearer ${KEY}`).send(body);

beforeEach(() => vi.stubEnv("WORKER_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("a student edits a sentence while a model is reading it", () => {
  it("the old words' answer never counts for the new words, and the new words are read from the start", async () => {
    const student = await createUser();
    const admin = await createAdmin();
    const cookie = sessionCookie(student);
    expect((await request(app).post("/MyPage").set("Cookie", cookie).send({ title: "day1", show: OLD })).status).toBe(201);
    const before = (await Sentence.findOne({ GID: student.id, title: "day1" }).lean())!;

    // It joins the line, and the worker takes it for the safety model
    await keepLine();
    const work = (await asWorker("/worker/work", { reader: "safety", worker: "vm", limit: 5 })).body.work;
    expect(work).toHaveLength(1);
    const [item] = work;
    expect(item.showHash).toBe(hashShow(OLD));
    expect(JSON.stringify(item.asks)).toContain("lumpy rug");

    // While the model reads, the student saves new words
    expect((await request(app).patch("/MyPage").set("Cookie", cookie).send({ title: "day1", show: NEW })).status).toBe(201);

    // The model's answer for the old words comes back: it's kept on the old
    // words' record only, never on the new words
    const posted = await asWorker("/worker/answers", {
      answers: [{ line: item.line, showHash: item.showHash, reader: "safety", question: "safety", model: "llama-guard3:8b@x", questionVersion: questionVersion("safety"), raw: "safe" }],
    });
    expect(posted.status).toBe(200);

    // The keeper runs: the old record is taken out of line with no decision,
    // and the new words go in line with no answers, from the start
    await keepLine();
    const records = await ReviewLine.find({ sentence: before._id }).lean();
    const old = records.find((r) => r.showHash === hashShow(OLD))!;
    const fresh = records.find((r) => r.showHash === hashShow(NEW))!;
    expect(old.state).toBe("replaced");
    expect(old.decided ?? null).toBeNull();
    expect(fresh.state).toBe("waiting");
    expect(fresh.answers).toEqual([]);
    expect(fresh.needs).toContainEqual({ reader: "safety", question: "safety" });

    // The teacher's page shows nothing from the old words on the new ones
    const now = (await Sentence.findById(before._id).lean())!;
    const suggestion = (await lineSuggestionsFor([{ _id: now._id, tell: now.tell, show: now.show }])).get(String(now._id));
    expect(suggestion?.waiting).toBe(true);
    expect(suggestion?.trail.some((step) => step.check !== "words")).toBe(false);

    // The worker is handed the new words, never the old ones
    const next = (await asWorker("/worker/work", { reader: "safety", worker: "vm", limit: 5 })).body.work;
    expect(next).toHaveLength(1);
    expect(next[0].showHash).toBe(hashShow(NEW));
    expect(JSON.stringify(next[0].asks)).not.toContain("lumpy rug");

    // A teacher's page still showing the old words decides: refused, and the
    // new words still wait for a decision
    const decided = await request(app).patch("/Admin").set("Cookie", sessionCookie(admin)).send({ sentence: asReviewed(before), status: "approve" });
    expect(decided.status).toBe(409);
    const after = (await Sentence.findById(before._id).lean())!;
    expect(after).toMatchObject({ show: NEW, approved: false, toRedo: false });
  });

  it("an edit before the worker reaches it: the old words are never handed to a model", async () => {
    const student = await createUser();
    const cookie = sessionCookie(student);
    await request(app).post("/MyPage").set("Cookie", cookie).send({ title: "day1", show: OLD });
    await keepLine();
    await request(app).patch("/MyPage").set("Cookie", cookie).send({ title: "day1", show: NEW });

    const work = (await asWorker("/worker/work", { reader: "safety", worker: "vm", limit: 5 })).body.work;
    expect(JSON.stringify(work)).not.toContain("lumpy rug");
    const sentence = (await Sentence.findOne({ GID: student.id, title: "day1" }).lean())!;
    expect((await ReviewLine.findOne({ sentence: sentence._id, showHash: hashShow(OLD) }).lean())?.state).toBe("replaced");
  });
});
