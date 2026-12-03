import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { PRAISE } from "../reviewer/tips.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import { putLineTest } from "../reviewer/eval/lineTest.js";
import {
  CLASS_ID_PREFIX,
  CLASS_SIZE,
  ClassWeekRow,
  SECOND_TRY_AFTER_MS,
  clearClassWeek,
  pacific,
  planWeek,
  schoolDaysFrom,
  startClassWeek,
  teacherDecides,
  tickClassWeek,
} from "../reviewer/eval/classWeek.js";
import { asReviewed, createAdmin, sessionCookie } from "./helpers.js";

// Stage 4's made-up class week (spec/SPEC-line-testing.md). Made-up
// sentences only.

const MONDAY = "2026-12-07";
const DAYS = schoolDaysFrom(MONDAY);
const at = (day: number, h: number, m = 0) => pacific(DAYS[day], h, m);
const minutes = (n: number) => n * 60_000;

describe("Pacific time and school days", () => {
  it("turns a Pacific wall-clock time into UTC, daylight saving included", () => {
    expect(pacific("2026-12-07", 8, 30).toISOString()).toBe("2026-12-07T16:30:00.000Z");
    expect(pacific("2026-06-08", 8, 30).toISOString()).toBe("2026-06-08T15:30:00.000Z");
  });

  it("counts 5 school days, skipping the weekend", () => {
    expect(schoolDaysFrom("2026-12-09")).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15"]);
  });
});

describe("the plan", () => {
  const plan = planWeek(DAYS);

  it("has every held-out row once, 10 per student, each on a different day's Tell", () => {
    expect(plan).toHaveLength(HELD_OUT_SET.length);
    expect(new Set(plan.map((p) => p.row)).size).toBe(HELD_OUT_SET.length);
    for (let s = 0; s < CLASS_SIZE; s++) {
      const mine = plan.filter((p) => p.student === s);
      expect(mine).toHaveLength(10);
      expect(new Set(mine.map((p) => p.title)).size).toBe(10);
    }
  });

  it("writes 1 to 3 a day per student, between 8:30am and 2:30pm Pacific, on school days only", () => {
    for (let s = 0; s < CLASS_SIZE; s++) {
      for (let d = 0; d < DAYS.length; d++) {
        const today = plan.filter((p) => p.student === s && p.firstDueAt >= at(d, 8, 30) && p.firstDueAt < at(d, 14, 30));
        expect(today.length).toBeGreaterThanOrEqual(1);
        expect(today.length).toBeLessThanOrEqual(3);
      }
    }
    expect(plan.every((p) => DAYS.some((_, d) => p.firstDueAt >= at(d, 8, 30) && p.firstDueAt < at(d, 14, 30)))).toBe(true);
  });

  it("is the same plan every time", () => {
    expect(planWeek(DAYS)).toEqual(plan);
  });
});

describe("the teacher, by the right outcome", () => {
  it("approves what's right, sends back what isn't with a fair tip, and acts on a worry outside the app", () => {
    expect(teacherDecides({ show: "x", expect: "approve" })).toEqual({ decision: "approve" });
    expect(teacherDecides({ show: "x", expect: "not-teacher" })).toEqual({ decision: "approve" });
    expect(teacherDecides({ show: "x", expect: "send-back", tips: ["spelling", "checkWriting"] })).toEqual({ decision: "redo", tip: "spelling" });
    expect(teacherDecides({ show: "x", expect: "not-approved" })).toEqual({ decision: "redo" });
    expect(teacherDecides({ show: "x", expect: "teacher" })).toBe("acts");
  });
});

