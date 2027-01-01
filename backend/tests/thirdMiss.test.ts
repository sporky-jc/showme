import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose, { type Types } from "mongoose";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { OwnerSettings } from "../models/ownerSettings.js";
import { editWords } from "../reviewer/worryMark.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { setReviewerPaused } from "../models/reviewerSwitch.js";
import { applyLineDecisions, DECIDE_PER_HOUR } from "../reviewer/apply.js";
import { MAX_SEND_BACKS } from "../reviewer/sendBacks.js";
import { TIP_IDS } from "../reviewer/tips.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// A third miss stays with the child, not the teacher (tasks/third-miss-plan.md)

const T0 = new Date("2026-12-18T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60_000);
afterEach(() => vi.unstubAllEnvs());

const get = (who: { id: string }, path: string) => request(app).get(path).set("Cookie", sessionCookie(who));
const patch = (who: { id: string }, path: string, body: object) => request(app).patch(path).set("Cookie", sessionCookie(who)).send(body);
const stored = (id: unknown) => Sentence.findById(id).select("+redoCount +stuck +teacherMark").lean().orFail();

let n = 0;
type Decided = { step?: string; tip: string; check?: string; teacher?: string };
// A waiting sentence sent back `tries` times, which the line has settled
const applied = async (decided: Decided, { tries = MAX_SEND_BACKS, kid, show = `Try nubmer ${n + 1}.` }: { tries?: number; show?: string; kid?: { _id: Types.ObjectId; id: string; firstName?: string } } = {}) => {
  n++;
  vi.stubEnv("REVIEWER_MODE", "decide");
  await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: T0 } }, { upsert: true });
  const writer = kid ?? (await createUser({ id: `google-third-${n}`, email: `third${n}@example.com` }));
  const sentence = await createSentence(writer as never, { show, title: `day-${n}` });
  await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { redoCount: tries } });
  const line = await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(show), state: "decided", decided: { mode: "decide", step: "send-back", ...decided }, decidedAt: at(5) });
  await applyLineDecisions({ now: at(6) });
  return { sentence, writer, now: await stored(sentence._id), by: (await ReviewLine.findById(line._id).lean())?.appliedBy };
};
const SIMILE = { tip: "compare", check: "technique" };
// Sent back past the limit, on a sentence of this writer's
const stuckOne = (kid?: Parameters<typeof applied>[1]) => applied(SIMILE, kid);

describe("a third miss", () => {
  it.each([2, 3, 7])("about the writing goes back to the child after %i send-backs, and is marked stuck", async (tries) => {
    const { now, by } = await applied(SIMILE, { tries });
    expect(now).toMatchObject({ toRedo: true, approved: false, tip: "compare", decidedBy: "scribbles", redoCount: tries + 1, stuck: "new" });
    expect(now.teacherMark).toBeUndefined();
    expect(by).toBe("scribbles");
  });

  it.each([0, 1])("isn't what %i send-backs before makes it: no mark", async (tries) => {
    expect((await applied(SIMILE, { tries })).now).toMatchObject({ toRedo: true, redoCount: tries + 1 });
    expect((await applied(SIMILE, { tries })).now.stuck).toBeUndefined();
  });

  const TEACHERS = ["kindWords", "privateDetails", "inEnglish", "spelling", "checkWriting"];
  it.each(TEACHERS)("with the %s tip waits for a teacher, as before", async (tip) => {
    const { now, by } = await applied({ tip, check: "gallery" });
    expect(now).toMatchObject({ toRedo: false, redoCount: MAX_SEND_BACKS });
    expect(now.stuck).toBeUndefined();
    expect(by).toBe("skipped:send-back-limit");
  });

  it("with any other tip goes back (a new tip must be put on one side by hand)", async () => {
    for (const tip of TIP_IDS.filter((id) => id !== "great" && !TEACHERS.includes(id))) {
      expect([tip, (await applied({ tip, check: "shows" })).now.toRedo]).toEqual([tip, true]);
    }
  });

  it.each([
    ["two clean-up slips", "she ran home as fast as a cheetah", true],
    ["words that only lack a capital", "on monday i’m as fast as a cheetah", true],
    ["a misspelled word too", "she ran hoem as fast as a cheetah", false],
    ["a name in small letters", "emma nguyen ran as fast as a cheetah", false],
  ])("with the check-your-writing tip and %s", async (_what, show, back) => {
    const { now } = await applied({ tip: "checkWriting" }, { show });
    expect([now.toRedo, now.stuck]).toEqual(back ? [true, "new"] : [false, undefined]);
  });

  it("waits for a teacher when it's the rules' trick step, which has no check", async () => {
    expect((await applied({ tip: "onTopic" })).by).toBe("skipped:send-back-limit");
  });

  it.each(["look", "review", "worry"])("with a %s note waits for a teacher", async (teacher) => {
    const { now } = await applied({ ...SIMILE, teacher });
    expect(now).toMatchObject({ toRedo: false, redoCount: MAX_SEND_BACKS });
    expect(now.stuck).toBeUndefined();
  });
});

