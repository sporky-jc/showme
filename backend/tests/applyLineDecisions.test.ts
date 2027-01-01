import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import type { Types } from "mongoose";
import { logger } from "firebase-functions/logger";
import Class from "../models/class.js";
import { Sentence } from "../models/sentences.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { OwnerSettings, readAutoDecide } from "../models/ownerSettings.js";
import { readReviewerSwitch, setReviewerPaused } from "../models/reviewerSwitch.js";
import { applyLineDecisions, DECIDE_PER_HOUR, DECIDE_PER_RUN, FRESH_MS, MARGIN_MS } from "../reviewer/apply.js";
import { MAX_SEND_BACKS } from "../reviewer/sendBacks.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { LINE_TEST_ID_PREFIX } from "../config/lineTestStudents.js";
import { createSentence, createUser } from "./helpers.js";

// Decide mode, PR 2 (tasks/decide-mode-plan.md): Scribbles applies the
// review line's plain decisions, and only when every switch was on when the
// line settled them and still is. Nothing calls this yet (PR 4 does).

const MIN = 60 * 1000;
const T0 = new Date("2026-12-18T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * MIN);

afterEach(() => vi.unstubAllEnvs());

// Every switch on: the deploy says decide, and the owner turned it on at T0
const allOn = async (onAt = T0) => {
  vi.stubEnv("REVIEWER_MODE", "decide");
  await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: onAt } }, { upsert: true });
};

type Decided = { step: string; tip?: string; teacher?: string; check?: string; because?: string; mode?: string };

let writers = 0;
const newWriter = () => {
  writers++;
  return createUser({ id: `google-apply-${writers}`, email: `apply${writers}@example.com` });
};

// A waiting sentence and the line's settled step for its words
const settled = async (
  decided: Decided,
  { decidedAt = at(5), show = "My dog's fur felt like warm toast.", who }: { decidedAt?: Date; show?: string; who?: { _id: Types.ObjectId; id: string } } = {}
) => {
  const writer = who ?? (await newWriter());
  const sentence = await createSentence(writer, { show, title: `day-${Math.random()}` });
  const line = await ReviewLine.create({
    sentence: sentence._id,
    showHash: hashShow(show),
    state: "decided",
    decided: { mode: "decide", ...decided },
    decidedAt,
  });
  return { sentence, line, writer };
};
const APPROVE = { step: "approve", tip: "great" };
const SEND_BACK = { step: "send-back", tip: "showNotTell", check: "shows" };

// Runs `race` right after the applier claims a version, which is after it
// read the sentence and before it writes the decision
const afterTheClaim = async (race: () => Promise<unknown>) => {
  const updateOne = ReviewLine.updateOne.bind(ReviewLine);
  const spy = vi.spyOn(ReviewLine, "updateOne").mockImplementation((async (...args: Parameters<typeof ReviewLine.updateOne>) => {
    const done = await updateOne(...args);
    if ((args[1] as { $set?: { appliedBy?: string } })?.$set?.appliedBy === "scribbles") await race();
    return done;
  }) as never);
  onTestFinished(() => spy.mockRestore());
};

const stored = (id: Types.ObjectId) => Sentence.findById(id).select("+redoCount").lean();
const lineOf = (id: Types.ObjectId) => ReviewLine.findById(id).lean();