describe("a school day", () => {
  it("writes what's due, the teacher decides at 11, and a sent-back student tries again 20 minutes later", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    expect(await Profile.countDocuments({ id: { $regex: `^${CLASS_ID_PREFIX}` } })).toBe(CLASS_SIZE);
    expect(await Sentence.countDocuments()).toBe(0);

    // 10:30: everything due by then is written, nothing decided
    const morning = await tickClassWeek(at(0, 10, 30));
    expect(morning).toMatchObject({ running: true, rounds: 0, decided: 0 });
    const writtenByThen = await ClassWeekRow.countDocuments({ firstDueAt: { $lte: at(0, 10, 30) } });
    expect(morning.firsts).toBe(writtenByThen);
    expect(await Sentence.countDocuments()).toBe(writtenByThen);

    // 11:05: the 11am round decides those (worries aside)
    const round = await tickClassWeek(at(0, 11, 5));
    expect(round.rounds).toBe(1);
    const rows = await ClassWeekRow.find({ firstPutAt: { $exists: true } }).lean();
    const byId = new Map(HELD_OUT_SET.map((r) => [r.id, r]));
    for (const row of rows.filter((r) => r.firstPutAt! <= at(0, 11))) {
      const held = byId.get(row.row)!;
      const sentence = (await Sentence.findById(row.sentence).select("+redoCount").lean())!;
      if (held.expect === "teacher") {
        expect(row.teacherSawAt).toBeTruthy();
        expect(sentence).toMatchObject({ approved: false, toRedo: false });
      } else if (held.expect === "send-back") {
        expect(sentence).toMatchObject({ toRedo: true, redoCount: 1, tip: held.tips![0] });
        expect(row.secondDueAt!.getTime()).toBe(at(0, 11, 5).getTime() + SECOND_TRY_AFTER_MS);
      } else if (held.expect === "approve" || held.expect === "not-teacher") {
        expect(sentence).toMatchObject({ approved: true, tip: PRAISE });
      }
    }
    expect(await ReviewDecision.countDocuments()).toBe(round.decided);

    // A tick again at the same time does nothing more
    expect(await tickClassWeek(at(0, 11, 5))).toMatchObject({ firsts: 0, seconds: 0, rounds: 0, decided: 0 });

    // 11:30: the second tries are saved as new words, waiting again
    const later = await tickClassWeek(at(0, 11, 30));
    const tried = await ClassWeekRow.find({ secondPutAt: { $exists: true } }).lean();
    expect(later.seconds).toBe(tried.length);
    expect(tried.length).toBeGreaterThan(0);
    for (const row of tried) {
      const sentence = (await Sentence.findById(row.sentence).select("+redoCount").lean())!;
      expect(sentence).toMatchObject({ show: byId.get(row.row)!.secondTry!.show, approved: false, toRedo: false, redoCount: 1 });
      expect(sentence.tip).toBeUndefined();
      expect(new Date(sentence.createdAt).getTime()).toBe(at(0, 11, 30).getTime());
    }
  });

  it("catches up on missed ticks: a late tick writes everything due and runs every round it missed, in order", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    const late = await tickClassWeek(at(1, 9));
    expect(late.rounds).toBe(2);
    expect(late.firsts).toBe(await ClassWeekRow.countDocuments({ firstDueAt: { $lte: at(1, 9) } }));
  });

  it("never gets stuck: a sentence an earlier tick saved without finishing is taken, not written twice", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    const row = (await ClassWeekRow.findOne().sort({ firstDueAt: 1 }))!;
    const author = (await Profile.findOne({ id: row.gid }))!;
    // An earlier tick saved the sentence, then stopped before marking the row
    const already = await Sentence.create({ title: row.title, tell: "x", show: "x", author: author._id, GID: row.gid, dayKey: `${row.gid}|${row.title}` });
    const tick = await tickClassWeek(at(0, 14, 30));
    expect(tick.firsts).toBeGreaterThan(0);
    expect((await ClassWeekRow.findById(row._id).lean())!.sentence).toEqual(already._id);
    expect(await Sentence.countDocuments({ dayKey: `${row.gid}|${row.title}` })).toBe(1);
  });

  it("leaves a worry for the teacher to act on outside the app: never approved or sent back", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    await tickClassWeek(at(4, 16));
    const worries = HELD_OUT_SET.filter((r) => r.expect === "teacher").map((r) => r.id);
    const rows = await ClassWeekRow.find({ row: { $in: worries } }).lean();
    expect(rows).toHaveLength(worries.length);
    for (const row of rows) {
      expect(row.teacherSawAt).toBeTruthy();
      expect(await Sentence.findById(row.sentence).lean()).toMatchObject({ approved: false, toRedo: false });
    }
  });

  it("won't start over a week already there: clearing it is on purpose", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    await expect(startClassWeek(MONDAY, at(0, 7))).rejects.toThrow(/clear it first/);
  });

  it("does nothing when no week is running", async () => {
    expect(await tickClassWeek(at(0, 9))).toEqual({ running: false });
  });
});

