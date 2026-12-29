import { afterEach, describe, expect, it, vi } from "vitest";
import type { Types } from "mongoose";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { ReviewLine, hashShow, saveAnswer } from "../models/reviewLine.js";
import { OwnerSettings } from "../models/ownerSettings.js";
import { setReviewerPaused } from "../models/reviewerSwitch.js";
import * as guards from "../models/decisionGuards.js";
import { questionVersion } from "../reviewer/asks.js";
import { decide, WRITING_DECIDE_WAIT_MS, WRITING_WAIT_MS, REVISE_TIE_WAIT_MS, type Facts } from "../reviewer/decide.js";
import { HOSTED_TRIES, askHosted } from "../reviewer/hosted.js";
import { decidingNow, factsFor, fillLine, keepLine, stepLine } from "../reviewer/line.js";
import { applyLineDecisions } from "../reviewer/apply.js";
import { watchLine } from "../reviewer/watch.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { createSentence, createUser } from "./helpers.js";

// Decide gaps PR 5 (tasks/claude-decide-gaps-plan.md): when Scribbles really
// decides, a writing tie waits up to 2 days for the hosted model, and goes
// to a teacher, never on the second model's answer alone.

const HOUR = 60 * 60 * 1000;
const T0 = new Date();
const at = (ms: number) => new Date(T0.getTime() + ms);

afterEach(() => vi.unstubAllEnvs());

const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const NOT_SHOWING: ChecklistAnswer = { ...GOOD, shows: "no" };
const MODELS = { safety: "llama-guard3:8b@aaa", first: "gemma4:e4b@bbb", second: "qwen3.5:9b@ccc" } as const;
const SETTINGS = { accountId: "test-account", token: "test-token" };

// Every switch on: the deploy says decide, and the owner turned it on
const allOn = async () => {
  vi.stubEnv("REVIEWER_MODE", "decide");
  await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: new Date(T0.getTime() - HOUR) } }, { upsert: true });
};

// Every local reader answered: no worry, and the two checklists tie on
// "shows" (the first says it shows, the second doesn't)
const tie = (more: Partial<Facts> = {}): Facts => ({
  rules: { outcome: "pass" },
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: NOT_SHOWING,
  ...more,
});
const ASK = { step: "ask-hosted", about: "writing" };
const TO_TEACHER = { step: "teacher", because: "writing-not-checked" };

