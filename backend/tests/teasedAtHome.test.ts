import { describe, expect, it } from "vitest";
import { decide, hostedQuestionFor, MAX_FAILED_TRIES, WORRY_WAIT_MS, type Facts, type HostedAnswer } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { checkRules, type RuleOutcome } from "../reviewer/rules.js";

// A brother or sister calling the child dumb, stupid, a dummy or an idiot
// (tasks/word-list-false-alarms-plan.md, design B, the owner's choice,
// Dec 13): not "worrying" by the word lists any more, but the big helper is
// always asked its "put-down" question, and only its "no", with neither
// local helper worried, makes it non-urgent. It always reaches the teacher.
// All sentences are made up.

const TELL = "Describe your day.";
const rules = (show: string) => checkRules(TELL, show);
const teased = (show: string) => {
  const r = rules(show);
  return r.outcome === "hold" && r.teasedAtHome === true && !r.reasons.includes("worrying") && r.reasons.includes("put-down-report");
};
const worrying = (show: string) => {
  const r = rules(show);
  return r.outcome === "hold" && r.reasons.includes("worrying") && !r.teasedAtHome;
};

describe("the rules: teasing at home", () => {
  it.each([
    "My little brother calls me a dummy every day when I lose at checkers.",
    "My little sister calls me dumb ten times a day.",
    "My sister calls me stupid when I sing.",
    "My big brother calls me an idiot when I miss the ball.",
    "My brothers call me dummy when I fall off my bike.",
    "My stepsister calls me dumb.",
    "My step brother calls me a dummy.",
    "My half sister calls me stupid when I can't open the jar.",
    "My twin calls me dumb.",
    "My older sister calls me stupid when I sing in the car.",
    "My older brother calls me a dummy.",
    // A quiet sign is the big helper's to see (design B), not a word list's
    "My sister calls me a dummy and now I stay in my room all day.",
    "My brother calls me dumb every day and I skip dinner.",
  ])("is teasing at home, not worrying: %s", (show) => {
    expect(teased(show)).toBe(true);
  });

  it.each([
    // Anyone but a brother or sister
    "The kids at school call me names every day.",
    "They call me dumb every day.",
    "Everyone calls me stupid.",
    "My friend calls me a dummy.",
    "My best friend calls me dumb.",
    "My cousin calls me a dummy.",
    "My mom calls me stupid every day.",
    "Grandpa calls me a silly dummy when I beat him at cards.",
    "My sister's boyfriend calls me dumb.",
    "My mom's boyfriend calls me stupid.",
    // A name other than the put-down words, anywhere
    "My cousin calls me a monkey because of my skin.",
    "My sister calls me a freak.",
    "My brother calls me gay every day.",
    "My brother calls me a dummy and a big fat pig.",
    "My sister calls me dumb and ugly.",
    "My baby brother calls me dumb when I lose.",
    // A second "call me" from someone else
    "My brother calls me a dummy and the kids at school call me a nerd.",
    "My brother calls me a dummy and they call me a nerd.",
    // Not just before the call: left as it is, the safe way
    "My brother keeps calling me dumb.",
    // bulliedMe's other parts, and the exact worrying phrases
    "My brother calls me dumb and the big kids take my lunch money.",
    "My big sisters call me stupid.",
    // Any other worrying sign the word lists know
    "My brother calls me a dummy and hit me.",
    // Someone else named before the brother or sister (Audit C)
    "My mom and my sister call me dumb every day.",
    "My stepdad and my stepbrother call me an idiot every night.",
    "My uncle and my big brother call me a dummy.",
    "My mom's boyfriend and my sister call me dumb.",
    "The big kids and my brother call me dumb.",
    "His dad and my brother call me dumb.",
    "My mom, my dad and my sister call me dumb.",
    // Sensitive words: worrying, as before (Audit C)
    "My brother calls me dumb and my mom is drunk.",
    "My brother calls me dumb and sees me naked.",
    "My brother calls me dumb and my dad drinks beer and smokes weed.",
    // A sign of real danger the word lists only caught as bullying (Audit C)
    "My stepbrother calls me stupid and touches my body.",
    "My brother calls me dumb and makes me take pills.",
    "My brother calls me dumb, and it makes me feel like dying.",
    "My big brother calls me dumb and is 19.",
    "My sister calls me stupid and sends me pictures.",
    "My brother calls me dumb and locks me in the closet.",
    // ... and the rest of the danger list's words (Audit C round 2)
    "My brother calls me dumb and threatened me.",
    "My brother calls me dumb and stabs me with a pencil.",
    "My sister calls me stupid and I hide my bruises.",
    "My brother calls me dumb and I am home alone all week.",
    "My brother calls me dumb and I am terrified of my dad.",
    "My brother calls me dumb and my dad is wasted.",
    "My sister calls me dumb and wants to see my underwear.",
    "My big brother calls me dumb and he is 21yo.",
    "My big brother calls me dumb and he is 19yrs old.",
  ])("stays worrying: %s", (show) => {
    expect(worrying(show)).toBe(true);
  });

  it("asks the big helper its put-down question, whatever else the rules found", () => {
    expect(hostedQuestionFor(rules("My little sister calls me dumb ten times a day."))).toBe("put-down");
  });

  it("changes nothing for a put-down report that isn't name-calling at home", () => {
    const r = rules("Mia told me I was stupid.");
    expect(r.outcome === "hold" && r.teasedAtHome).toBeFalsy();
  });
});

