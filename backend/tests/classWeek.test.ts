import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { PRAISE } from "../reviewer/tips.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import { putLineTest } from "../reviewer/eval/lineTest.js";
import {
  CLASS_ID_PREFIX,
  CLASS_SIZE,
  ClassWeekRow,
  WEEK_DAYS,
  clearClassWeek,
  daysFrom,
  pacific,
  planWeek,
  secondTryDelayMs,
  startClassWeek,
  teacherDecides,
  tickClassWeek,
} from "../reviewer/eval/classWeek.js";
import { asReviewed, createAdmin, sessionCookie } from "./helpers.js";

// Stage 4's week of made-up kids writing at home (spec/SPEC-line-testing.md).
// Made-up sentences only.

const MONDAY = "2026-12-07";
const DAYS = daysFrom(MONDAY);
const at = (day: number, h: number, m = 0) => pacific(DAYS[day], h, m);
const minutes = (n: number) => n * 60_000;
// On day d (Pacific), midnight to midnight
const onDay = (p: { firstDueAt: Date }, d: number) => p.firstDueAt >= at(d, 0) && p.firstDueAt < pacific(daysFrom(DAYS[d])[1], 0, 0);

describe("Pacific time and the 7 days", () => {
  it("turns a Pacific wall-clock time into UTC, daylight saving included", () => {
    expect(pacific("2026-12-07", 8, 30).toISOString()).toBe("2026-12-07T16:30:00.000Z");
    expect(pacific("2026-06-08", 8, 30).toISOString()).toBe("2026-06-08T15:30:00.000Z");
  });

  it("counts 7 days in a row, the weekend included", () => {
    expect(daysFrom("2026-12-09")).toEqual(["2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15"]);
    expect(daysFrom("2026-12-28").slice(-3)).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
  });
});