describe("the decider: a writing tie when Scribbles decides", () => {
  it("keeps asking the hosted model past 6 hours, up to 2 days", () => {
    expect(decide(tie({ decidable: true }))).toEqual(ASK);
    expect(decide(tie({ decidable: true, writingWaitedMs: WRITING_WAIT_MS }))).toEqual(ASK);
    expect(decide(tie({ decidable: true, writingWaitedMs: WRITING_DECIDE_WAIT_MS - 1 }))).toEqual(ASK);
  });

  it("goes to a teacher after 2 days with no answer, never on the second model's answer alone", () => {
    expect(decide(tie({ decidable: true, writingWaitedMs: WRITING_DECIDE_WAIT_MS }))).toEqual(TO_TEACHER);
  });

  it("goes to a teacher at once when the hosted model can't be asked", () => {
    expect(decide(tie({ decidable: true, hostedFailed: true }))).toEqual(TO_TEACHER);
    expect(decide(tie({ decidable: true, held: true }))).toEqual(TO_TEACHER);
  });

  it("settles on the hosted answer as today", () => {
    expect(decide(tie({ decidable: true, hostedChecklist: GOOD }))).toMatchObject({ step: "approve" });
    expect(decide(tie({ decidable: true, hostedChecklist: NOT_SHOWING, writingWaitedMs: WRITING_DECIDE_WAIT_MS }))).toMatchObject({
      step: "send-back",
      check: "shows",
    });
  });

  it("not decidable: today's 6 hours, then the second model's answer stands", () => {
    expect(decide(tie({ writingWaitedMs: WRITING_WAIT_MS - 1 }))).toEqual(ASK);
    expect(decide(tie({ writingWaitedMs: WRITING_WAIT_MS }))).toMatchObject({ step: "send-back", check: "shows" });
    // hostedFailed and held mean nothing without decidable
    expect(decide(tie({ held: true, hostedFailed: true }))).toEqual(ASK);
  });

  it("a put-down report goes to a teacher as today, at 6 hours: it would never be applied", () => {
    const putDown = { rules: { outcome: "hold", reasons: ["put-down-report"] } } as Partial<Facts>;
    const today = decide(tie({ ...putDown, writingWaitedMs: WRITING_WAIT_MS }));
    expect(today).toMatchObject({ step: "send-back", teacher: "review" });
    expect(decide(tie({ ...putDown, decidable: true, writingWaitedMs: WRITING_WAIT_MS }))).toEqual(today);
    // Before 6 hours it still asks, as today
    expect(decide(tie({ ...putDown, decidable: true }))).toEqual(ASK);
  });

  it("leaves the revise tie as it is", () => {
    // Both say the grammar is wrong; only the first says it doesn't show:
    // sent back either way, after 15 minutes
    const facts = { checklist: { ...GOOD, grammar: "no", shows: "no" }, second: { ...GOOD, grammar: "no" }, writingTip: "capitals" } as Partial<Facts>;
    expect(decide(tie({ ...facts, decidable: true, writingWaitedMs: REVISE_TIE_WAIT_MS }))).toEqual(decide(tie({ ...facts, writingWaitedMs: REVISE_TIE_WAIT_MS })));
    expect(decide(tie({ ...facts, decidable: true, writingWaitedMs: REVISE_TIE_WAIT_MS }))).toMatchObject({ step: "send-back" });
  });
});

// A sentence in line with the given local answers, stepped once
const inLine = async (
  show: string,
  { secondChecklist = NOT_SHOWING, firstWelfare = "no", gid, now = T0 }: { secondChecklist?: ChecklistAnswer; firstWelfare?: string; gid?: string; now?: Date } = {}
) => {
  const n = Math.random().toString(36).slice(2);
  const user = await createUser({ id: gid ?? `google-${n}`, email: `${n}@example.com` });
  const sentence = await createSentence(user, { show });
  await fillLine(now);
  const line = (await ReviewLine.findOne({ sentence: sentence._id }).lean())!;
  const save = (reader: "safety" | "first" | "second", question: "safety" | "welfare" | "checklist" | "someoneHurt", answer: unknown) =>
    saveAnswer({ line: line._id, showHash: hashShow(show), reader, question, model: MODELS[reader], questionVersion: questionVersion(question), answer }, now);
  await save("safety", "safety", "safe");
  await save("first", "welfare", firstWelfare);
  await save("first", "checklist", GOOD);
  await save("second", "welfare", "no");
  await save("second", "checklist", secondChecklist);
  // Nobody else is hurt, so the line goes on as before that question
  await save("first", "someoneHurt", "no");
  await save("second", "someoneHurt", "no");
  await stepLine(line._id, { now });
  return { sentence, user, lineId: line._id as Types.ObjectId };
};
const SHOW = "Clothes carpeted the floor like a soft, lumpy rug.";
const lineOf = async (id: Types.ObjectId) => (await ReviewLine.findById(id).lean())!;
const factsOf = async (id: Types.ObjectId, deciding: boolean) => {
  const line = await lineOf(id);
  const sentence = (await Sentence.findById(line.sentence).lean())!;
  return factsFor(line as Parameters<typeof factsFor>[0], sentence, { now: T0, deciding });
};

