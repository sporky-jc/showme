import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { Types } from "mongoose";
import request from "supertest";
import app from "../app.js";
import Class from "../models/class.js";
import { Sentence } from "../models/sentences.js";
import { ReviewDecision, TEACHERS_DECISIONS, decidedByATeacher } from "../models/reviewDecisions.js";
import { hashShow } from "../models/reviewLine.js";
import { mayAutoDecide } from "../models/decisionGuards.js";
import { newWordsUpdate, saveDecision } from "../models/sentenceWrites.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { LINE_TEST_ID_PREFIX } from "../config/lineTestStudents.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// Decide mode, PR 1 (tasks/decide-mode-plan.md): the guards Scribbles will
// check before deciding, the undo mark that never lets it decide the same
// words again, and who decided. Nothing here decides anything yet.

const decide = (who: { id: string }, body: object) => request(app).patch("/Admin").set("Cookie", sessionCookie(who)).send(body);
const undo = (who: { id: string }, body: object) => request(app).patch("/Admin/undo").set("Cookie", sessionCookie(who)).send(body);

const familyKid = async (n: number) => {
  const parent = await createUser({ id: `google-parent-g${n}`, email: `parent-g${n}@example.com`, role: "grownUp" });
  const family = await Class.create({ code: `GHJK234${n}`, owner: parent._id, main: true, kidCount: 1 });
  const kid = await createUser({
    id: `kid-0000000${n}-0000-0000-0000-00000000000g`,
    firstName: "Brave Otter",
    lastName: undefined,
    email: undefined,
    role: "kid",
    classId: family._id,
  } as never);
  return { family, kid };
};

const asStored = (s: { _id: Types.ObjectId; createdAt: Date; show: string }) => ({ _id: s._id, createdAt: s.createdAt, show: s.show });

describe("mayAutoDecide: who Scribbles may never decide for", () => {
  it("says yes for an ordinary student", async () => {
    const student = await createUser();
    const s = await createSentence(student);
    expect(await mayAutoDecide({ author: s.author, GID: s.GID })).toBe(true);
  });

  it("says yes for a kid whose family isn't paused, and no once it is", async () => {
    const { family, kid } = await familyKid(1);
    const s = await createSentence(kid);
    expect(await mayAutoDecide({ author: s.author, GID: s.GID })).toBe(true);
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    expect(await mayAutoDecide({ author: s.author, GID: s.GID })).toBe(false);
  });

  it.each([
    ["the removed-kid stand-in", REMOVED_KID_ID],
    ["a staging test account", `${TEST_ACCOUNT_PREFIX}someone`],
    ["a line-test student", `${LINE_TEST_ID_PREFIX}7`],
  ])("says no for %s", async (_who, GID) => {
    const student = await createUser();
    expect(await mayAutoDecide({ author: student._id, GID })).toBe(false);
  });

  it("says no when the writer can't be told (no GID, or no author)", async () => {
    const student = await createUser();
    expect(await mayAutoDecide({ author: student._id, GID: undefined })).toBe(false);
    expect(await mayAutoDecide({ author: undefined, GID: student.id })).toBe(false);
  });
});

describe("who decided", () => {
  it("saveDecision writes the decider on the sentence and its record", async () => {
    const student = await createUser();
    const s = await createSentence(student, { show: "My dog's fur felt like warm toast." });
    expect(await saveDecision(asStored(s), "approve", null, "scribbles")).toBe(true);
    const stored = await Sentence.findById(s._id).lean();
    expect(stored?.decidedBy).toBe("scribbles");
    const record = await ReviewDecision.findOne({ sentence: s._id }).lean();
    expect(record?.decidedBy).toBe("scribbles");
  });

  it("a teacher's click through the Teacher page says teacher", async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const s = await createSentence(student);
    expect((await decide(admin, { status: "redo", tip: "showNotTell", sentence: asReviewed(s) })).status).toBe(201);
    expect((await Sentence.findById(s._id).lean())?.decidedBy).toBe("teacher");
    expect((await ReviewDecision.findOne({ sentence: s._id }).lean())?.decidedBy).toBe("teacher");
  });

  it("an undo clears who decided, and a student's edit does too", async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const s = await createSentence(student);
    await decide(admin, { status: "approve", sentence: asReviewed(s) });
    const decided = await Sentence.findById(s._id).lean();
    expect((await undo(admin, { status: "approve", sentence: asReviewed({ _id: s._id, createdAt: decided!.createdAt }) })).status).toBe(201);
    expect((await Sentence.findById(s._id).lean())?.decidedBy).toBeUndefined();
    expect(newWordsUpdate("new words", undefined).$unset).toHaveProperty("decidedBy");
  });
});