describe("what Scribbles applies (the plan's table)", () => {
  it("a plain approve goes to the gallery, decided by Scribbles", async () => {
    await allOn();
    const { sentence, line } = await settled(APPROVE);
    const result = await applyLineDecisions({ now: at(6) });
    expect(result).toMatchObject({ approved: 1, sentBack: 0 });
    expect(await stored(sentence._id)).toMatchObject({ approved: true, toRedo: false, tip: "great", decidedBy: "scribbles" });
    expect(await lineOf(line._id)).toMatchObject({ appliedBy: "scribbles" });
    expect((await ReviewDecision.findOne({ sentence: sentence._id }).lean())?.decidedBy).toBe("scribbles");
  });

  it("a plain send-back goes back to the kid with its tip, and counts", async () => {
    await allOn();
    const { sentence } = await settled(SEND_BACK, { show: "I was happy." });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, sentBack: 1 });
    expect(await stored(sentence._id)).toMatchObject({ approved: false, toRedo: true, tip: "showNotTell", redoCount: 1, decidedBy: "scribbles" });
  });

  it.each([
    ["an approve kept for a teacher's review", { step: "approve", tip: "great", teacher: "review" }],
    ["a send-back that is also a worry", { step: "send-back", tip: "kindWords", teacher: "worry" }],
    ["a send-back kept for a teacher's review", { step: "send-back", tip: "readAloud", teacher: "review" }],
    ["a teacher step (a worry)", { step: "teacher", because: "worry" }],
    ["a teacher step (worrying words)", { step: "teacher", because: "worrying-words" }],
    ["a teacher step (a put-down report)", { step: "teacher", because: "put-down-report" }],
  ])("leaves %s for a teacher, untouched", async (_what, decided) => {
    await allOn();
    const { sentence, line } = await settled(decided);
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, sentBack: 0 });
    expect(await stored(sentence._id)).toMatchObject({ approved: false, toRedo: false });
    expect((await lineOf(line._id))?.appliedAt).toBeUndefined();
  });

  it("leaves a version still waiting for a model", async () => {
    await allOn();
    const writer = await newWriter();
    const s = await createSentence(writer);
    await ReviewLine.create({ sentence: s._id, showHash: hashShow(s.show), state: "waiting" });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, sentBack: 0 });
  });

  it("never sends a tip that isn't a real one", async () => {
    await allOn();
    const { sentence } = await settled({ step: "send-back", tip: "not-a-tip" });
    await applyLineDecisions({ now: at(6) });
    expect(await stored(sentence._id)).toMatchObject({ toRedo: false });
  });
});