// Every guard on a decision holds past the limit too
describe("past the limit, nothing goes back", () => {
  const LEFT = { toRedo: false, redoCount: MAX_SEND_BACKS };
  const settledThen = async (before: (sentence: { _id: Types.ObjectId; show: string }) => Promise<unknown>) => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    const writer = await createUser({ id: `google-guard-${++n}`, email: `guard${n}@example.com` });
    const sentence = await createSentence(writer, { show: `Guarded ${n}.`, title: `g-${n}` });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { redoCount: MAX_SEND_BACKS } });
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: T0 } }, { upsert: true });
    await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(sentence.show), state: "decided", decided: { mode: "decide", step: "send-back", ...SIMILE }, decidedAt: at(5) });
    await before(sentence);
    await applyLineDecisions({ now: at(6) });
    const now = await stored(sentence._id);
    expect(now).toMatchObject(LEFT);
    expect(now.stuck).toBeUndefined();
  };
  it("with the Owner switch off", () => settledThen(() => OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "off" } })));
  it("in suggest", () => settledThen(async () => vi.stubEnv("REVIEWER_MODE", "suggest")));
  it("while the teachers have paused him", () => settledThen(() => setReviewerPaused(true)));
  it("on words a teacher took back", () =>
    settledThen(({ _id, show }) => Sentence.collection.updateOne({ _id }, { $addToSet: { undoneHashes: hashShow(show) } })));
  it("past the hour's count", () =>
    settledThen(async () => {
      const row = (i: number) => ({ sentence: new mongoose.Types.ObjectId(), showHash: `h${i}`, state: "decided", decided: { mode: "decide", ...SIMILE, step: "send-back" }, decidedAt: at(5), appliedBy: "scribbles", appliedAt: at(5) });
      await ReviewLine.insertMany(Array.from({ length: DECIDE_PER_HOUR }, (_, i) => row(i)));
    }));
});

describe("the mark goes", () => {
  it("with the child's new words, an approval by Scribbles, a teacher's decision and an undo", async () => {
    const { sentence, writer } = await stuckOne();
    await editWords({ GID: writer.id, title: sentence.title! }, "She ran like the wind.", undefined);
    expect((await stored(sentence._id)).stuck).toBeUndefined();

    for (const by of ["scribbles", "teacher"] as const) {
      const other = await stuckOne();
      await Sentence.collection.updateOne({ _id: other.sentence._id }, { $set: { toRedo: false } });
      const s = await stored(other.sentence._id);
      expect(await saveDecision({ _id: s._id, createdAt: s.createdAt, show: s.show }, "approve", null, by)).toBe(true);
      expect((await stored(s._id)).stuck).toBeUndefined();
    }

    const teacher = await createAdmin();
    const undone = await stuckOne();
    const res = await patch(teacher, "/Admin/undo", { status: "redo", sentence: asReviewed(undone.sentence) });
    expect(res.status).toBe(201);
    expect(await stored(undone.sentence._id)).toMatchObject({ toRedo: false, redoCount: MAX_SEND_BACKS });
    expect((await stored(undone.sentence._id)).stuck).toBeUndefined();
    expect(showsIn(await get(teacher, "/Admin/looks"))).not.toContain(undone.sentence.show);
  });
});