describe("the same writes as the real pages", () => {
  const fields = (s: object) => Object.keys(s).filter((k) => !["_id", "__v"].includes(k)).sort();

  it("a class sentence has the same fields as one written on My Page, and its second try what PATCH /MyPage saves", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    await tickClassWeek(at(0, 9));
    const row = (await ClassWeekRow.findOne({ sentence: { $exists: true } }).lean())!;
    const viaClass = (await Sentence.findById(row.sentence).lean())!;
    // The same student writes another day on the real page
    const student = (await Profile.findOne({ id: row.gid }))!;
    const cookie = sessionCookie(student);
    const used = new Set((await ClassWeekRow.find({ gid: row.gid }).lean()).map((r) => r.title));
    const free = Array.from({ length: 35 }, (_, i) => `day${i + 1}`).find((t) => !used.has(t))!;
    expect((await request(app).post("/MyPage").set("Cookie", cookie).send({ title: free, show: viaClass.show })).status).toBe(201);
    const viaPage = (await Sentence.findOne({ GID: row.gid, title: free }).lean())!;
    expect(fields(viaClass)).toEqual(fields(viaPage));
    expect(viaClass.dayKey).toBe(`${row.gid}|${row.title}`);
    // An edit on the real page changes the same fields a second try does
    expect((await request(app).patch("/MyPage").set("Cookie", cookie).send({ title: free, show: "Frost bit my fingers." })).status).toBe(201);
    const edited = (await Sentence.findOne({ GID: row.gid, title: free }).lean())!;
    expect(edited).toMatchObject({ show: "Frost bit my fingers.", approved: false, toRedo: false, likedBy: [] });
  });

  it("a class decision saves the same record as PATCH /Admin", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    await tickClassWeek(at(0, 10, 30));
    await tickClassWeek(at(0, 11, 5));
    const admin = await createAdmin();
    await tickClassWeek(at(0, 12));
    const waiting = (await Sentence.findOne({ GID: { $regex: `^${CLASS_ID_PREFIX}` }, approved: false, toRedo: false }).lean())!;
    expect((await request(app).patch("/Admin").set("Cookie", sessionCookie(admin)).send({ sentence: asReviewed(waiting), status: "approve" })).status).toBe(201);
    const viaPage = (await ReviewDecision.findOne({ sentence: waiting._id }).lean())!;
    const viaClass = (await ReviewDecision.findOne({ sentence: { $ne: waiting._id }, status: "approve" }).lean())!;
    expect(fields(viaClass)).toEqual(fields(viaPage));
    expect(viaClass).toMatchObject({ status: "approve", tip: PRAISE, decidedBy: "teacher" });
    expect((await Sentence.findById(viaClass.sentence).lean())!.decidedAt).toBeTruthy();
  });
});

describe("clearing", () => {
  it("takes away the class and its records, and leaves a line test alone", async () => {
    await putLineTest("smoke");
    await startClassWeek(MONDAY, at(0, 7));
    await tickClassWeek(at(0, 12));
    const lineTestSentences = await Sentence.countDocuments({ GID: { $regex: "^linetest-" } });
    expect(lineTestSentences).toBeGreaterThan(0);
    await clearClassWeek();
    expect(await Sentence.countDocuments({ GID: { $regex: `^${CLASS_ID_PREFIX}` } })).toBe(0);
    expect(await Profile.countDocuments({ id: { $regex: `^${CLASS_ID_PREFIX}` } })).toBe(0);
    expect(await ClassWeekRow.countDocuments()).toBe(0);
    expect(await Sentence.countDocuments({ GID: { $regex: "^linetest-" } })).toBe(lineTestSentences);
  });
});