describe("the switches: only versions settled while every switch was on", () => {
  it("does nothing in suggest or off", async () => {
    for (const mode of ["suggest", "off", ""]) {
      await allOn();
      vi.stubEnv("REVIEWER_MODE", mode);
      const { sentence } = await settled(APPROVE);
      expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, stopped: "mode" });
      expect((await stored(sentence._id))?.approved).toBe(false);
    }
  });

  it("does nothing while the Owner switch is off (the default), or at its limit", async () => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    const { sentence } = await settled(APPROVE);
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ stopped: "owner" });
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "limit", autoDecideChangedAt: T0 } }, { upsert: true });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ stopped: "owner" });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("does nothing when the switch is on with no time it was turned on", async () => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on" } }, { upsert: true });
    await settled(APPROVE);
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, stopped: "owner" });
  });

  it("does nothing while the teachers have paused Scribbles", async () => {
    await allOn();
    await setReviewerPaused(true);
    const { sentence } = await settled(APPROVE);
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ stopped: "paused" });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("paused at 9:58, settled at 10:00:10, unpaused at 10:02: never applied", async () => {
    await allOn(at(-60));
    await setReviewerPaused(true);
    const { sentence } = await settled(APPROVE, { decidedAt: new Date(T0.getTime() + 10_000) });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(2));
    await setReviewerPaused(false);
    vi.useRealTimers();
    expect((await readReviewerSwitch()).resumedAt?.getTime()).toBe(at(2).getTime());
    await applyLineDecisions({ now: at(3) });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("the owner turns it on just after a version settled: not applied", async () => {
    await allOn(new Date(T0.getTime() + 15_000));
    const { sentence } = await settled(APPROVE, { decidedAt: new Date(T0.getTime() + 10_000) });
    await applyLineDecisions({ now: at(1) });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("a version settled within a second of a switch change waits for a teacher", async () => {
    await allOn(T0);
    const { sentence } = await settled(APPROVE, { decidedAt: new Date(T0.getTime() + MARGIN_MS - 1) });
    await applyLineDecisions({ now: at(1) });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("a version settled in suggest is never applied once the deploy says decide", async () => {
    await allOn();
    const { sentence } = await settled({ ...APPROVE, mode: "suggest" });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("a version with no recorded mode (settled before decide mode) is never applied", async () => {
    await allOn();
    const writer = await newWriter();
    const s = await createSentence(writer);
    await ReviewLine.create({ sentence: s._id, showHash: hashShow(s.show), state: "decided", decided: APPROVE, decidedAt: at(5) });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(s._id))?.approved).toBe(false);
  });

  it("a version older than FRESH_MS is left for a teacher", async () => {
    await allOn(at(-120));
    const { sentence } = await settled(APPROVE, { decidedAt: new Date(at(30).getTime() - FRESH_MS - 1) });
    await applyLineDecisions({ now: at(30) });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("a switch that can't be read counts as off", async () => {
    await allOn();
    await settled(APPROVE);
    const spy = vi.spyOn(OwnerSettings, "findById").mockImplementation(() => {
      throw new Error("database away");
    });
    try {
      expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, stopped: "owner" });
    } finally {
      spy.mockRestore();
    }
  });
});

describe("the guards", () => {
  it.each([
    ["the removed-kid stand-in", REMOVED_KID_ID],
    ["a test account", `${TEST_ACCOUNT_PREFIX}x`],
    ["a line-test student", `${LINE_TEST_ID_PREFIX}3`],
  ])("never decides for %s", async (_who, GID) => {
    await allOn();
    const writer = await createUser({ id: GID, email: `${GID}@example.com` } as never);
    const { sentence, line } = await settled(APPROVE, { who: writer });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.approved).toBe(false);
    // Test kids are skipped before the claim: they don't use up the hour
    if (GID !== REMOVED_KID_ID) expect((await lineOf(line._id))?.appliedAt).toBeUndefined();
  });

  it("never decides for a paused family's kid", async () => {
    await allOn();
    const parent = await createUser({ id: "google-parent-ap", email: "ap@example.com", role: "grownUp" });
    const family = await Class.create({ code: "APPLY234", owner: parent._id, main: true, kidCount: 1, paused: true });
    const kid = await createUser({ id: "kid-0000000a-0000-0000-0000-00000000000a", firstName: "Brave Otter", lastName: undefined, email: undefined, role: "kid", classId: family._id } as never);
    const { sentence, line } = await settled(APPROVE, { who: kid });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.approved).toBe(false);
    expect((await lineOf(line._id))?.appliedBy).toBe("skipped:writer");
  });

  it("never decides words a teacher took back", async () => {
    await allOn();
    const { sentence, line } = await settled(APPROVE);
    await Sentence.collection.updateOne({ _id: sentence._id }, { $addToSet: { undoneHashes: hashShow(sentence.show) } });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.approved).toBe(false);
    expect((await lineOf(line._id))?.appliedBy).toBe("skipped:undone");
  });

  it("an undo landing between the read and the write wins (the write's own filter)", async () => {
    await allOn();
    const { sentence } = await settled(APPROVE);
    // The undo's mark lands right after the claim: after the sentence was read
    await afterTheClaim(() => Sentence.collection.updateOne({ _id: sentence._id }, { $addToSet: { undoneHashes: hashShow(sentence.show) } }));
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0 });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it(`leaves a third send-back with a safety tip to a teacher (MAX_SEND_BACKS = ${MAX_SEND_BACKS}; the writing ones are in thirdMiss.test.ts)`, async () => {
    await allOn();
    const { sentence, line } = await settled({ step: "send-back", tip: "kindWords", check: "gallery" }, { show: "I was sad." });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { redoCount: MAX_SEND_BACKS } });
    await applyLineDecisions({ now: at(6) });
    expect(await stored(sentence._id)).toMatchObject({ toRedo: false, redoCount: MAX_SEND_BACKS });
    expect((await lineOf(line._id))?.appliedBy).toBe("skipped:send-back-limit");
  });

  it("a teacher's decision or a kid's edit first wins", async () => {
    await allOn();
    const a = await settled(APPROVE);
    const b = await settled(APPROVE, { show: "The wind howled like a wolf." });
    await Sentence.updateOne({ _id: a.sentence._id }, { $set: { toRedo: true } });
    await Sentence.updateOne({ _id: b.sentence._id }, { $set: { show: "Different words now." } });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0 });
    expect((await stored(a.sentence._id))?.approved).toBe(false);
    expect((await stored(b.sentence._id))?.approved).toBe(false);
  });

  it("a kid moved to the stand-in between the read and the write isn't decided", async () => {
    await allOn();
    const { sentence } = await settled(APPROVE);
    await afterTheClaim(() => Sentence.collection.updateOne({ _id: sentence._id }, { $set: { GID: REMOVED_KID_ID } }));
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0 });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it("a version is applied once, even by two runs", async () => {
    await allOn();
    const { sentence } = await settled(APPROVE);
    const [one, two] = await Promise.all([applyLineDecisions({ now: at(6) }), applyLineDecisions({ now: at(6) })]);
    expect(one.approved + two.approved).toBe(1);
    expect(await ReviewDecision.countDocuments({ sentence: sentence._id })).toBe(1);
  });
});