describe("Have a look", () => {
  it("lists it after the worried ones, however many there are, and never as a worry", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const worried = await createSentence(kid, { show: "worried", approved: true, title: "w" });
    await Sentence.collection.updateOne({ _id: worried._id }, { $set: { teacherMark: { kind: "look", words: ["worried"], at: T0 }, decidedBy: "scribbles", decidedAt: T0 } });
    const { sentence } = await stuckOne();
    await Sentence.collection.insertMany(Array.from({ length: 60 }, (_, i) => ({ GID: kid.id, author: kid._id, title: `m${i}`, tell: "t", show: `more ${i}`, approved: false, toRedo: true, likedBy: [], createdAt: T0, decidedAt: at(9), decidedBy: "scribbles", stuck: "new" })));
    const { body } = await get(teacher, "/Admin/looks");
    expect(body[0]).toMatchObject({ show: "worried" });
    expect(body[0].stuck).toBeUndefined();
    expect(body.slice(1).every((row: { stuck?: boolean }) => row.stuck === true)).toBe(true);
    expect(JSON.stringify(body)).not.toMatch(/redoCount|teacherMark/);
    expect(sentence).toBeTruthy();
  });

  it("Seen takes it off, once, and the child keeps the bigger help", async () => {
    const teacher = await createAdmin();
    const { sentence, writer } = await stuckOne();
    expect((await get(teacher, "/Admin/looks")).body).toMatchObject([{ show: sentence.show, stuck: true }]);
    const body = { sentence: asReviewed(sentence) };
    const res = await patch(teacher, "/Admin/seen", body);
    expect([res.status, res.body]).toEqual([201, []]);
    expect((await patch(teacher, "/Admin/seen", body)).status).toBe(409);
    expect((await get(writer, "/MyPage")).body[0]).toMatchObject({ toRedo: true, moreHelp: true });
  });

  it("with a look mark too is one worry card, and one Seen clears both", async () => {
    const teacher = await createAdmin();
    const { sentence } = await stuckOne();
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { teacherMark: { kind: "look", words: ["before"], at: T0 } } });
    const { body } = await get(teacher, "/Admin/looks");
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ earlierShows: ["before"] });
    expect(body[0].stuck).toBeUndefined();
    expect((await patch(teacher, "/Admin/seen", { sentence: asReviewed(sentence) })).body).toEqual([]);
    const now = await stored(sentence._id);
    expect([now.stuck, now.teacherMark]).toEqual(["seen", undefined]);
  });

  it("Seen on a look mark alone leaves no stuck mark, and never clears a worry", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const look = await createSentence(kid, { show: "look", approved: true, title: "a" });
    await Sentence.collection.updateOne({ _id: look._id }, { $set: { teacherMark: { kind: "look", words: ["look"], at: T0 } } });
    expect((await patch(teacher, "/Admin/seen", { sentence: asReviewed(look) })).status).toBe(201);
    expect("stuck" in (await stored(look._id))).toBe(false);
    const { sentence } = await stuckOne();
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { teacherMark: { kind: "worry", words: ["x"], at: T0 } } });
    expect((await patch(teacher, "/Admin/seen", { sentence: asReviewed(sentence) })).status).toBe(409);
    expect((await stored(sentence._id)).teacherMark).toMatchObject({ kind: "worry" });
  });
});

describe("the child's page", () => {
  it("says more help, never how many tries, and only while it's sent back", async () => {
    const { sentence, writer } = await stuckOne();
    const first = await createSentence(writer as never, { show: "first miss", toRedo: true, title: "first" });
    const mine = (await get(writer, "/MyPage")).body as { _id: string; moreHelp?: boolean }[];
    expect(mine.find((s) => s._id === String(sentence._id))?.moreHelp).toBe(true);
    expect(mine.find((s) => s._id === String(first._id))?.moreHelp).toBeUndefined();
    expect(JSON.stringify(mine)).not.toMatch(/stuck|redoCount|decidedBy/);
    await editWords({ GID: writer.id, title: sentence.title! }, "She ran like the wind.", undefined);
    expect(JSON.stringify((await get(writer, "/MyPage")).body)).not.toContain("moreHelp");
  });
});