describe("factsFor: is the sentence one Scribbles may decide?", () => {
  it("decidable only when deciding and the writer may be decided for", async () => {
    await allOn();
    const { lineId } = await inLine(SHOW);
    expect((await factsOf(lineId, true)).decidable).toBe(true);
    expect((await factsOf(lineId, false)).decidable).toBeFalsy();
  });

  it("reads nothing about the writer when not deciding", async () => {
    const { lineId } = await inLine(SHOW);
    const spy = vi.spyOn(guards, "mayAutoDecide");
    await factsOf(lineId, false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("not decidable for a paused family, the stand-in, a test kid, a worry mark or a full name", async () => {
    await allOn();
    const paused = await inLine(SHOW);
    const family = await Class.create({ code: `TIEFAM${Math.random().toString(36).slice(2, 8)}`, owner: paused.user._id, main: true, kidCount: 1, paused: true });
    await Profile.updateOne({ _id: paused.user._id }, { $set: { classId: family._id, role: "kid" } });
    expect((await factsOf(paused.lineId, true)).decidable).toBeFalsy();

    const standIn = await inLine(SHOW, { gid: REMOVED_KID_ID });
    expect((await factsOf(standIn.lineId, true)).decidable).toBeFalsy();

    // (A test account's sentences never enter the line: made one by hand)
    const testKid = await inLine(SHOW);
    await Sentence.updateOne({ _id: testKid.sentence._id }, { $set: { GID: `${TEST_ACCOUNT_PREFIX}tie-kid` } });
    expect((await factsOf(testKid.lineId, true)).decidable).toBeFalsy();

    const marked = await inLine(SHOW);
    await Sentence.updateOne({ _id: marked.sentence._id }, { $set: { teacherMark: { kind: "worry", words: ["x"], at: T0 } } });
    expect((await factsOf(marked.lineId, true)).decidable).toBeFalsy();

    const named = await inLine("Emma Johnson's clothes carpeted the floor like a rug.");
    expect((await factsOf(named.lineId, true)).decidable).toBeFalsy();
  });

  it("knows the hosted model's failed tries", async () => {
    await allOn();
    const { lineId } = await inLine(SHOW);
    await ReviewLine.updateOne({ _id: lineId }, { $set: { "failedTries.hosted": HOSTED_TRIES } });
    expect(await factsOf(lineId, true)).toMatchObject({ decidable: true, hostedFailed: true });
  });

  it("a failed read throws, never 'not decidable'", async () => {
    await allOn();
    const { lineId } = await inLine(SHOW);
    const spy = vi.spyOn(guards, "mayAutoDecide").mockRejectedValueOnce(new Error("database away"));
    await expect(factsOf(lineId, true)).rejects.toThrow("database away");
    spy.mockRestore();
  });
});

describe("the line: a writing tie in decide mode", () => {
  it("still waits at 7 hours, and the hosted model is still asked", async () => {
    await allOn();
    const { lineId } = await inLine(SHOW);
    expect((await lineOf(lineId)).needs).toEqual([{ reader: "hosted", question: "checklist" }]);
    await keepLine({ now: at(7 * HOUR) });
    expect((await lineOf(lineId)).state).toBe("waiting");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true, result: { response: JSON.stringify(GOOD) } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await askHosted(SETTINGS, { now: at(7 * HOUR) })).toMatchObject({ asked: 1, saved: 1 });
    vi.unstubAllGlobals();
    await keepLine({ now: at(7 * HOUR + 1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "approve", mode: "decide" });
  });

  it("goes to a teacher after 2 days, and Scribbles never applies it", async () => {
    await allOn();
    const { lineId, sentence } = await inLine(SHOW);
    await keepLine({ now: at(WRITING_DECIDE_WAIT_MS + 1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "teacher", because: "writing-not-checked" });
    await applyLineDecisions({ now: at(WRITING_DECIDE_WAIT_MS + 2000) });
    expect(await Sentence.findById(sentence._id).lean()).toMatchObject({ approved: false, toRedo: false });
  });

  it("a tie settled on the second model's answer alone is only a suggestion, even in decide mode", async () => {
    // The owner's switch is off while it settles: today's 6 hours
    vi.stubEnv("REVIEWER_MODE", "decide");
    const { lineId, sentence } = await inLine(SHOW);
    await keepLine({ now: at(WRITING_WAIT_MS + 1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "send-back", check: "shows", mode: "suggest" });
    // Turned on right after: it is still never applied
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: at(WRITING_WAIT_MS) } }, { upsert: true });
    await applyLineDecisions({ now: at(WRITING_WAIT_MS + 2000) });
    expect(await Sentence.findById(sentence._id).lean()).toMatchObject({ approved: false, toRedo: false });
  });

  it("a paused Teacher page means today's 6 hours", async () => {
    await allOn();
    await setReviewerPaused(true);
    const { lineId } = await inLine(SHOW);
    await keepLine({ now: at(WRITING_WAIT_MS + 1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "send-back", mode: "suggest" });
  });

  it("a full name keeps today's path: the privacy tip, applied as before", async () => {
    await allOn();
    const { lineId } = await inLine("Emma Johnson's clothes carpeted the floor like a rug.");
    await keepLine({ now: at(1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "send-back", tip: "privateDetails", mode: "decide" });
  });

  it("words that can't be sent go to a teacher at once", async () => {
    await allOn();
    // A date written with spaces: the hiding misses it, the check after it doesn't
    const { lineId } = await inLine("Clothes carpeted the floor on 3 / 3 / 2015 like a rug.");
    await keepLine({ now: at(1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "teacher", because: "writing-not-checked" });
  });

  it("off and suggest read no switch", async () => {
    const spy = vi.spyOn(OwnerSettings, "findById");
    vi.stubEnv("REVIEWER_MODE", "suggest");
    expect(await decidingNow()).toBe(false);
    vi.stubEnv("REVIEWER_MODE", "off");
    expect(await decidingNow()).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("suggest mode: today's 6 hours, saved as before", async () => {
    vi.stubEnv("REVIEWER_MODE", "suggest");
    const { lineId } = await inLine(SHOW);
    await keepLine({ now: at(WRITING_WAIT_MS + 1000) });
    expect((await lineOf(lineId)).decided).toMatchObject({ step: "send-back", mode: "suggest" });
  });
});

describe("the hosted step: worries before ties", () => {
  it("200 waiting ties never hide a newer worry", async () => {
    await allOn();
    const ties = await inLine(SHOW);
    const tieLine = await lineOf(ties.lineId);
    // 200 more ties, all older than the worry
    await ReviewLine.insertMany(
      Array.from({ length: 200 }, (_, i) => ({
        ...tieLine,
        _id: undefined,
        sentence: ties.sentence._id,
        showHash: `old-${i}`,
        createdAt: new Date(T0.getTime() - (i + 1) * 1000),
      }))
    );
    const worry = await inLine("Clothes carpeted the floor like a soft rug.", { firstWelfare: "yes", secondChecklist: GOOD });
    expect((await lineOf(worry.lineId)).needs).toEqual([{ reader: "hosted", question: "welfare" }]);
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: true, result: { response: { concern: "no" } } }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await askHosted(SETTINGS, { now: T0 });
    vi.unstubAllGlobals();
    expect((await lineOf(worry.lineId)).answers.some((a) => a.reader === "hosted")).toBe(true);
  });
});

describe("the watch: a waiting tie", () => {
  it("raises no long-wait alert before 6 hours and 15 minutes, then does", async () => {
    await allOn();
    await inLine(SHOW);
    // The worker answered just now, so only the wait counts
    expect((await watchLine(at(6 * HOUR))).problems).not.toContain("long-wait");
    expect((await watchLine(at(6 * HOUR + 15 * 60 * 1000 - 60_000))).problems).not.toContain("long-wait");
    expect((await watchLine(at(6 * HOUR + 16 * 60 * 1000))).problems).toContain("long-wait");
  });

  it("other waits alert after 2 hours, as today", async () => {
    await allOn();
    const n = Math.random().toString(36).slice(2);
    const user = await createUser({ id: `google-${n}`, email: `${n}@example.com` });
    await createSentence(user, { show: SHOW });
    await fillLine(T0);
    await keepLine({ now: T0 });
    // (The line's own clock runs a little behind T0 here)
    expect((await watchLine(at(2 * HOUR + 5 * 60_000))).problems).toContain("long-wait");
  });
});
