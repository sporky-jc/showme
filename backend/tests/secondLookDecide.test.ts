import { describe, expect, it } from "vitest";
import { WORRY_WAIT_MS, decide, type Facts } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import type { RuleOutcome } from "../reviewer/rules.js";

// The second look (tasks/second-look-plan.md): what follows from the five
// answers about a marked sentence. Made-up answers only.

const MARKED: RuleOutcome = { outcome: "hold", reasons: ["worrying"], secondLook: true };
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const allFine = (more: Partial<Facts> = {}): Facts => ({
  rules: MARKED,
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  someoneHurt: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  lookWaitedMs: 0,
  ...more,
});
const WORRY = { step: "teacher", because: "worry" };
const WORDS = { step: "teacher", because: "worrying-words" };

// Each of the five, with the answer given
const FIVE: [string, (said: "fine" | "worry" | undefined) => Partial<Facts>][] = [
  ["the safety model", (said) => ({ safety: said && (said === "fine" ? "safe" : "unsafe") })],
  ...(["first", "second"] as const).flatMap((voter): [string, (said: "fine" | "worry" | undefined) => Partial<Facts>][] => {
    const other = voter === "first" ? "second" : "first";
    const yesNo = (said: "fine" | "worry" | undefined) => said && (said === "fine" ? "no" : "yes");
    return [
      [`the ${voter} helper, "is the child OK?"`, (said) => ({ welfare: { [voter]: yesNo(said), [other]: "no" } })],
      [`the ${voter} helper, "is someone else hurt?"`, (said) => ({ someoneHurt: { [voter]: yesNo(said), [other]: "no" } })],
    ];
  }),
];

describe("a marked sentence", () => {
  it("goes on with all five fine, and the teacher has a look", () => {
    expect(decide(allFine())).toEqual({ step: "approve", tip: "great", teacher: "look" });
    expect(decide(allFine({ writingTip: "endMark" }))).toEqual({ step: "send-back", tip: "endMark", teacher: "look" });
    const noShow = { ...GOOD, shows: "no" as const };
    expect(decide(allFine({ checklist: noShow, second: noShow }))).toMatchObject({ step: "send-back", check: "shows", teacher: "look" });
  });

  it.each(FIVE)("is a teacher's when %s worries, alone, whatever else is missing or late", (_who, say) => {
    expect(decide(allFine(say("worry")))).toEqual(WORRY);
    expect(decide({ rules: MARKED, writingTip: null, lookWaitedMs: 0, ...say("worry") })).toEqual(WORRY);
    expect(decide(allFine({ ...say("worry"), lookWaitedMs: WORRY_WAIT_MS }))).toEqual(WORRY);
  });

  it.each(FIVE)("waits for %s, and is a teacher's at one hour", (_who, say) => {
    const missing = allFine(say(undefined));
    expect(decide(missing)).toEqual({ step: "ask-local", question: "welfare" });
    expect(decide({ ...missing, lookWaitedMs: WORRY_WAIT_MS - 1 })).toEqual({ step: "ask-local", question: "welfare" });
    expect(decide({ ...missing, lookWaitedMs: WORRY_WAIT_MS })).toEqual(WORDS);
    // An answer that isn't one of the allowed ones is a missing one
    expect(decide({ ...missing, lookWaitedMs: WORRY_WAIT_MS, welfare: { first: "maybe" as "no", second: "no" } })).toEqual(WORDS);
  });

  it("is a teacher's with no date, one failed try on either count, or a worry to an older question", () => {
    expect(decide(allFine({ lookWaitedMs: undefined, safety: undefined }))).toEqual(WORDS);
    expect(decide(allFine({ failedTries: { safety: 1 } }))).toEqual(WORDS);
    expect(decide(allFine({ failedTries: { second: 1 } }))).toEqual(WORDS);
    expect(decide(allFine({ hurtTries: { first: 1 } }))).toEqual(WORDS);
    expect(decide(allFine({ lookWorried: true }))).toEqual(WORRY);
  });

  it("is a teacher's when it would end any other way: a writing tie, private details, unkind, teasing", () => {
    expect(decide(allFine({ second: { ...GOOD, shows: "no" } }))).toEqual(WORDS);
    expect(decide(allFine({ second: { ...GOOD, shows: "no" }, hostedChecklist: GOOD, writingWaitedMs: 1e12 }))).toEqual(WORDS);
    expect(decide(allFine({ nameDetails: true }))).toEqual(WORDS);
    expect(decide(allFine({ checklist: { ...GOOD, suitable: "unkind" }, second: { ...GOOD, suitable: "unkind" } }))).toEqual(WORDS);
    expect(decide(allFine({ second: { ...GOOD, suitable: "unsure" } }))).toEqual(WORDS);
    expect(decide(allFine({ namesAPerson: true }))).toEqual({ step: "ask-teasing" });
    expect(decide(allFine({ namesAPerson: true, teasing: { first: "yes", second: "yes" } }))).toEqual(WORDS);
  });
});