describe("the undo mark: Scribbles never decides the same words again", () => {
  const approveThenUndo = async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const s = await createSentence(student, { show: "The snow sparkled like sugar." });
    await decide(admin, { status: "approve", sentence: asReviewed(s) });
    return { admin, s };
  };

  it("an undo marks the words it took back, in the same write", async () => {
    const { admin, s } = await approveThenUndo();
    expect((await undo(admin, { status: "approve", sentence: asReviewed(s) })).status).toBe(201);
    const stored = await Sentence.findById(s._id, { undoneHashes: 1 }).lean();
    expect(stored?.undoneHashes).toEqual([hashShow(s.show)]);
  });

  it("the mark is there even when the decision's record is missing", async () => {
    const { admin, s } = await approveThenUndo();
    await ReviewDecision.deleteMany({ sentence: s._id });
    expect((await undo(admin, { status: "approve", sentence: asReviewed(s) })).status).toBe(201);
    expect((await Sentence.findById(s._id, { undoneHashes: 1 }).lean())?.undoneHashes).toEqual([hashShow(s.show)]);
  });

  it("a send-back's undo marks its words too", async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const s = await createSentence(student, { show: "I was happy." });
    await decide(admin, { status: "redo", tip: "showNotTell", sentence: asReviewed(s) });
    expect((await undo(admin, { status: "redo", sentence: asReviewed(s) })).status).toBe(201);
    expect((await Sentence.findById(s._id, { undoneHashes: 1 }).lean())?.undoneHashes).toEqual([hashShow("I was happy.")]);
  });

  it("a student's edit keeps the marks: editing away and back can't clear them", async () => {
    const { admin, s } = await approveThenUndo();
    await undo(admin, { status: "approve", sentence: asReviewed(s) });
    const student = { id: s.GID };
    const edit = (show: string) => request(app).patch("/MyPage").set("Cookie", sessionCookie(student)).send({ title: s.title, show });
    expect((await edit("Something else entirely.")).status).toBe(201);
    expect((await edit(s.show)).status).toBe(201);
    const stored = await Sentence.findById(s._id, { show: 1, undoneHashes: 1 }).lean();
    expect(stored?.show).toBe(s.show);
    expect(stored?.undoneHashes).toEqual([hashShow(s.show)]);
  });

  it("neither the marks nor who decided reach a browser", async () => {
    const { admin, s } = await approveThenUndo();
    const hash = hashShow(s.show);
    const undone = await undo(admin, { status: "approve", sentence: asReviewed(s) });
    // Decided again, so it's in the gallery, the student's page and the
    // recent decisions, with both fields stored
    const again = await Sentence.findById(s._id).lean();
    await decide(admin, { status: "approve", sentence: asReviewed({ _id: s._id, createdAt: again!.createdAt }) });
    const stored = await Sentence.findById(s._id, { decidedBy: 1, undoneHashes: 1 }).lean();
    expect(stored).toMatchObject({ decidedBy: "teacher", undoneHashes: [hash] });
    const decisions = (await request(app).get("/Admin/decisions").set("Cookie", sessionCookie(admin))).body;
    // Kids' answers: neither
    const kids = [(await request(app).get("/MyPage").set("Cookie", sessionCookie({ id: s.GID }))).body, (await request(app).get("/")).body];
    for (const body of kids) {
      const text = JSON.stringify(body);
      expect(text).not.toContain(hash);
      expect(text).not.toContain("undoneHashes");
      expect(text).not.toContain("decidedBy");
    }
    // Teachers' answers: never the marks; who decided only in Recent
    // decisions (decide mode PR 5), so a teacher can find Scribbles' own
    for (const body of [undone.body, (await request(app).get("/Admin").set("Cookie", sessionCookie(admin))).body, decisions]) {
      const text = JSON.stringify(body);
      expect(text).not.toContain(hash);
      expect(text).not.toContain("undoneHashes");
    }
    expect(JSON.stringify((await request(app).get("/Admin").set("Cookie", sessionCookie(admin))).body)).not.toContain("decidedBy");
  });
});

describe("the shadow report counts only teachers' decisions", () => {
  it("leaves Scribbles' records out", async () => {
    const student = await createUser();
    const a = await createSentence(student, { show: "words a" });
    const b = await createSentence(student, { show: "words b", title: "day2" });
    await saveDecision(asStored(a), "approve", null, "teacher");
    await saveDecision(asStored(b), "approve", null, "scribbles");
    // An older record, from before decidedBy was written, counts as a teacher's
    await ReviewDecision.collection.insertOne({ sentence: b._id, show: "older words", status: "redo", tip: null, decidedAt: new Date() });
    const shows = (await ReviewDecision.find(TEACHERS_DECISIONS).lean()).map((d) => d.show).sort();
    expect(shows).toEqual(["older words", "words a"]);
  });

  it("the report script uses both", () => {
    const script = readFileSync(fileURLToPath(new URL("../scripts/shadow-report.ts", import.meta.url)), "utf8");
    expect(script).toMatch(/ReviewDecision\.find\(TEACHERS_DECISIONS,/);
    expect(script).toMatch(/!decidedByATeacher\(s\)\) continue;/);
  });

  it("its fallback (decisions read from the sentence itself) leaves Scribbles' out too", () => {
    expect(decidedByATeacher({ decidedBy: "scribbles" })).toBe(false);
    expect(decidedByATeacher({ decidedBy: "teacher" })).toBe(true);
    expect(decidedByATeacher({})).toBe(true);
  });
});