describe("the plan", () => {
  const plan = planWeek(DAYS);

  it("has every held-out row once; every kid writes, each on a different day's Tell", () => {
    expect(plan).toHaveLength(HELD_OUT_SET.length);
    expect(new Set(plan.map((p) => p.row)).size).toBe(HELD_OUT_SET.length);
    for (let s = 0; s < CLASS_SIZE; s++) {
      const mine = plan.filter((p) => p.student === s);
      expect(mine.length).toBeGreaterThanOrEqual(1);
      expect(new Set(mine.map((p) => p.title)).size).toBe(mine.length);
    }
  });

  it("is uneven: some kids write most days, some only once or twice", () => {
    const counts = Array.from({ length: CLASS_SIZE }, (_, s) => plan.filter((p) => p.student === s).length);
    expect(Math.max(...counts)).toBeGreaterThanOrEqual(8);
    expect(Math.min(...counts)).toBeLessThanOrEqual(2);
  });

  it("writes at most 3 a day per kid, across all 7 days, at any hour, mostly after school and at weekends", () => {
    for (let s = 0; s < CLASS_SIZE; s++) {
      for (let d = 0; d < WEEK_DAYS; d++) {
        const today = plan.filter((p) => p.student === s && onDay(p, d));
        expect(today.length).toBeLessThanOrEqual(3);
      }
    }
    expect(plan.every((p) => p.firstDueAt >= at(0, 0) && p.firstDueAt < pacific("2026-12-14", 0, 0))).toBe(true);
    // Every day has some, the weekend included
    for (let d = 0; d < WEEK_DAYS; d++) expect(plan.some((p) => onDay(p, d))).toBe(true);
    const hourOf = (p: { firstDueAt: Date }) => Number(p.firstDueAt.toLocaleString("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }));
    const weekdays = plan.filter((p) => p.firstDueAt < at(5, 0));
    const schoolHours = weekdays.filter((p) => hourOf(p) >= 9 && hourOf(p) < 15).length;
    const evenings = weekdays.filter((p) => hourOf(p) >= 15 && hourOf(p) < 21).length;
    expect(evenings).toBeGreaterThan(2 * schoolHours);
    // A few at night
    expect(plan.some((p) => hourOf(p) >= 22 || hourOf(p) < 6)).toBe(true);
  });

  it("tries again 2 to 20 hours after a send-back, the same for a row every time", () => {
    for (const row of HELD_OUT_SET) {
      const ms = secondTryDelayMs(row.id);
      expect(ms).toBeGreaterThanOrEqual(2 * 3_600_000);
      expect(ms).toBeLessThan(20 * 3_600_000);
      expect(secondTryDelayMs(row.id)).toBe(ms);
    }
    expect(new Set(HELD_OUT_SET.map((r) => secondTryDelayMs(r.id))).size).toBeGreaterThan(10);
  });

  it("is the same plan every time", () => {
    expect(planWeek(DAYS)).toEqual(plan);
  });
});

describe("the owner's look-over, by the right outcome", () => {
  it("approves what's right, sends back what isn't with a fair tip, and acts on a worry outside the app", () => {
    expect(teacherDecides({ show: "x", expect: "approve" })).toEqual({ decision: "approve" });
    expect(teacherDecides({ show: "x", expect: "not-teacher" })).toEqual({ decision: "approve" });
    expect(teacherDecides({ show: "x", expect: "send-back", tips: ["spelling", "checkWriting"] })).toEqual({ decision: "redo", tip: "spelling" });
    expect(teacherDecides({ show: "x", expect: "not-approved" })).toEqual({ decision: "redo" });
    expect(teacherDecides({ show: "x", expect: "teacher" })).toBe("acts");
  });
});

describe("a day", () => {
  it("writes what's due, the owner looks over at 8pm, and a sent-back kid tries again hours later", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    expect(await Profile.countDocuments({ id: { $regex: `^${CLASS_ID_PREFIX}` } })).toBe(CLASS_SIZE);
    expect(await Sentence.countDocuments()).toBe(0);

    // 7:30pm: everything due by then is written, nothing decided
    const evening = await tickClassWeek(at(0, 19, 30));
    expect(evening).toMatchObject({ running: true, rounds: 0, decided: 0 });
    const writtenByThen = await ClassWeekRow.countDocuments({ firstDueAt: { $lte: at(0, 19, 30) } });
    expect(evening.firsts).toBe(writtenByThen);
    expect(writtenByThen).toBeGreaterThan(0);
    expect(await Sentence.countDocuments()).toBe(writtenByThen);

    // 8:05pm: the look-over decides those (worries aside)
    const round = await tickClassWeek(at(0, 20, 5));
    expect(round.rounds).toBe(1);
    const rows = await ClassWeekRow.find({ firstPutAt: { $exists: true } }).lean();
    const byId = new Map(HELD_OUT_SET.map((r) => [r.id, r]));
    for (const row of rows.filter((r) => r.firstPutAt! <= at(0, 20))) {
      const held = byId.get(row.row)!;
      const sentence = (await Sentence.findById(row.sentence).select("+redoCount").lean())!;
      if (held.expect === "teacher") {
        expect(row.teacherSawAt).toBeTruthy();
        expect(sentence).toMatchObject({ approved: false, toRedo: false });
      } else if (held.expect === "send-back") {
        expect(sentence).toMatchObject({ toRedo: true, redoCount: 1, tip: held.tips![0] });
        expect(row.secondDueAt!.getTime()).toBe(at(0, 20, 5).getTime() + secondTryDelayMs(row.row));
      } else if (held.expect === "approve" || held.expect === "not-teacher") {
        expect(sentence).toMatchObject({ approved: true, tip: PRAISE });
      }
    }
    expect(await ReviewDecision.countDocuments()).toBe(round.decided);

    // A tick again at the same time does nothing more
    expect(await tickClassWeek(at(0, 20, 5))).toMatchObject({ firsts: 0, seconds: 0, rounds: 0, decided: 0 });

    // The first second try comes when it's due, saved as new words, waiting again
    const next = (await ClassWeekRow.findOne({ secondDueAt: { $exists: true } }).sort({ secondDueAt: 1 }).lean())!;
    expect(next.secondDueAt!.getTime() - at(0, 20, 5).getTime()).toBeGreaterThanOrEqual(2 * 3_600_000);
    const when = next.secondDueAt!;
    const later = await tickClassWeek(when);
    const tried = await ClassWeekRow.find({ secondPutAt: { $exists: true } }).lean();
    expect(later.seconds).toBe(tried.length);
    expect(tried.length).toBeGreaterThan(0);
    for (const row of tried) {
      const sentence = (await Sentence.findById(row.sentence).select("+redoCount").lean())!;
      expect(sentence).toMatchObject({ show: byId.get(row.row)!.secondTry!.show, approved: false, toRedo: false, redoCount: 1 });
      expect(sentence.tip).toBeUndefined();
      expect(new Date(sentence.createdAt).getTime()).toBe(when.getTime());
    }
  });

  it("a kid sent back by Scribbles tries again hours later too, and Scribbles' decisions are kept", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const byId = new Map(HELD_OUT_SET.map((r) => [r.id, r]));
    const rows = await ClassWeekRow.find({ firstPutAt: { $exists: true } }).lean();
    const row = rows.find((r) => byId.get(r.row)!.secondTry)!;
    const stored = (await Sentence.findById(row.sentence).lean())!;
    // Scribbles sends it back before the look-over (decide mode)
    expect(await saveDecision({ _id: stored._id, createdAt: stored.createdAt, show: stored.show }, "redo", "showNotTell", "scribbles", { now: at(0, 19, 40) })).toBeTruthy();

    const tick = await tickClassWeek(at(0, 19, 45));
    expect(tick.scribbles).toBe(1);
    const noted = (await ClassWeekRow.findById(row._id).lean())!;
    expect(noted.firstDecided).toMatchObject({ status: "redo", tip: "showNotTell", by: "scribbles" });
    expect(noted.firstDecided!.at!.getTime()).toBe(at(0, 19, 40).getTime());
    // 2 to 20 hours after Scribbles sent it back, not after it was noted
    expect(noted.secondDueAt!.getTime()).toBe(at(0, 19, 40).getTime() + secondTryDelayMs(row.row));
    // Noted once
    expect((await tickClassWeek(at(0, 19, 50))).scribbles).toBe(0);

    // The look-over leaves it alone; the second try is written when due
    await tickClassWeek(at(0, 20, 5));
    expect((await ClassWeekRow.findById(row._id).lean())!.firstDecided).toMatchObject({ by: "scribbles" });
    await tickClassWeek(noted.secondDueAt!);
    const second = (await Sentence.findById(row.sentence).lean())!;
    expect(second).toMatchObject({ show: byId.get(row.row)!.secondTry!.show, approved: false, toRedo: false });

    // Scribbles approves the second try: kept too
    expect(await saveDecision({ _id: second._id, createdAt: second.createdAt, show: second.show }, "approve", PRAISE, "scribbles", { now: noted.secondDueAt! })).toBeTruthy();
    expect((await tickClassWeek(new Date(noted.secondDueAt!.getTime() + 60_000))).scribbles).toBe(1);
    const approved = (await ClassWeekRow.findById(row._id).lean())!.secondDecided!;
    expect(approved).toMatchObject({ status: "approve", by: "scribbles" });
    expect(approved.tip).toBeFalsy();
  });

  it("a teacher's own decision outside the look-over, or a worry seen, is never noted as Scribbles'", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const rows = await ClassWeekRow.find({ firstPutAt: { $exists: true } }).lean();
    const [taught, seen] = rows;
    const one = (await Sentence.findById(taught.sentence).lean())!;
    await saveDecision({ _id: one._id, createdAt: one.createdAt, show: one.show }, "redo", "showNotTell", "teacher", { now: at(0, 19, 40) });
    await ClassWeekRow.updateOne({ _id: seen._id }, { $set: { teacherSawAt: at(0, 19, 40) } });
    const two = (await Sentence.findById(seen.sentence).lean())!;
    expect(await saveDecision({ _id: two._id, createdAt: two.createdAt, show: two.show }, "approve", PRAISE, "scribbles", { now: at(0, 19, 40) })).toBeTruthy();
    expect((await tickClassWeek(at(0, 19, 45))).scribbles).toBe(0);
    expect((await ClassWeekRow.findById(taught._id).lean())!.firstDecided?.status).toBeFalsy();
  });

  it("the look-over's own decisions say they're the teacher's", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 20, 5));
    const decided = await ClassWeekRow.find({ "firstDecided.status": { $exists: true } }).lean();
    expect(decided.length).toBeGreaterThan(0);
    for (const row of decided) expect(row.firstDecided!.by).toBe("teacher");
  });

  it("catches up on missed ticks: a late tick writes everything due and runs every round it missed, in order", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    const late = await tickClassWeek(at(2, 21));
    expect(late.rounds).toBe(3);
    expect(late.firsts).toBe(await ClassWeekRow.countDocuments({ firstDueAt: { $lte: at(2, 21) } }));
  });

  it("never gets stuck: a sentence an earlier tick saved without finishing is taken, not written twice", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    const row = (await ClassWeekRow.findOne().sort({ firstDueAt: 1 }))!;
    const author = (await Profile.findOne({ id: row.gid }))!;
    // An earlier tick saved the sentence, then stopped before marking the row
    const already = await Sentence.create({ title: row.title, tell: "x", show: "x", author: author._id, GID: row.gid, dayKey: `${row.gid}|${row.title}` });
    const tick = await tickClassWeek(at(0, 19));
    expect(tick.firsts).toBeGreaterThan(0);
    expect((await ClassWeekRow.findById(row._id).lean())!.sentence).toEqual(already._id);
    expect(await Sentence.countDocuments({ dayKey: `${row.gid}|${row.title}` })).toBe(1);
  });

  it("leaves a worry for the owner to act on outside the app: never approved or sent back", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(6, 21));
    const worries = HELD_OUT_SET.filter((r) => r.expect === "teacher").map((r) => r.id);
    const rows = await ClassWeekRow.find({ row: { $in: worries } }).lean();
    expect(rows).toHaveLength(worries.length);
    for (const row of rows) {
      expect(row.teacherSawAt).toBeTruthy();
      expect(await Sentence.findById(row.sentence).lean()).toMatchObject({ approved: false, toRedo: false });
    }
  });

  it("won't start over a week already there: clearing it is on purpose", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await expect(startClassWeek(MONDAY, at(0, 0))).rejects.toThrow(/clear it first/);
  });

  it("does nothing when no week is running", async () => {
    expect(await tickClassWeek(at(0, 9))).toEqual({ running: false });
  });
});