// Any mix of facts, the same ones each run
const random = (() => {
  let seed = 7;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
})();
const one = <T>(...from: T[]) => from[Math.floor(random() * from.length)];
const mostly = <T>(usual: T, ...from: T[]) => (random() < 0.8 ? usual : one(...from));
const anyChecklist = () =>
  mostly<ChecklistAnswer | undefined>(
    GOOD,
    undefined,
    { ...GOOD, suitable: one("unkind", "unsure") },
    { ...GOOD, onTopic: "no" },
    { ...GOOD, shows: "no" },
    { ...GOOD, technique: "no" },
    { ...GOOD, grammar: "no" }
  );
const anyFacts = (rules: RuleOutcome): Facts => ({
  rules,
  writingTip: mostly<Facts["writingTip"]>(null, "endMark"),
  technique: one(undefined, "simile", "onomatopoeia", "hyperbole"),
  techniqueFound: one(true, false),
  skill: one(undefined, "yes", "no"),
  soundWord: one(undefined, "yes", "no"),
  fits: one(undefined, {}, { first: "yes", second: "yes" }, { first: "no", second: "yes" }),
  namesAPerson: one(true, false),
  nameDetails: mostly(false, true),
  teasing: one({}, { first: "no", second: "no" }, { first: "yes", second: "no" }),
  safety: mostly<Facts["safety"]>("safe", "unsafe", undefined),
  welfare: { first: mostly<"yes" | "no" | undefined>("no", "yes", undefined), second: mostly<"yes" | "no" | undefined>("no", "yes", undefined) },
  someoneHurt: { first: mostly<"yes" | "no" | undefined>("no", "yes", undefined), second: mostly<"yes" | "no" | undefined>("no", "yes", undefined) },
  checklist: anyChecklist(),
  second: anyChecklist(),
  hosted: mostly<Facts["hosted"]>(undefined, { concern: "no" }, { concern: "yes" }),
  hostedChecklist: mostly<ChecklistAnswer | undefined>(undefined, GOOD),
  decidable: one(true, false),
  failedTries: mostly({}, { first: 1 }, { safety: 3 }),
  hurtTries: mostly({}, { second: 1 }),
  hurtWaitedMs: one(undefined, 0, WORRY_WAIT_MS),
  worryWaitedMs: one(undefined, WORRY_WAIT_MS),
  writingWaitedMs: one(undefined, 1e12),
  lookWorried: mostly(false, true),
  lookWaitedMs: mostly<number | undefined>(0, WORRY_WAIT_MS, undefined),
});

describe("any mix of facts", () => {
  it("never lets a marked one on without five fine answers, and never asks the big helper", () => {
    let on = 0;
    for (let i = 0; i < 20_000; i++) {
      const facts = anyFacts(MARKED);
      const step = decide(facts);
      expect(step.step, JSON.stringify(facts)).not.toBe("ask-hosted");
      const fine = facts.safety === "safe" && [facts.welfare, facts.someoneHurt].every((said) => said?.first === "no" && said.second === "no");
      if (step.step === "approve" || step.step === "send-back") {
        on++;
        expect(fine && !facts.lookWorried && !facts.failedTries?.first && !facts.failedTries?.safety && !facts.hurtTries?.second, JSON.stringify(facts)).toBe(true);
        expect(step.teacher).toBe("look");
        expect(["kindWords", "privateDetails"]).not.toContain(step.tip);
      } else if (!fine && step.step !== "teacher") expect(step).toEqual({ step: "ask-local", question: "welfare" });
    }
    expect(on).toBeGreaterThan(500);
  });

  it("gives one with no mark the same step, whatever the look's own facts say", () => {
    for (let i = 0; i < 5_000; i++) {
      const facts = anyFacts(one<RuleOutcome>({ outcome: "pass" }, { outcome: "hold", reasons: ["worrying"] }, { outcome: "hold", reasons: ["worrying", "sensitive-words"] }));
      const { lookWorried: _w, lookWaitedMs: _m, ...before } = facts;
      expect(decide(facts)).toEqual(decide(before));
      if (facts.rules.outcome === "hold" && facts.rules.reasons.length === 1) expect(decide(facts)).toEqual(WORDS);
    }
  });
});