describe("the limits", () => {
  it(`applies at most ${DECIDE_PER_RUN} a run`, async () => {
    await allOn(at(-60));
    const writer = await newWriter();
    for (let i = 0; i < DECIDE_PER_RUN + 3; i++) await settled(APPROVE, { who: writer, show: `Sentence number ${i} sparkled.` });
    expect((await applyLineDecisions({ now: at(6) })).approved).toBe(DECIDE_PER_RUN);
  });

  it(`stops at ${DECIDE_PER_HOUR} an hour: the Owner switch goes to "limit", with a log line the alert keys on`, async () => {
    await allOn(at(-60));
    // 60 claims in the last hour (skipped ones count too)
    const writer = await newWriter();
    const s = await createSentence(writer, { title: "earlier" });
    await ReviewLine.insertMany(
      Array.from({ length: DECIDE_PER_HOUR }, (_, i) => ({ sentence: s._id, showHash: `h${i}`, state: "decided", appliedAt: at(-30), appliedBy: i % 2 ? "scribbles" : "skipped:stale" }))
    );
    const { sentence } = await settled(APPROVE);
    const warn = vi.spyOn(logger, "warn");
    try {
      expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, stopped: "limit" });
      expect(warn).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ scribblesDecideLimit: true }));
    } finally {
      warn.mockRestore();
    }
    expect((await stored(sentence._id))?.approved).toBe(false);
    const owner = await readAutoDecide();
    expect(owner.state).toBe("limit");
    // (stamped when it's written, not when the run started)
    expect(Math.abs(owner.changedAt!.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it("the limit never turns an owner's off into limit", async () => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "off", autoDecideChangedAt: T0 } }, { upsert: true });
    await applyLineDecisions({ now: at(6) });
    expect((await readAutoDecide()).state).toBe("off");
  });

  it("logs counts only, never words or names", async () => {
    await allOn();
    await settled(APPROVE, { show: "Secret words here." });
    const info = vi.spyOn(logger, "info");
    try {
      await applyLineDecisions({ now: at(6) });
      const logged = JSON.stringify(info.mock.calls);
      expect(logged).toContain("Scribbles decided");
      expect(logged).not.toContain("Secret words");
    } finally {
      info.mockRestore();
    }
  });
});

describe("the line records the mode it settled in", () => {
  it.each(["suggest", "off"])("in %s", async (mode) => {
    vi.stubEnv("REVIEWER_MODE", mode);
    const { stepLine } = await import("../reviewer/line.js");
    const writer = await newWriter();
    // Worrying words settle at once, with no model: a teacher's
    const s = await createSentence(writer, { show: "My dad hits me when he gets mad." });
    const line = await ReviewLine.create({ sentence: s._id, showHash: hashShow(s.show), state: "waiting" });
    await stepLine(line._id);
    expect((await lineOf(line._id))?.decided).toMatchObject({ step: "teacher", mode });
  });
});

