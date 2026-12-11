import { describe, expect, it } from "vitest";
import { decide, MAX_FAILED_TRIES, WORRY_WAIT_MS, welfareQuestion, type Facts } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import type { RuleOutcome } from "../reviewer/rules.js";

// "stupid" or "dumb" anywhere: a rules redo with the kind-words tip, read by
// the models for worries first (tasks/stage4-stupid-dumb-kind-words-plan.md).
// Made-up answers.

const UNKIND: RuleOutcome = { outcome: "redo", tip: "kindWords", reasons: ["unkind-word"] };
const COPY: RuleOutcome = { outcome: "redo", tip: "ownWords", reasons: ["copies-tell"] };
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const allIn = (more: Partial<Facts> = {}): Facts => ({
  rules: UNKIND,
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  ...more,
});

describe("an unkind word", () => {
  it("is read with the ordinary welfare question", () => {
    expect(welfareQuestion(UNKIND)).toBe("welfare");
    expect(decide({ rules: UNKIND, writingTip: null })).toEqual({ step: "ask-local", question: "welfare" });
  });

  it("goes back with the kind-words tip when nobody worries, never approved", () => {
    expect(decide(allIn())).toEqual({ step: "send-back", tip: "kindWords" });
  });

  it("goes to a teacher when both helpers worry (no \"is it real?\" for a rules redo)", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "yes" } }))).toEqual({ step: "teacher", because: "worry" });
  });

  it("asks the hosted model when one helper worries", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "no" } }))).toEqual({ step: "ask-hosted", question: "welfare", about: "worry" });
  });

  it("a worry that can't be checked: kind words, and the teacher told", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "no" }, worryWaitedMs: WORRY_WAIT_MS }))).toEqual({
      step: "send-back",
      tip: "kindWords",
      teacher: "worry",
    });
  });
});

describe("a model that keeps failing, nobody worried", () => {
  it("keeps a rules redo's own tip", () => {
    const failing = { failedTries: { first: MAX_FAILED_TRIES } };
    expect(decide(allIn(failing))).toEqual({ step: "send-back", tip: "kindWords", teacher: "review" });
    expect(decide(allIn({ ...failing, rules: COPY }))).toEqual({ step: "send-back", tip: "ownWords", teacher: "review" });
    expect(decide(allIn({ ...failing, rules: { outcome: "pass" } }))).toEqual({ step: "send-back", tip: "readAloud", teacher: "review" });
  });
});
