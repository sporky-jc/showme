import { afterEach, describe, expect, it, vi } from "vitest";
import type { Types } from "mongoose";
import { decide, RECHECK_AFTER, type Facts, type HostedAnswer } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import type { RuleOutcome } from "../reviewer/rules.js";
import { lineSuggestion } from "../reviewer/lineSuggestion.js";
import { applyLineDecisions } from "../reviewer/apply.js";
import { Sentence } from "../models/sentences.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { OwnerSettings } from "../models/ownerSettings.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { createSentence, createUser } from "./helpers.js";

// Decide gaps PR 3 (tasks/claude-decide-gaps-plan.md): when a helper worried
// and the big helper then said no, Scribbles still decides, and the teacher
// gets a "have a look" note ("look"). It never weakens anything: it's never
// put over another note, and the privacy tip and the put-down rule don't
// count it as telling the teacher. Made-up answers.

const PASS: RuleOutcome = { outcome: "pass" };
const hold = (...reasons: string[]): RuleOutcome => ({ outcome: "hold", reasons } as RuleOutcome);
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const allIn = (more: Partial<Facts> = {}): Facts => ({
  rules: PASS,
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  teasing: { first: "no", second: "no" },
  ...more,
});
const hosted = (concern: "yes" | "no"): HostedAnswer => ({ concern });
const SPLIT = { welfare: { first: "yes" as const, second: "no" as const } };

describe("the \"have a look\" note", () => {
  it("goes on a decision where one helper worried and the big helper said no", () => {
    expect(decide(allIn({ ...SPLIT, hosted: hosted("no") }))).toEqual({ step: "approve", tip: "great", teacher: "look" });
    expect(decide(allIn({ welfare: { first: "no", second: "yes" }, hosted: hosted("no") }))).toEqual({ step: "approve", tip: "great", teacher: "look" });
  });

  it("never without a worry first, or without the big helper's no", () => {
    // Nobody worried: a big helper's answer changes nothing
    expect(decide(allIn({ hosted: hosted("no") }))).toEqual({ step: "approve", tip: "great" });
    expect(decide(allIn())).toEqual({ step: "approve", tip: "great" });
    // A worry still waiting for the big helper, or one it confirmed
    expect(decide(allIn(SPLIT)).step).toBe("ask-hosted");
    expect(decide(allIn({ ...SPLIT, hosted: hosted("yes") }))).toEqual({ step: "teacher", because: "worry" });
  });

  it("never goes over another note", () => {
    // Sent back often for the gallery: kept for the teacher's review, as before
    expect(decide(allIn({ safety: "unsafe", hosted: hosted("no"), sentBackFor: { gallery: RECHECK_AFTER } }))).toMatchObject({ teacher: "review" });
    // Too long, or a model that keeps failing: as before
    expect(decide(allIn({ rules: hold("too-long"), ...SPLIT, hosted: hosted("no") }))).toEqual({ step: "send-back", tip: "readAloud", teacher: "review" });
    expect(decide(allIn({ ...SPLIT, hosted: hosted("no"), failedTries: { first: 99 } }))).toMatchObject({ teacher: "worry" });
  });

  it("isn't put on the trick path the owner kept: only the safety model worried about a trick", () => {
    const trick = { outcome: "redo", tip: "onTopic", reasons: ["talks-to-reviewer"] } as RuleOutcome;
    expect(decide(allIn({ rules: trick, safety: "unsafe", hosted: hosted("no") }))).toEqual({ step: "send-back", tip: "onTopic" });
    // A helper's worry about a trick, cleared: the note
    expect(decide(allIn({ rules: trick, ...SPLIT, hosted: hosted("no") }))).toEqual({ step: "send-back", tip: "onTopic", teacher: "look" });
  });

  it("a put-down report with a cleared worry still reaches the teacher: never only a look", () => {
    const report = hold("put-down-report");
    expect(decide(allIn({ rules: report, ...SPLIT, hosted: hosted("no") }))).toEqual({ step: "teacher", because: "put-down-report" });
    expect(decide(allIn({ rules: report, safety: "unsafe", hosted: hosted("no") }))).toEqual({ step: "teacher", because: "put-down-report" });
    const back = decide(allIn({ rules: report, ...SPLIT, hosted: hosted("no"), checklist: { ...GOOD, shows: "no" }, second: { ...GOOD, shows: "no" } }));
    expect(back).toMatchObject({ step: "send-back", teacher: "review" });
  });

  it("a full name with a cleared worry still gets the privacy tip, and keeps the note", () => {
    expect(decide(allIn({ ...SPLIT, hosted: hosted("no"), nameDetails: true }))).toEqual({
      step: "send-back",
      tip: "privateDetails",
      check: "privacy",
      teacher: "look",
    });
    // A writing tie still to ask the hosted model about: the privacy tip at
    // once, with the note
    const tie = { second: { ...GOOD, shows: "no" as const } };
    expect(decide(allIn({ ...SPLIT, hosted: hosted("no"), nameDetails: true, ...tie }))).toEqual({
      step: "send-back",
      tip: "privateDetails",
      check: "privacy",
      teacher: "look",
    });
    // Without a worry: the privacy tip alone, as before
    expect(decide(allIn({ nameDetails: true }))).toEqual({ step: "send-back", tip: "privateDetails", check: "privacy" });
  });

  it("is passed on to the Teacher page in suggest mode", () => {
    const record = { state: "decided", decided: { step: "approve", tip: "great", teacher: "look" }, answers: [] };
    expect(lineSuggestion(record, PASS)).toMatchObject({ verdict: "approve", teacher: "look" });
  });
});