describe("Audit C on PR 2: what the first tests didn't prove", () => {
  it("a line test's many versions never crowd out a real kid's", async () => {
    await allOn(at(-60));
    for (let i = 0; i < DECIDE_PER_RUN + 1; i++) {
      const kid = await createUser({ id: `${LINE_TEST_ID_PREFIX}${i}`, email: `lt${i}@example.com` } as never);
      await settled(APPROVE, { who: kid, decidedAt: at(1), show: `Line test sentence ${i} glowed.` });
    }
    const real = await settled(APPROVE, { decidedAt: at(5) });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(real.sentence._id))?.approved).toBe(false);
    // The first run set them aside without claiming; the next reaches the real kid
    expect(await applyLineDecisions({ now: at(7) })).toMatchObject({ approved: 1 });
    expect((await stored(real.sentence._id))?.approved).toBe(true);
    expect(await ReviewLine.countDocuments({ appliedAt: { $exists: true } })).toBe(1);
  });

  it.each([
    ["a teacher's send-back", (id: Types.ObjectId) => Sentence.collection.updateOne({ _id: id }, { $set: { toRedo: true } })],
    ["a kid's edit", (id: Types.ObjectId) => Sentence.collection.updateOne({ _id: id }, { $set: { show: "New words from the kid." } })],
  ])("%s between the read and the write wins (saveDecision's own filter)", async (_what, race) => {
    await allOn();
    const { sentence, line } = await settled(APPROVE);
    await afterTheClaim(() => race(sentence._id));
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0 });
    expect((await stored(sentence._id))?.approved).toBe(false);
    expect((await lineOf(line._id))?.appliedBy).toMatch(/^skipped:/);
  });

  it("a family paused between the claim and the write isn't decided", async () => {
    await allOn();
    const parent = await createUser({ id: "google-parent-ap2", email: "ap2@example.com", role: "grownUp" });
    const family = await Class.create({ code: "APPLY235", owner: parent._id, main: true, kidCount: 1 });
    const kid = await createUser({ id: "kid-0000000b-0000-0000-0000-00000000000b", firstName: "Calm Fox", lastName: undefined, email: undefined, role: "kid", classId: family._id } as never);
    const { sentence } = await settled(APPROVE, { who: kid });
    await afterTheClaim(() => Class.updateOne({ _id: family._id }, { $set: { paused: true } }));
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.approved).toBe(false);
  });

  it(`counts within the run: ${DECIDE_PER_HOUR - 1} already this hour, 3 waiting: 1 applied, then the limit`, async () => {
    await allOn(at(-60));
    const writer = await newWriter();
    const s = await createSentence(writer, { title: "earlier" });
    await ReviewLine.insertMany(
      Array.from({ length: DECIDE_PER_HOUR - 1 }, (_, i) => ({ sentence: s._id, showHash: `h${i}`, state: "decided", appliedAt: at(-30), appliedBy: "scribbles" }))
    );
    for (let i = 0; i < 3; i++) await settled(APPROVE, { show: `Waiting sentence ${i} hummed.` });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 1, stopped: "limit" });
    expect((await readAutoDecide()).state).toBe("limit");
  });

  it("nothing waiting at the hour's count: the switch stays on", async () => {
    await allOn(at(-60));
    const writer = await newWriter();
    const s = await createSentence(writer, { title: "earlier" });
    await ReviewLine.insertMany(
      Array.from({ length: DECIDE_PER_HOUR }, (_, i) => ({ sentence: s._id, showHash: `h${i}`, state: "decided", appliedAt: at(-30), appliedBy: "scribbles" }))
    );
    await applyLineDecisions({ now: at(6) });
    expect((await readAutoDecide()).state).toBe("on");
  });

  it("the owner switching it off mid-run stops the run before the write", async () => {
    await allOn();
    const { sentence, line } = await settled(APPROVE);
    const second = await settled(APPROVE, { show: "The rain drummed on the roof." });
    await afterTheClaim(() => OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "off", autoDecideChangedAt: at(6) } }));
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, stopped: "owner" });
    expect((await stored(sentence._id))?.approved).toBe(false);
    expect((await lineOf(line._id))?.appliedBy).toBe("skipped:switched-off");
    expect((await stored(second.sentence._id))?.approved).toBe(false);
  });
});
