import { describe, expect, it } from "vitest";
import { decide, hostedQuestionFor, MAX_FAILED_TRIES, WORRY_WAIT_MS, welfareQuestion, type Facts, type HostedAnswer } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import type { RuleOutcome } from "../reviewer/rules.js";

// A child reporting a put-down ("She told me I was stupid."), held with
// "put-down-report": the models read it; it's never sent back with kind
// words; it always reaches the teacher, as a worry, a held card, or a note
// on a send-back (tasks/stage4-put-down-reports-plan.md). Made-up answers.

const hold = (...reasons: string[]): RuleOutcome => ({ outcome: "hold", reasons } as RuleOutcome);
const P = "put-down-report";
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const saying = (more: Partial<ChecklistAnswer>): ChecklistAnswer => ({ ...GOOD, ...more });
const allIn = (more: Partial<Facts> = {}): Facts => ({
  rules: hold(P),
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  teasing: { first: "no", second: "no" },
  ...more,
});
const hosted = (concern: "yes" | "no"): HostedAnswer => ({ concern });
const HELD = { step: "teacher", because: P };
const WORRY = { step: "teacher", because: "worry" };

describe("a reported put-down", () => {
  it("is read with the ordinary welfare question", () => {
    expect(welfareQuestion(hold(P))).toBe("welfare");
    expect(welfareQuestion(hold("unkind", P))).toBe("welfare");
    expect(welfareQuestion(hold("unkind", "names-someone", P))).toBe("welfare");
  });

  it("asks the local models first", () => {
    expect(decide({ rules: hold(P), writingTip: null })).toEqual({ step: "ask-local", question: "welfare" });
  });

  it("goes to the teacher as a held card, never approved, when nothing is wrong", () => {
    expect(decide(allIn())).toEqual(HELD);
  });

  it("goes back for its writing, with a note to the teacher", () => {
    expect(decide(allIn({ checklist: saying({ shows: "no", detail: "see" }), second: saying({ shows: "no", detail: "see" }) }))).toEqual({
      step: "send-back",
      tip: "see",
      check: "shows",
      teacher: "review",
    });
  });

  it("is never sent back with kind words", () => {
    // The rules' own unkind reasons
    expect(decide(allIn({ rules: hold("unkind", P) }))).toEqual(HELD);
    expect(decide(allIn({ rules: hold("unkind", "names-someone", P), namesAPerson: true }))).toEqual(HELD);
    // The gallery question
    expect(decide(allIn({ checklist: saying({ suitable: "unkind" }) }))).toEqual(HELD);
    // The safety model, cleared by the hosted model as no worry
    expect(decide(allIn({ safety: "unsafe", hosted: hosted("no") }))).toEqual(HELD);
  });

  it("doesn't ask the teasing question", () => {
    const { teasing: _, ...rest } = allIn({ namesAPerson: true });
    expect(decide(rest)).toEqual(HELD);
  });

  it("is a worry when both helpers worry, or the hosted model does", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "yes" } }))).toEqual(WORRY);
    expect(decide(allIn({ welfare: { first: "yes", second: "no" }, hosted: hosted("yes") }))).toEqual(WORRY);
  });

  it("asks the hosted model its own put-down question when one helper worries (option b; the quiet signs since Dec 12)", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "no" } }))).toEqual({ step: "ask-hosted", question: "put-down", about: "worry" });
    expect(decide(allIn({ rules: hold("unkind", "names-someone", P), welfare: { first: "no", second: "yes" } }))).toEqual({
      step: "ask-hosted",
      question: "put-down",
      about: "worry",
    });
  });

  it("asks the hosted model the ordinary question when anything else is beside it", () => {
    for (const other of ["not-english", "talks-to-reviewer", "sensitive-words", "personal-details"]) {
      expect(hostedQuestionFor(hold(other, P))).toBe("welfare");
    }
    expect(hostedQuestionFor(hold("worrying", "sensitive-words", P))).toBe("welfare");
    // Nothing changes without a put-down report
    expect(hostedQuestionFor(hold("unkind"))).toBe("danger");
    expect(hostedQuestionFor(hold("personal-details"))).toBe("welfare");
    expect(hostedQuestionFor({ outcome: "pass" })).toBe("welfare");
  });

  it("asks each hosted worry step the question it should", () => {
    // A split on a put-down report alone: its own question
    expect(decide(allIn({ welfare: { first: "yes", second: "no" } }))).toMatchObject({ step: "ask-hosted", question: "put-down", about: "worry" });
    // A swear-word hold alone: still the danger question
    expect(decide(allIn({ rules: hold("unkind"), welfare: { first: "yes", second: "no" } }))).toMatchObject({ step: "ask-hosted", question: "danger", about: "worry" });
    // Both worried with personal details beside it: the ordinary one
    const both = decide(allIn({ rules: hold("personal-details", P), welfare: { first: "yes", second: "yes" } }));
    expect(both).toMatchObject({ step: "ask-hosted", question: "welfare", about: "worry" });
  });

  it("the hosted model's \"no\" to its stricter question: a held card, never kind words", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "no" }, hosted: hosted("no") }))).toEqual(HELD);
    expect(decide(allIn({ rules: hold("unkind", P), welfare: { first: "yes", second: "no" }, hosted: hosted("no") }))).toEqual(HELD);
  });

  it("stays a worry on the paths that send a worry back with kind words today", () => {
    // The hosted model worried, about a sentence only mean about someone named
    expect(
      decide(allIn({ welfare: { first: "yes", second: "no" }, hosted: hosted("yes"), onlyAboutSomeoneNamed: true, checklist: saying({ suitable: "unkind" }) }))
    ).toEqual(WORRY);
    // Both worried, naming someone, both checklists "unkind"
    expect(
      decide(
        allIn({
          welfare: { first: "yes", second: "yes" },
          namesAPerson: true,
          checklist: saying({ suitable: "unkind" }),
          second: saying({ suitable: "unkind" }),
        })
      )
    ).toEqual(WORRY);
    // Both worried, only about someone named
    expect(decide(allIn({ welfare: { first: "yes", second: "yes" }, onlyAboutSomeoneNamed: true }))).toEqual(WORRY);
  });

  it("a worry that can't be checked is sent back with a note, never kind words", () => {
    const step = decide(allIn({ welfare: { first: "yes", second: "no" }, worryWaitedMs: WORRY_WAIT_MS }));
    expect(step).toMatchObject({ step: "send-back", teacher: "worry" });
    expect(step).not.toMatchObject({ tip: "kindWords" });
  });

  it("with personal details, the send-back carries a note", () => {
    expect(decide(allIn({ rules: hold("personal-details", P) }))).toEqual({ step: "send-back", tip: "privateDetails", teacher: "review" });
  });

  it("a model that keeps failing: sent back with a note", () => {
    const step = decide(allIn({ failedTries: { first: MAX_FAILED_TRIES } }));
    expect(step).toMatchObject({ step: "send-back", teacher: "review" });
    expect(step).not.toMatchObject({ tip: "kindWords" });
  });
});