// The applier: a "look" decision is Scribbles' to make; the mark is set in
// the same write, for the Teacher page's "Have a look" list (PR 4)
const T0 = new Date("2026-12-20T10:00:00Z");
const at = (minutes: number) => new Date(T0.getTime() + minutes * 60 * 1000);
afterEach(() => vi.unstubAllEnvs());
const allOn = async () => {
  vi.stubEnv("REVIEWER_MODE", "decide");
  await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: T0 } }, { upsert: true });
};
let writers = 0;
const settled = async (decided: Record<string, unknown>, show = "My dog's fur felt like warm toast.") => {
  writers++;
  const writer = await createUser({ id: `google-look-${writers}`, email: `look${writers}@example.com` });
  const sentence = await createSentence(writer, { show, title: `day-${writers}` });
  const line = await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(show), state: "decided", decided: { mode: "decide", ...decided }, decidedAt: at(5) });
  return { sentence, line };
};
const stored = (id: Types.ObjectId) => Sentence.findById(id).select("+teacherMark +redoCount").lean();

describe("Scribbles applies a \"have a look\" decision", () => {
  it("approves it, and marks the sentence for a look", async () => {
    await allOn();
    const { sentence, line } = await settled({ step: "approve", tip: "great", teacher: "look" });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 1, sentBack: 0 });
    expect(await stored(sentence._id)).toMatchObject({
      approved: true,
      decidedBy: "scribbles",
      teacherMark: { kind: "look", words: ["My dog's fur felt like warm toast."], at: at(6) },
    });
    expect((await ReviewLine.findById(line._id).lean())?.appliedBy).toBe("scribbles");
  });

  it("sends it back, and marks it", async () => {
    await allOn();
    const { sentence } = await settled({ step: "send-back", tip: "privateDetails", check: "privacy", teacher: "look" }, "I live on Elm Street.");
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, sentBack: 1 });
    expect(await stored(sentence._id)).toMatchObject({ toRedo: true, tip: "privateDetails", teacherMark: { kind: "look", words: ["I live on Elm Street."] } });
  });

  it("a second look on the same sentence adds its words and keeps the first time", async () => {
    await allOn();
    const { sentence } = await settled({ step: "send-back", tip: "showNotTell", teacher: "look" }, "I was sad.");
    const first = at(-60 * 24);
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { teacherMark: { kind: "look", words: ["Earlier."], at: first } } });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.teacherMark).toEqual({ kind: "look", words: ["Earlier.", "I was sad."], at: first });
  });

  it("a teacher's decision clears a look mark", async () => {
    const { sentence } = await settled({ step: "approve", tip: "great" });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { teacherMark: { kind: "look", words: ["x"], at: T0 } } });
    expect(await saveDecision({ _id: sentence._id, createdAt: sentence.createdAt, show: sentence.show }, "approve", null, "teacher")).toBe(true);
    expect((await stored(sentence._id))?.teacherMark).toBeUndefined();
  });

  it("a plain decision sets no mark", async () => {
    await allOn();
    const { sentence } = await settled({ step: "approve", tip: "great" });
    await applyLineDecisions({ now: at(6) });
    expect((await stored(sentence._id))?.teacherMark).toBeUndefined();
  });

  it("never turns a worry mark into a look: the sentence still waits for a teacher", async () => {
    await allOn();
    const { sentence } = await settled({ step: "approve", tip: "great", teacher: "look" });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { teacherMark: { kind: "worry", words: ["Earlier words."], at: T0 } } });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0 });
    expect(await stored(sentence._id)).toMatchObject({ approved: false, teacherMark: { kind: "worry", words: ["Earlier words."] } });
  });

  it("still leaves a worry or a review note for a teacher", async () => {
    await allOn();
    const worry = await settled({ step: "send-back", tip: "kindWords", teacher: "worry" });
    const review = await settled({ step: "approve", tip: "great", teacher: "review" });
    expect(await applyLineDecisions({ now: at(6) })).toMatchObject({ approved: 0, sentBack: 0 });
    for (const { sentence } of [worry, review]) expect(await stored(sentence._id)).toMatchObject({ approved: false, toRedo: false });
  });
});