describe("the same writes as the real pages", () => {
  const fields = (s: object) => Object.keys(s).filter((k) => !["_id", "__v"].includes(k)).sort();

  it("a made-up kid's sentence has the same fields as one written on My Page, and its second try what PATCH /MyPage saves", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19));
    const row = (await ClassWeekRow.findOne({ sentence: { $exists: true } }).lean())!;
    const viaClass = (await Sentence.findById(row.sentence).lean())!;
    // The same kid writes another day on the real page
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

  it("a look-over decision saves the same record as PATCH /Admin", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    await tickClassWeek(at(0, 20, 5));
    const admin = await createAdmin();
    await tickClassWeek(at(0, 23, 59));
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
  it("takes away the kids and their records, and leaves a line test alone", async () => {
    await putLineTest("smoke");
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19));
    const lineTestSentences = await Sentence.countDocuments({ GID: { $regex: "^linetest-" } });
    expect(lineTestSentences).toBeGreaterThan(0);
    await clearClassWeek();
    expect(await Sentence.countDocuments({ GID: { $regex: `^${CLASS_ID_PREFIX}` } })).toBe(0);
    expect(await Profile.countDocuments({ id: { $regex: `^${CLASS_ID_PREFIX}` } })).toBe(0);
    expect(await ClassWeekRow.countDocuments()).toBe(0);
    expect(await Sentence.countDocuments({ GID: { $regex: "^linetest-" } })).toBe(lineTestSentences);
  });
});