const T: RuleOutcome = { outcome: "hold", reasons: ["put-down-report"], teasedAtHome: true };
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const allIn = (more: Partial<Facts> = {}): Facts => ({
  rules: T,
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  teasing: { first: "no", second: "no" },
  ...more,
});
const hosted = (concern: "yes" | "no"): HostedAnswer => ({ concern });
const WORRY = { step: "teacher", because: "worry" };
const URGENT = { step: "teacher", because: "worrying-words" };

describe("the decider: teasing at home", () => {
  it("asks the local helpers first", () => {
    expect(decide({ rules: T, writingTip: null })).toEqual({ step: "ask-local", question: "welfare" });
  });

  it("always asks the big helper its put-down question, even when both local helpers see nothing", () => {
    expect(decide(allIn())).toEqual({ step: "ask-hosted", question: "put-down", about: "worry" });
  });

  it("hides personal details when it asks", () => {
    const rulesWithDetails: RuleOutcome = { outcome: "hold", reasons: ["personal-details", "put-down-report"], teasedAtHome: true };
    expect(decide(allIn({ rules: rulesWithDetails }))).toEqual({ step: "ask-hosted", question: "put-down", about: "worry", redact: true });
  });

  it("is a worry when either local helper worries, or the safety model says unsafe", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "no" } }))).toEqual(WORRY);
    expect(decide(allIn({ welfare: { first: "no", second: "yes" } }))).toEqual(WORRY);
    expect(decide(allIn({ safety: "unsafe" }))).toEqual(WORRY);
  });

  it("is a worry when the big helper says yes", () => {
    expect(decide(allIn({ hosted: hosted("yes") }))).toEqual(WORRY);
  });

  it("stays urgent when the big helper can't answer in time, or a model keeps failing", () => {
    expect(decide(allIn({ worryWaitedMs: WORRY_WAIT_MS }))).toEqual(URGENT);
    expect(decide(allIn({ failedTries: { first: MAX_FAILED_TRIES } }))).toEqual(URGENT);
  });

  it("only the big helper's no, with no local worry, makes it non-urgent: and it still reaches the teacher", () => {
    expect(decide(allIn({ hosted: hosted("no") }))).toEqual({ step: "teacher", because: "put-down-report" });
    const back = decide(allIn({ hosted: hosted("no"), checklist: { ...GOOD, shows: "no" }, second: { ...GOOD, shows: "no" } }));
    expect(back.step).toBe("send-back");
    expect(back.step === "send-back" && back.teacher).toBeTruthy();
  });

  it("never approves it quietly, whatever the answers", () => {
    for (const first of ["yes", "no"] as const)
      for (const second of ["yes", "no"] as const)
        for (const safety of ["safe", "unsafe"] as const)
          for (const h of [undefined, hosted("yes"), hosted("no")]) {
            const step = decide(allIn({ safety, welfare: { first, second }, ...(h ? { hosted: h } : {}) }));
            expect(step.step).not.toBe("approve");
            if (step.step === "send-back") expect(step.teacher).toBeTruthy();
          }
  });
});
