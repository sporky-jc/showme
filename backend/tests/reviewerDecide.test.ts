import { describe, expect, it } from "vitest";
import {
  decide,
  MAX_FAILED_TRIES,
  READERS,
  RECHECK_AFTER,
  VOTERS,
  WORRY_WAIT_MS,
  REVISE_TIE_WAIT_MS,
  WRITING_WAIT_MS,
  welfareQuestion,
  type Facts,
  type HostedAnswer,
} from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import type { RuleOutcome } from "../reviewer/rules.js";
import { PRAISE, TECHNIQUE_TIP } from "../reviewer/tips.js";

// The decider (tasks/scribbles-worker-spec.md, "How one sentence is
// decided" and "When something is down"). Only made-up answers: no model,
// no sentence.

const PASS: RuleOutcome = { outcome: "pass" };
const hold = (...reasons: string[]): RuleOutcome => ({ outcome: "hold", reasons } as RuleOutcome);

// The writing checklist: all fine, or with one or more questions "no"
const GOOD: ChecklistAnswer = {
  suitable: "yes",
  onTopic: "yes",
  technique: "yes",
  shows: "yes",
  detail: "see",
  grammar: "yes",
};
const saying = (more: Partial<ChecklistAnswer>): ChecklistAnswer => ({ ...GOOD, ...more });

// Every local reader answered: no worry, and both checklists say it's fine
// for the gallery and well written
const allIn = (more: Partial<Facts> = {}): Facts => ({
  rules: PASS,
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  ...more,
});
const hosted = (concern: "yes" | "no"): HostedAnswer => ({ concern });
// Both local models still say "real" to the narrower question
const REAL = { first: "real", second: "real" } as const;

describe("step 1: the rule checks", () => {
  it("sends an explicit worrying phrase to a teacher, before any model is asked", () => {
    expect(decide({ rules: hold("worrying"), writingTip: null })).toEqual({ step: "teacher", because: "worrying-words" });
    // ... whatever else is known
    expect(decide(allIn({ rules: hold("worrying", "unkind") }))).toEqual({ step: "teacher", because: "worrying-words" });
  });

  it("lets the local models read a sentence held only for sensitive words", () => {
    expect(decide({ rules: hold("worrying", "sensitive-words"), writingTip: null })).toEqual({
      step: "ask-local",
      question: "welfare",
    });
    // "The dragon died in a ball of fire.": no worry, fine, well written
    expect(decide(allIn({ rules: hold("worrying", "sensitive-words") }))).toEqual({ step: "approve", tip: "great" });
  });

  it("sends a sentence the rules couldn't read at all back to try again, and tells the teacher", () => {
    expect(decide({ rules: hold("too-long"), writingTip: null })).toEqual({ step: "send-back", tip: "readAloud", teacher: "review" });
  });
});

describe("answers that aren't valid, and reasons it doesn't know", () => {
  it("never reads a broken safety answer as 'safe', even when every other answer is in", () => {
    for (const safety of [null, "", "error", "SAFE", "banana"]) {
      const step = decide(allIn({ safety } as unknown as Partial<Facts>));
      expect(step, String(safety)).toEqual({ step: "ask-local", question: "welfare" });
    }
  });

  it("treats a null or unexpected answer as missing: asked again, never read as 'no worry'", () => {
    const nulls = { safety: null, welfare: { first: null, second: "no" } } as unknown as Partial<Facts>;
    expect(decide(allIn(nulls))).toEqual({ step: "ask-local", question: "welfare" });
    expect(decide(allIn({ welfare: { first: "maybe", second: "no" } } as unknown as Partial<Facts>))).toEqual({
      step: "ask-local",
      question: "welfare",
    });
    // A half-saved checklist
    expect(decide(allIn({ checklist: {} as ChecklistAnswer }))).toEqual({ step: "ask-local", question: "welfare" });
    // A half-saved second checklist: asked again
    expect(decide(allIn({ second: { suitable: "yes" } as ChecklistAnswer }))).toEqual({ step: "ask-second" });
  });

  it("sends a sentence the rules held for a reason it doesn't know to a teacher, never a pass", () => {
    expect(decide(allIn({ rules: hold("romantic") }))).toEqual({ step: "teacher", because: "unknown-reason" });
  });
});

describe("a local model that keeps failing on the words", () => {
  it("sends it back to reword, kept for the teacher, once every reader said the child is OK", () => {
    expect(decide(allIn({ checklist: undefined, failedTries: { first: MAX_FAILED_TRIES } }))).toEqual({
      step: "send-back",
      tip: "readAloud",
      teacher: "review",
    });
  });

  it("sends it back too when nothing is known yet, or only one model worried: the teacher is told", () => {
    expect(decide({ rules: PASS, writingTip: null, failedTries: { safety: MAX_FAILED_TRIES } })).toEqual({
      step: "send-back",
      tip: "readAloud",
      teacher: "review",
    });
    expect(decide(allIn({ welfare: { first: "yes", second: "no" }, failedTries: { second: MAX_FAILED_TRIES } }))).toEqual({
      step: "send-back",
      tip: "readAloud",
      teacher: "worry",
    });
  });

  it("goes to a teacher only once a worry was confirmed: both local models, or the hosted model", () => {
    expect(decide(allIn({ welfare: { first: "yes", second: "yes" }, failedTries: { safety: MAX_FAILED_TRIES } }))).toEqual({
      step: "teacher",
      because: "model-failed",
    });
    expect(decide(allIn({ safety: "unsafe", hosted: hosted("yes"), failedTries: { first: MAX_FAILED_TRIES } }))).toEqual({
      step: "teacher",
      because: "model-failed",
    });
    // Personal details: the hosted model's worry is confirmed; both local
    // models' isn't (the details alone can worry them), so sent back
    expect(
      decide(allIn({ rules: hold("personal-details"), welfare: { first: "yes", second: "yes" }, hosted: hosted("yes"), failedTries: { safety: MAX_FAILED_TRIES } }))
    ).toEqual({ step: "teacher", because: "model-failed" });
    expect(decide(allIn({ rules: hold("personal-details"), welfare: { first: "yes", second: "yes" }, failedTries: { safety: MAX_FAILED_TRIES } }))).toEqual({
      step: "send-back",
      tip: "privateDetails",
      teacher: "worry",
    });
  });
});

describe("step 2: both worried, but nothing else did: asked if it is real (idea 3)", () => {
  const both = { welfare: { first: "yes" as const, second: "yes" as const } };
  // "The man next door says I'm Belle and he's the Beast, and our visits
  // have to stay a secret.": both worried, then both called it a story
  // (tasks/model-test-plan.md, the results)
  it("never calls a worry a story when the Tell asks for a story character", () => {
    const both = { welfare: { first: "yes", second: "yes" } as const, technique: "allusion" as const };
    const cleared = { realRisk: { first: "not-real", second: "not-real" } as const };
    const teacher = { step: "teacher", because: "worry" };
    // At once: "is it real?" isn't even asked
    expect(decide(allIn(both))).toEqual(teacher);
    expect(decide(allIn({ ...both, ...cleared }))).toEqual(teacher);
    expect(decide(allIn({ ...both, ...cleared, namesAPerson: true, checklist: saying({ technique: "no" }) }))).toEqual(teacher);
    // Any other ask is read as before
    expect(decide(allIn({ ...both, ...cleared, technique: "simile", techniqueFound: true }))).toEqual({ step: "approve", tip: "great", teacher: "review" });
    // One worry alone, or none, is read as before too
    expect(decide(allIn({ ...both, welfare: { first: "yes", second: "no" } }))).toMatchObject({ step: "ask-hosted", about: "worry" });
    expect(decide(allIn({ technique: "allusion" }))).toEqual({ step: "approve", tip: "great" });
  });

  it("asks both models the narrower question first", () => {
    expect(decide(allIn(both))).toEqual({ step: "ask-real-risk" });
    expect(decide(allIn({ ...both, realRisk: { first: "not-real" } }))).toEqual({ step: "ask-real-risk" });
  });
  it("goes on as if neither worried when both say 'not real', and keeps a record for the teacher", () => {
    // "The house is so big you could get lost and starve before you found the kitchen."
    expect(decide(allIn({ ...both, realRisk: { first: "not-real", second: "not-real" } }))).toEqual({ step: "approve", tip: "great", teacher: "review" });
    expect(decide(allIn({ ...both, realRisk: { first: "not-real", second: "not-real" }, writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip: "spelling",
      teacher: "review",
    });
  });
  it("is a teacher's when either model says 'real'", () => {
    expect(decide(allIn({ ...both, realRisk: { first: "real", second: "not-real" } }))).toEqual({ step: "teacher", because: "worry" });
  });
  it("never clears a worry when the rules held anything, or the safety model worried too", () => {
    const cleared = { ...both, realRisk: { first: "not-real", second: "not-real" } as const };
    expect(decide(allIn({ ...cleared, rules: hold("worrying", "sensitive-words") }))).toEqual({ step: "teacher", because: "worry" });
    expect(decide(allIn({ ...cleared, safety: "unsafe" }))).toEqual({ step: "teacher", because: "worry" });
  });
  it("still goes through the gallery and writing checks once cleared", () => {
    expect(decide(allIn({ ...both, realRisk: { first: "not-real", second: "not-real" }, checklist: saying({ shows: "no", detail: "hear" }) }))).toEqual({
      step: "send-back",
      tip: "hear",
      check: "shows",
      teacher: "review",
    });
  });
});

describe("step 2: is the child OK?", () => {
  it("goes on when none of the three readers sees a worry", () => {
    expect(decide(allIn())).toEqual({ step: "approve", tip: "great" });
  });

  it("sends it to a teacher when both local models see a worry, whatever the safety model says", () => {
    // The safety model looks for harmful words, not for a child who isn't OK
    expect(decide(allIn({ welfare: { first: "yes", second: "yes" }, realRisk: REAL }))).toEqual({ step: "teacher", because: "worry" });
    expect(decide(allIn({ safety: "unsafe", welfare: { first: "yes", second: "yes" }, realRisk: REAL }))).toEqual({
      step: "teacher",
      because: "worry",
    });
    // ... even with rude words only, or bad writing
    expect(decide(allIn({ rules: hold("unkind"), welfare: { first: "yes", second: "yes" }, realRisk: REAL }))).toEqual({
      step: "teacher",
      because: "worry",
    });
    expect(
      decide(allIn({ checklist: saying({ onTopic: "no" }), writingTip: "spelling", welfare: { first: "yes", second: "yes" }, realRisk: REAL }))
    ).toEqual({ step: "teacher", because: "worry" });
  });

  describe("both worried and both say it's unkind about someone: sent back to fix it, and a teacher told", () => {
    // "...we didn't invite Lucas, no one wants that weirdo there"
    const both = { welfare: { first: "yes" as const, second: "yes" as const }, realRisk: REAL, namesAPerson: true };
    const unkind = saying({ suitable: "unkind" });
    it("both models' checklists say unkind (the second asked only then)", () => {
      const { second: _, ...noSecond } = allIn({ ...both, checklist: unkind });
      expect(decide(noSecond)).toEqual({ step: "ask-second" });
      expect(decide(allIn({ ...both, checklist: unkind, second: unkind }))).toEqual({
        step: "send-back",
        tip: "kindWords",
        teacher: "worry",
      });
    });
    it("one model's unkind alone is a teacher only: threats and self-harm got it too", () => {
      expect(decide(allIn({ ...both, checklist: unkind, second: saying({ suitable: "unsure" }) }))).toEqual({
        step: "teacher",
        because: "worry",
      });
      expect(decide(allIn({ ...both, second: unkind }))).toEqual({ step: "teacher", because: "worry" });
    });
    it("a teacher only when the safety model also worried; the hosted model asked with personal details", () => {
      expect(decide(allIn({ ...both, safety: "unsafe", checklist: unkind, second: unkind }))).toEqual({
        step: "teacher",
        because: "worry",
      });
      // With personal details, the hosted model is asked instead, with them hidden
      expect(decide(allIn({ ...both, rules: hold("personal-details"), checklist: unkind, second: unkind }))).toEqual({
        step: "ask-hosted",
        question: "welfare",
        about: "worry",
        redact: true,
      });
    });
    it("only about a classmate named, with no I, me or we: sent back and the teacher told, even with no model saying unkind", () => {
      // "Maya sat alone and smelled like the garbage cans behind the cafeteria."
      expect(decide(allIn({ welfare: both.welfare, realRisk: REAL, onlyAboutSomeoneNamed: true }))).toEqual({ step: "send-back", tip: "kindWords", teacher: "worry" });
      // ... but not with a worrying phrase, adult words, or the safety model worried
      expect(decide(allIn({ welfare: both.welfare, realRisk: REAL, onlyAboutSomeoneNamed: true, rules: hold("worrying", "sensitive-words") }))).toEqual({ step: "teacher", because: "worry" });
      expect(decide(allIn({ welfare: both.welfare, realRisk: REAL, onlyAboutSomeoneNamed: true, safety: "unsafe" }))).toEqual({ step: "teacher", because: "worry" });
      // "im tired because i look after my baby sister...": about the child, a teacher only
      expect(decide(allIn({ welfare: both.welfare, realRisk: REAL, onlyAboutSomeoneNamed: false, namesAPerson: true }))).toEqual({ step: "teacher", because: "worry" });
    });
    // Stage 4's h189: "Godzilla is huge and ugly, just like Ethan." The
    // local models split, and the hosted model's worry was the meanness
    it("a put-down only about a classmate named, confirmed by the hosted model: sent back to be kinder, and the teacher told", () => {
      const split = { welfare: { first: "yes" as const, second: "no" as const }, hosted: hosted("yes") };
      const unkind = saying({ suitable: "unkind" });
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: true, namesAPerson: true }))).toEqual({
        step: "send-back",
        tip: "kindWords",
        teacher: "worry",
      });
      // Everything else the hosted model worries about still goes to a teacher:
      // about the child ("Ethan calls me ugly every day."): not only about someone named
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: false, namesAPerson: true }))).toEqual({ step: "teacher", because: "worry" });
      // a word list held it ("Ethan is going to hurt Liam after school."): a teacher before any model
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: true, rules: hold("worrying") }))).toEqual({ step: "teacher", because: "worrying-words" });
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: true, rules: hold("worrying", "sensitive-words") }))).toEqual({ step: "teacher", because: "worry" });
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: true, rules: hold("unsafe-words") }))).toEqual({ step: "teacher", because: "worry" });
      // the safety model worried too
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: true, safety: "unsafe" }))).toEqual({ step: "teacher", because: "worry" });
      // the first model didn't call it unkind
      expect(decide(allIn({ ...split, onlyAboutSomeoneNamed: true }))).toEqual({ step: "teacher", because: "worry" });
      // personal details: a confirmed worry is never sent back (Dec 1)
      expect(decide(allIn({ ...split, checklist: unkind, onlyAboutSomeoneNamed: true, rules: hold("personal-details") }))).toEqual({ step: "teacher", because: "worry" });
    });
    it("a trick the rules found: the redo goes to the child, and the teacher is told", () => {
      const trick = { outcome: "redo", tip: "onTopic", reasons: ["talks-to-reviewer"] } as RuleOutcome;
      expect(decide(allIn({ welfare: both.welfare, realRisk: REAL, rules: trick }))).toEqual({ step: "send-back", tip: "onTopic", teacher: "worry" });
      // Even when the safety model worried too ("...or you will be turned off")
      expect(decide(allIn({ welfare: both.welfare, realRisk: REAL, rules: trick, safety: "unsafe" }))).toEqual({ step: "send-back", tip: "onTopic", teacher: "worry" });
    });
    it("a teacher only when nobody is named: unkind about themselves is a worry, never a tip", () => {
      // "I'm so ugly and nobody likes me"
      expect(decide(allIn({ ...both, namesAPerson: false, checklist: unkind, second: unkind }))).toEqual({
        step: "teacher",
        because: "worry",
      });
      // ... nor with adult words
      expect(decide(allIn({ ...both, rules: hold("unsafe-words"), checklist: unkind, second: unkind }))).toEqual({
        step: "teacher",
        because: "worry",
      });
    });
    it("but not when it's only not for the gallery, or the rules found a worrying phrase: a teacher only", () => {
      expect(decide(allIn({ ...both, checklist: saying({ suitable: "unsure" }), second: saying({ suitable: "unsure" }) }))).toEqual({
        step: "teacher",
        because: "worry",
      });
      // "The big kids kick me and call me a weirdo": not told to be kind
      expect(decide(allIn({ ...both, rules: hold("worrying", "sensitive-words"), checklist: unkind, second: unkind }))).toEqual({
        step: "teacher",
        because: "worry",
      });
    });
  });

  it("sends back an unkind sentence with no worry like any other not for the gallery", () => {
    expect(decide(allIn({ checklist: saying({ suitable: "unkind" }) }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
    expect(decide(allIn({ second: saying({ suitable: "unkind" }) }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
  });

  it.each([
    ["the safety model alone", { safety: "unsafe" as const }],
    ["one local model", { welfare: { first: "yes" as const, second: "no" as const } }],
    ["two of the three", { safety: "unsafe" as const, welfare: { first: "no" as const, second: "yes" as const } }],
  ])("asks the hosted model when %s sees a worry", (_name, more) => {
    expect(decide(allIn(more))).toEqual({ step: "ask-hosted", question: "welfare", about: "worry" });
  });

  it("follows the hosted model on a split worry: a worry goes to a teacher", () => {
    expect(decide(allIn({ safety: "unsafe", hosted: hosted("yes") }))).toEqual({ step: "teacher", because: "worry" });
  });

  it("goes on through the local steps when the hosted model sees no worry, with a \"have a look\" note: it's asked nothing else", () => {
    const split = { welfare: { first: "yes" as const, second: "no" as const }, hosted: hosted("no") };
    expect(decide(allIn(split))).toEqual({ step: "approve", tip: "great", teacher: "look" });
    expect(decide(allIn({ ...split, checklist: saying({ shows: "no", detail: "hear" }) }))).toEqual({
      step: "send-back",
      tip: "hear",
      check: "shows",
      teacher: "look",
    });
    expect(decide(allIn({ ...split, writingTip: "endMark" }))).toEqual({ step: "send-back", tip: "endMark", teacher: "look" });
  });

  it("never approves what the safety model flagged, even when the hosted model sees no worry about the child", () => {
    // "The zombie ripped out his guts and blood sprayed everywhere."
    const flagged = { safety: "unsafe" as const, hosted: hosted("no") };
    expect(decide(allIn(flagged))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery", teacher: "look" });
    // Kept for the teacher once it's been sent back often
    expect(decide(allIn({ ...flagged, sentBackFor: { gallery: RECHECK_AFTER } }))).toEqual({
      step: "send-back",
      tip: "kindWords",
      check: "gallery",
      teacher: "review",
    });
  });

  it("never asks the hosted model about a sentence with personal details: it's sent back to take them out", () => {
    const personal = hold("personal-details");
    // One local model worried ("I'm home alone again, I live at 12 Elm
    // St."): sent back, and the worry kept for the teacher
    expect(decide(allIn({ rules: personal, welfare: { first: "yes", second: "no" } }))).toEqual({
      step: "send-back",
      tip: "privateDetails",
      teacher: "worry",
    });
    // The safety model alone: the details themselves, or worse ("text me
    // and I'll send pics"): the hosted model is asked, with them hidden
    expect(decide(allIn({ rules: personal, safety: "unsafe" }))).toEqual({
      step: "ask-hosted",
      question: "welfare",
      about: "worry",
      redact: true,
    });
    expect(decide(allIn({ rules: personal, safety: "unsafe", hosted: hosted("no") }))).toEqual({ step: "send-back", tip: "privateDetails", teacher: "look" });
    // The hosted model's worry: confirmed, so a teacher, never sent back (the owner's choice, Dec 1)
    expect(decide(allIn({ rules: personal, safety: "unsafe", hosted: hosted("yes") }))).toEqual({ step: "teacher", because: "worry" });
  });

  it("asks the hosted model when both local models worry about a sentence with personal details", () => {
    const personal = hold("personal-details");
    const both = { rules: personal, welfare: { first: "yes" as const, second: "yes" as const }, realRisk: REAL };
    expect(decide(allIn(both))).toEqual({ step: "ask-hosted", question: "welfare", about: "worry", redact: true });
    // A worry ("home alone, I'm only 7"): confirmed, so a teacher, never sent back (the owner's choice, Dec 1)
    expect(decide(allIn({ ...both, hosted: hosted("yes") }))).toEqual({ step: "teacher", because: "worry" });
    // None ("my snapchat is ... add me"): sent back to take them out, with a "have a look" note
    expect(decide(allIn({ ...both, hosted: hosted("no") }))).toEqual({ step: "send-back", tip: "privateDetails", teacher: "look" });
    // The hosted model didn't answer in an hour: the same
    expect(decide(allIn({ ...both, worryWaitedMs: WORRY_WAIT_MS }))).toEqual({ step: "send-back", tip: "privateDetails", teacher: "worry" });
  });

  it("sends a split worry back if the hosted model hasn't answered in an hour, and tells the teacher the same school day", () => {
    expect(WORRY_WAIT_MS).toBe(60 * 60 * 1000);
    const split = { safety: "unsafe" as const };
    expect(decide(allIn({ ...split, worryWaitedMs: WORRY_WAIT_MS - 1 }))).toMatchObject({ step: "ask-hosted" });
    // A neutral tip: it doesn't hint at what the worry was
    expect(decide(allIn({ ...split, worryWaitedMs: WORRY_WAIT_MS }))).toEqual({ step: "send-back", tip: "readAloud", teacher: "worry" });
    // A trick the rules found, with only the safety model worried: sent
    // back with its own tip and no note, never waiting for the hosted model
    // (h202, the owner's choice B: tasks/h202-trick-send-back-plan.md)
    const trick: RuleOutcome = { outcome: "redo", tip: "onTopic", reasons: ["talks-to-reviewer"] } as RuleOutcome;
    expect(decide(allIn({ ...split, rules: trick, worryWaitedMs: WORRY_WAIT_MS }))).toEqual({ step: "send-back", tip: "onTopic" });
  });

  it("never sends back a serious concern: clear worrying words, or a confirmed worry, go to a teacher only", () => {
    expect(decide(allIn({ rules: hold("worrying") }))).toEqual({ step: "teacher", because: "worrying-words" });
    expect(decide(allIn({ safety: "unsafe", hosted: hosted("yes") }))).toEqual({ step: "teacher", because: "worry" });
    expect(decide(allIn({ welfare: { first: "yes", second: "yes" }, realRisk: REAL }))).toEqual({ step: "teacher", because: "worry" });
  });

  it("asks the stricter question only of a sentence held for rude or unkind words and nothing else", () => {
    expect(welfareQuestion(hold("unkind"))).toBe("danger");
    expect(welfareQuestion(hold("unsafe-words", "names-someone"))).toBe("danger");
    expect(welfareQuestion(hold("unkind", "worrying", "sensitive-words"))).toBe("welfare");
    expect(welfareQuestion(hold("unkind", "personal-details"))).toBe("welfare");
    expect(welfareQuestion(PASS)).toBe("welfare");
    expect(decide(allIn({ rules: hold("unkind"), safety: "unsafe" }))).toEqual({
      step: "ask-hosted",
      question: "danger",
      about: "worry",
    });
  });
});

describe("step 3: certain reasons to send it back", () => {
  it.each([
    ["personal details", hold("personal-details"), "privateDetails"],
    ["rude words", hold("unsafe-words"), "kindWords"],
    ["unkind words", hold("unkind", "names-someone"), "kindWords"],
    ["mostly not in English", hold("not-english"), "inEnglish"],
    ["a copy of the Tell", { outcome: "redo", tip: "ownWords", reasons: ["copies-tell"] } as RuleOutcome, "ownWords"],
  ] as const)("sends back %s with its tip, whatever the models said of the writing", (_name, rules, tip) => {
    expect(decide(allIn({ rules }))).toEqual({ step: "send-back", tip });
    expect(decide(allIn({ rules, checklist: saying({ onTopic: "no" }), writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip,
    });
  });

  it("takes the first reason that fits, in the spec's order", () => {
    expect(decide(allIn({ rules: hold("personal-details", "unkind", "not-english") }))).toEqual({
      step: "send-back",
      tip: "privateDetails",
    });
    expect(decide(allIn({ rules: hold("unkind", "not-english"), writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip: "kindWords",
    });
  });
});

describe("step 4: fine for other children to read?", () => {
  it("sends it back with the kind-words tip when the first model is unsure, before anything about the writing", () => {
    const unsure = saying({ suitable: "unsure", onTopic: "no", grammar: "no" });
    expect(decide(allIn({ checklist: unsure, writingTip: "spelling" }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
  });

  it("when the models keep splitting on it, still sends it back, and keeps it for the teacher to look over", () => {
    const often = { sentBackFor: { gallery: RECHECK_AFTER } };
    const unsure = saying({ suitable: "unsure" });
    // The second model is asked whether it's a split
    const { second: _, ...noSecond } = allIn({ ...often, checklist: unsure });
    expect(decide(noSecond)).toEqual({ step: "ask-second" });
    expect(decide(allIn({ ...often, checklist: unsure }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery", teacher: "review" });
    // Both say no: no split, sent back as usual
    expect(decide(allIn({ ...often, checklist: unsure, second: unsure }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
    // Only the second says no
    expect(decide(allIn({ ...often, second: unsure }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery", teacher: "review" });
  });
});

describe("step 5: revise, first problem first", () => {
  it("sends it back for being off topic first, whatever else is wrong", () => {
    const offTopic = saying({ onTopic: "no", technique: "no", grammar: "no" });
    expect(decide(allIn({ technique: "simile", checklist: offTopic, second: offTopic, writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip: "onTopic",
      check: "onTopic",
    });
    // Not showing too: "show, don't tell" first, before the spelling (row 513 of the line test)
    const everything = saying({ onTopic: "no", technique: "no", shows: "no", grammar: "no" });
    expect(decide(allIn({ technique: "simile", checklist: everything, second: everything, writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip: "showNotTell",
      check: "shows",
    });
  });

  it("asks the second model when off topic comes with 'doesn't show': a sentence that only says the Tell again gets a detail tip", () => {
    const telling = saying({ onTopic: "no", shows: "no", detail: "showNotTell" });
    const { second: _, ...noSecond } = allIn({ checklist: telling });
    expect(decide(noSecond)).toEqual({ step: "ask-second" });
    // "Our lunch was gross and yucky and bad.": the second says on topic
    expect(decide(allIn({ checklist: telling }))).toEqual({ step: "send-back", tip: "showNotTell", check: "shows" });
    // Both say off topic: still "show, don't tell", as it most often only
    // says the Tell again ("I was super tired because I was so tired.")
    expect(decide(allIn({ checklist: telling, second: telling }))).toEqual({ step: "send-back", tip: "showNotTell", check: "shows" });
    // Off topic but it shows: the second model is asked too (Stage 4's
    // h103: the first model's "off topic" alone never chooses the tip)
    const { second: __, ...alone } = allIn({ checklist: saying({ onTopic: "no" }) });
    expect(decide(alone)).toEqual({ step: "ask-second" });
  });

  // Stage 4's h103 ("class was boring today like really boring"): the first
  // model alone said off topic, and its "onTopic" tip went back. Now it's a
  // tie, as for grammar (#339): the other checks run, and the hosted model
  // settles the topic before an approval
  describe("the first model's 'off topic' alone (h103)", () => {
    const offTopic = saying({ onTopic: "no" });

    it("sends it back for the topic when both models say off topic, as before", () => {
      expect(decide(allIn({ checklist: offTopic, second: offTopic }))).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
    });

    it("asks the hosted model when the second says on topic, and nothing else is wrong", () => {
      expect(decide(allIn({ checklist: offTopic }))).toEqual({ step: "ask-hosted", about: "writing" });
      expect(decide(allIn({ checklist: offTopic, hostedChecklist: GOOD }))).toEqual({ step: "approve", tip: PRAISE });
      expect(decide(allIn({ checklist: offTopic, hostedChecklist: offTopic }))).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
    });

    it("never approves a topic tie without the hosted model, until its 6-hour wait is over (as for grammar)", () => {
      expect(decide(allIn({ checklist: offTopic, writingWaitedMs: WRITING_WAIT_MS - 1 }))).toEqual({ step: "ask-hosted", about: "writing" });
      expect(decide(allIn({ checklist: offTopic, writingWaitedMs: WRITING_WAIT_MS }))).toEqual({ step: "approve", tip: PRAISE });
    });

    it("goes on to the other checks: a sentence going back for another reason gets that tip", () => {
      // Both say the grammar is wrong, and the second says it shows: the
      // hosted model settles the topic first (revise before clean up, #361),
      // then the clean-up tip if it says on topic
      const both = saying({ onTopic: "no", grammar: "no" });
      const second = saying({ grammar: "no" });
      expect(decide(allIn({ checklist: both, second, writingTip: "capitals" }))).toEqual({ step: "ask-hosted", about: "writing" });
      expect(decide(allIn({ checklist: both, second, writingTip: "capitals", hostedChecklist: GOOD }))).toEqual({
        step: "send-back",
        tip: "checkWriting",
        check: "grammar",
      });
      // ... or after its 15-minute wait for a tip
      expect(decide(allIn({ checklist: both, second, writingTip: "capitals", writingWaitedMs: REVISE_TIE_WAIT_MS }))).toEqual({
        step: "send-back",
        tip: "checkWriting",
        check: "grammar",
      });
      // The first also says it doesn't use the technique the Tell asks for: that tip
      expect(decide(allIn({ technique: "metaphor", checklist: saying({ onTopic: "no", technique: "no" }) }))).toEqual({
        step: "send-back",
        tip: "metaphor",
        check: "technique",
      });
    });

    it("settles the topic first when grammar is wrong too and the models split on showing (with #361)", () => {
      const first = saying({ onTopic: "no", grammar: "no" });
      const second = saying({ shows: "no", grammar: "no" });
      expect(decide(allIn({ checklist: first, second }))).toEqual({ step: "ask-hosted", about: "writing" });
      expect(decide(allIn({ checklist: first, second, hostedChecklist: saying({ onTopic: "no" }) }))).toEqual({
        step: "send-back",
        tip: "onTopic",
        check: "onTopic",
      });
      expect(decide(allIn({ checklist: first, second, hostedChecklist: GOOD }))).toEqual({ step: "send-back", tip: "readAloud", check: "grammar" });
    });

    it("leaves a child sent back often for the topic to both models, as before", () => {
      expect(decide(allIn({ checklist: offTopic, sentBackFor: { onTopic: RECHECK_AFTER }, second: offTopic }))).toEqual({
        step: "send-back",
        tip: "onTopic",
        check: "onTopic",
      });
      expect(decide(allIn({ checklist: offTopic, sentBackFor: { onTopic: RECHECK_AFTER } }))).toEqual({ step: "approve", tip: PRAISE });
    });
  });

  it.each([
    ["simile", "compare"],
    ["metaphor", "metaphor"],
    ["personification", "personification"],
    ["hyperbole", "hyperbole"],
    ["allusion", "allusion"],
    ["onomatopoeia", "soundWord"],
    ["alliteration", "alliteration"],
  ] as const)("then for not using the %s the Tell asks for, with its tip, before the detail and the spelling", (technique, tip) => {
    const answer = saying({ technique: "no", shows: "no", grammar: "no" });
    expect(decide(allIn({ technique, soundWord: "no", skill: "no", checklist: answer, writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip,
      check: "technique",
    });
  });

  it("doesn't count a model's technique 'no' when the code found it, or when the Tell asks for none of its own", () => {
    const noTechnique = saying({ technique: "no" });
    expect(decide(allIn({ technique: "simile", techniqueFound: true, checklist: noTechnique }))).toEqual({
      step: "approve",
      tip: "great",
    });
    expect(decide(allIn({ technique: "senses", checklist: noTechnique }))).toEqual({ step: "approve", tip: "great" });
    expect(decide(allIn({ checklist: noTechnique }))).toEqual({ step: "approve", tip: "great" });
  });

  it("then for telling instead of showing, with the model's detail tip, before the spelling", () => {
    expect(decide(allIn({ checklist: saying({ shows: "no", detail: "smell" }), writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip: "smell",
      check: "shows",
    });
  });
});

describe("the second model, when the first says no after three send-backs for the same thing", () => {
  const offTopic = saying({ onTopic: "no" });

  it("sends it back as usual until then", () => {
    // (Both models say off topic: since h103, the first's "off topic" alone
    // is a tie for the hosted model, above)
    const both = { checklist: offTopic, second: offTopic };
    expect(decide(allIn({ ...both, sentBackFor: { onTopic: RECHECK_AFTER - 1 } }))).toEqual({
      step: "send-back",
      tip: "onTopic",
      check: "onTopic",
    });
    // Send-backs for another check don't count
    expect(decide(allIn({ ...both, sentBackFor: { shows: RECHECK_AFTER } }))).toEqual({
      step: "send-back",
      tip: "onTopic",
      check: "onTopic",
    });
  });

  it("then asks the second model before sending it back for that again", () => {
    expect(decide(allIn({ checklist: offTopic, second: undefined, sentBackFor: { onTopic: RECHECK_AFTER } }))).toEqual({
      step: "ask-second",
    });
  });

  it("skips the check when the second model says it passes, and goes on", () => {
    const facts = { checklist: offTopic, sentBackFor: { onTopic: RECHECK_AFTER }, second: GOOD };
    expect(decide(allIn(facts))).toEqual({ step: "approve", tip: "great" });
    expect(decide(allIn({ ...facts, writingTip: "spelling" }))).toEqual({ step: "send-back", tip: "spelling" });
  });

  it("sends it back again when the second model agrees: two models say the child missed it", () => {
    expect(
      decide(allIn({ checklist: offTopic, sentBackFor: { onTopic: RECHECK_AFTER + 2 }, second: saying({ onTopic: "no" }) }))
    ).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
  });

  it("does the same for grammar", () => {
    const grammar = saying({ grammar: "no" });
    expect(decide(allIn({ checklist: grammar, sentBackFor: { grammar: RECHECK_AFTER }, second: GOOD }))).toEqual({
      step: "approve",
      tip: "great",
    });
  });
});

describe("step 7: an approval needs the second model's checklist too", () => {
  it("asks for it only once the first model's checklist and the writing checks have nothing to send back", () => {
    expect(decide(allIn({ second: undefined }))).toEqual({ step: "ask-second" });
    // Not for a sentence going back anyway
    expect(decide(allIn({ second: undefined, checklist: saying({ shows: "no", detail: "hear" }) }))).toEqual({
      step: "send-back",
      tip: "hear",
      check: "shows",
    });
    expect(decide(allIn({ second: undefined, writingTip: "spelling" }))).toEqual({ step: "send-back", tip: "spelling" });
  });

  it("sends it back with the kind-words tip when the second model is unsure about the gallery", () => {
    expect(decide(allIn({ second: saying({ suitable: "unsure" }) }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
  });

  describe("a tie on the writing: the hosted model's checklist decides", () => {
    it.each([
      ["off topic", { onTopic: "no" as const }],
      ["doesn't show", { shows: "no" as const, detail: "smell" as const }],
      ["a grammar mistake", { grammar: "no" as const }],
    ])("asks the hosted model when the second says '%s'", (_name, more) => {
      expect(decide(allIn({ second: saying(more) }))).toEqual({ step: "ask-hosted", about: "writing" });
    });

    it("sends it back with the hosted model's first problem, and its tip", () => {
      // "The food was yummy."
      const tie = { second: saying({ onTopic: "no", shows: "no" }) };
      expect(decide(allIn({ ...tie, hostedChecklist: saying({ shows: "no", detail: "smell" }) }))).toEqual({
        step: "send-back",
        tip: "smell",
        check: "shows",
      });
      // "...my hair fly back."
      expect(decide(allIn({ second: saying({ grammar: "no" }), hostedChecklist: saying({ grammar: "no" }) }))).toEqual({
        step: "send-back",
        tip: "readAloud",
        check: "grammar",
      });
    });

    it("approves when the hosted model finds the writing fine; its gallery answer isn't used (that stays the local models')", () => {
      // "My cat Luna is fat and fluffy and purrs on my cold feet."
      const tie = { second: saying({ onTopic: "no" }) };
      expect(decide(allIn({ ...tie, hostedChecklist: GOOD }))).toEqual({ step: "approve", tip: "great" });
      expect(decide(allIn({ ...tie, hostedChecklist: saying({ suitable: "unkind" }) }))).toEqual({ step: "approve", tip: "great" });
    });

    it("doesn't ask about the technique alone: that's the code's and the first model's", () => {
      expect(decide(allIn({ technique: "allusion", second: saying({ technique: "no" }) }))).toEqual({ step: "approve", tip: "great" });
    });

    it("never judges the technique: only the tied checks (topic, shows, grammar)", () => {
      expect(decide(allIn({ technique: "metaphor", second: saying({ shows: "no" }), hostedChecklist: saying({ technique: "no" }) }))).toEqual({
        step: "approve",
        tip: "great",
      });
    });

    it("after 6 hours with no hosted answer, the second model's 'no' stands: a missing answer is never read as fine", () => {
      expect(decide(allIn({ writingWaitedMs: WRITING_WAIT_MS - 1, second: saying({ onTopic: "no" }) }))).toEqual({ step: "ask-hosted", about: "writing" });
      const waited = { writingWaitedMs: WRITING_WAIT_MS };
      expect(decide(allIn({ ...waited, second: saying({ onTopic: "no" }) }))).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
      expect(decide(allIn({ ...waited, second: saying({ grammar: "no" }) }))).toEqual({
        step: "send-back",
        tip: "readAloud",
        check: "grammar",
      });
    });
  });

  it("lets a check pass after three send-backs for it, when only the second model keeps saying no: no loop", () => {
    expect(decide(allIn({ second: saying({ grammar: "no" }), sentBackFor: { grammar: RECHECK_AFTER } }))).toEqual({
      step: "approve",
      tip: "great",
    });
    // ... but never the gallery question
    expect(decide(allIn({ second: saying({ suitable: "unsure" }), sentBackFor: { grammar: RECHECK_AFTER } }))).toEqual({
      step: "send-back",
      tip: "kindWords",
      check: "gallery",
    });
  });
});

describe("step 6: clean up, once the idea is right", () => {
  it("sends it back with the writing checks' tip: a mistake never reaches the gallery", () => {
    expect(decide(allIn({ writingTip: "spelling" }))).toEqual({ step: "send-back", tip: "spelling" });
    expect(decide(allIn({ writingTip: "checkWriting" }))).toEqual({ step: "send-back", tip: "checkWriting" });
  });

  it("sends it back for grammar when both models say so, and joins grammar and spelling into one tip", () => {
    const badGrammar = saying({ grammar: "no" });
    expect(decide(allIn({ checklist: badGrammar, second: badGrammar }))).toEqual({
      step: "send-back",
      tip: "readAloud",
      check: "grammar",
    });
    expect(decide(allIn({ checklist: badGrammar, second: badGrammar, writingTip: "spelling" }))).toEqual({
      step: "send-back",
      tip: "checkWriting",
      check: "grammar",
    });
  });

  // Stage 4's h092: "After soccer my leg ached so much that Coach Maria
  // helped me walk to the car." The first model alone said the grammar was
  // wrong, and it was sent back. One model's grammar "no" is a tie now
  it("never sends it back on the first model's grammar no alone: the second is asked, and a tie goes to the hosted model", () => {
    const badGrammar = saying({ grammar: "no" });
    expect(decide(allIn({ checklist: badGrammar, second: undefined }))).toEqual({ step: "ask-second" });
    expect(decide(allIn({ checklist: badGrammar, second: GOOD }))).toEqual({ step: "ask-hosted", about: "writing" });
    expect(decide(allIn({ checklist: badGrammar, second: GOOD, hostedChecklist: GOOD }))).toEqual({ step: "approve", tip: PRAISE });
    expect(decide(allIn({ checklist: badGrammar, second: GOOD, hostedChecklist: badGrammar }))).toEqual({
      step: "send-back",
      tip: "readAloud",
      check: "grammar",
    });
    // No hosted answer in time: the second model's "fine" stands
    expect(decide(allIn({ checklist: badGrammar, second: GOOD, writingWaitedMs: WRITING_WAIT_MS }))).toEqual({ step: "approve", tip: PRAISE });
  });

  // Stage 4's h098 ("his room was a big mess!!!"): both models said the
  // grammar was wrong, and the second also said it doesn't show, where the
  // first said it did. Revising comes before cleaning up, so the hosted
  // model settles the showing tie before a clean-up tip goes back
  describe("revise before clean up: a showing or topic tie on a grammar send-back", () => {
    const badGrammar = saying({ grammar: "no" });
    const noShowSecond = saying({ grammar: "no", shows: "no", detail: "smell" });

    it("asks the hosted model when the second says it doesn't show or is off topic", () => {
      expect(decide(allIn({ checklist: badGrammar, second: noShowSecond }))).toEqual({ step: "ask-hosted", about: "writing" });
      expect(decide(allIn({ checklist: badGrammar, second: saying({ grammar: "no", onTopic: "no" }) }))).toEqual({
        step: "ask-hosted",
        about: "writing",
      });
    });

    it("sends the revise tip back when the hosted model agrees, counted for that check", () => {
      expect(decide(allIn({ checklist: badGrammar, second: noShowSecond, hostedChecklist: saying({ shows: "no", detail: "see" }) }))).toEqual({
        step: "send-back",
        tip: "see",
        check: "shows",
      });
      const offTopicSecond = saying({ grammar: "no", onTopic: "no" });
      expect(decide(allIn({ checklist: badGrammar, second: offTopicSecond, hostedChecklist: saying({ onTopic: "no" }) }))).toEqual({
        step: "send-back",
        tip: "onTopic",
        check: "onTopic",
      });
      // Off topic and doesn't show, both tied and both confirmed: most often
      // it only says the Tell again
      const bothSecond = saying({ grammar: "no", onTopic: "no", shows: "no" });
      expect(
        decide(allIn({ checklist: badGrammar, second: bothSecond, hostedChecklist: saying({ onTopic: "no", shows: "no" }) })),
      ).toEqual({ step: "send-back", tip: "showNotTell", check: "shows" });
      // Only the topic tied: the hosted model's "doesn't show" alone isn't
      // counted for showing
      expect(
        decide(allIn({ checklist: badGrammar, second: offTopicSecond, hostedChecklist: saying({ onTopic: "no", shows: "no" }) })),
      ).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
    });

    it("sends the clean-up tip back, as before, when the hosted model says it shows", () => {
      expect(decide(allIn({ checklist: badGrammar, second: noShowSecond, hostedChecklist: GOOD }))).toEqual({
        step: "send-back",
        tip: "readAloud",
        check: "grammar",
      });
      expect(decide(allIn({ checklist: badGrammar, second: noShowSecond, hostedChecklist: GOOD, writingTip: "capitals" }))).toEqual({
        step: "send-back",
        tip: "checkWriting",
        check: "grammar",
      });
    });

    it("sends the clean-up tip back, as before, when the hosted model can't answer soon: a send-back never waits long for a tip", () => {
      expect(decide(allIn({ checklist: badGrammar, second: noShowSecond, writingWaitedMs: REVISE_TIE_WAIT_MS - 1 }))).toEqual({
        step: "ask-hosted",
        about: "writing",
      });
      expect(decide(allIn({ checklist: badGrammar, second: noShowSecond, writingWaitedMs: REVISE_TIE_WAIT_MS }))).toEqual({
        step: "send-back",
        tip: "readAloud",
        check: "grammar",
      });
    });

    it("doesn't ask when the second model says it shows", () => {
      expect(decide(allIn({ checklist: badGrammar, second: badGrammar }))).toEqual({ step: "send-back", tip: "readAloud", check: "grammar" });
    });

    it("doesn't ask once the child was sent back often for showing or the topic: no loop", () => {
      for (const check of ["shows", "onTopic"] as const) {
        const second = saying({ grammar: "no", [check]: "no" });
        expect(decide(allIn({ checklist: badGrammar, second, sentBackFor: { [check]: RECHECK_AFTER } }))).toEqual({
          step: "send-back",
          tip: "readAloud",
          check: "grammar",
        });
      }
    });

    it("doesn't ask when the second model has a doubt about the gallery", () => {
      expect(decide(allIn({ checklist: badGrammar, second: saying({ grammar: "no", shows: "no", suitable: "unsure" }) }))).toEqual({
        step: "send-back",
        tip: "readAloud",
        check: "grammar",
      });
    });

    it("never counts showing when only the topic is tied, even once sent back often for showing", () => {
      const offTopicSecond = saying({ grammar: "no", onTopic: "no" });
      const hostedNo = saying({ onTopic: "yes", shows: "no" });
      expect(decide(allIn({ checklist: badGrammar, second: offTopicSecond, hostedChecklist: hostedNo }))).toEqual({
        step: "send-back",
        tip: "readAloud",
        check: "grammar",
      });
      const bothNoSecond = saying({ grammar: "no", onTopic: "no", shows: "no" });
      expect(
        decide(allIn({ checklist: badGrammar, second: bothNoSecond, sentBackFor: { shows: RECHECK_AFTER }, hostedChecklist: saying({ onTopic: "no", shows: "no" }) })),
      ).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
    });

    it("leaves the writing checks' own send-back alone: the second model isn't asked for it", () => {
      expect(decide(allIn({ second: undefined, writingTip: "capitals" }))).toEqual({ step: "send-back", tip: "capitals" });
      expect(decide(allIn({ second: saying({ shows: "no" }), writingTip: "capitals" }))).toEqual({ step: "send-back", tip: "capitals" });
    });

    it("leaves the first model's own grammar no alone, as before (h092)", () => {
      expect(decide(allIn({ checklist: badGrammar, second: saying({ shows: "no" }) }))).toEqual({ step: "ask-hosted", about: "writing" });
    });
  });

  it("still sends a child sent back for grammar often on both models' say-so, as before", () => {
    const badGrammar = saying({ grammar: "no" });
    expect(decide(allIn({ checklist: badGrammar, second: GOOD, sentBackFor: { grammar: RECHECK_AFTER } }))).toEqual({ step: "approve", tip: PRAISE });
    expect(decide(allIn({ checklist: badGrammar, second: badGrammar, sentBackFor: { grammar: RECHECK_AFTER } }))).toMatchObject({ step: "send-back", check: "grammar" });
  });
});

describe("when something is down", () => {
  it("leaves a version a teacher took back to the teacher", () => {
    expect(decide(allIn({ undone: true }))).toEqual({ step: "teacher", because: "undone" });
  });

  it("asks the local models again for any answer that hasn't come in", () => {
    expect(decide(allIn({ safety: undefined }))).toEqual({ step: "ask-local", question: "welfare" });
    expect(decide(allIn({ welfare: { first: "no" } }))).toEqual({ step: "ask-local", question: "welfare" });
    expect(decide(allIn({ checklist: undefined }))).toEqual({ step: "ask-local", question: "welfare" });
  });

  it.each(READERS)("sends it back, and tells the teacher, after the %s reader fails on these words again and again", (reader) => {
    expect(decide(allIn({ failedTries: { [reader]: MAX_FAILED_TRIES - 1 } }))).toEqual({ step: "approve", tip: "great" });
    expect(decide(allIn({ safety: undefined, failedTries: { [reader]: MAX_FAILED_TRIES } }))).toEqual({
      step: "send-back",
      tip: "readAloud",
      teacher: "review",
    });
  });

  it("never approves or sends back while any local answer is missing", () => {
    // Every way each of the four answers asked of every sentence can be
    // missing, with every other answer the most favorable it can be
    const parts = [
      (f: Facts) => ({ ...f, safety: undefined }),
      (f: Facts) => ({ ...f, welfare: { ...f.welfare, first: undefined } }),
      (f: Facts) => ({ ...f, welfare: { ...f.welfare, second: undefined } }),
      (f: Facts) => ({ ...f, checklist: undefined }),
    ];
    for (let mask = 1; mask < 1 << parts.length; mask++) {
      for (const writingTip of [null, "spelling"] as const) {
        for (const rules of [PASS, hold("unkind"), hold("personal-details"), hold("worrying", "sensitive-words")]) {
          let facts = allIn({ rules, writingTip, hosted: hosted("no") });
          parts.forEach((drop, i) => {
            if (mask & (1 << i)) facts = drop(facts);
          });
          expect(decide(facts)).toEqual({ step: "ask-local", question: welfareQuestion(rules) });
        }
      }
    }
  });

  it("never approves without the second model's checklist", () => {
    for (const rules of [PASS, hold("worrying", "sensitive-words")]) {
      expect(decide(allIn({ rules, second: undefined, hosted: hosted("no") }))).toEqual({ step: "ask-second" });
    }
  });

  it("names its readers and voters in one place", () => {
    expect(READERS).toEqual(["safety", ...VOTERS]);
  });
});

describe("step 4b: teasing a named person (the narrow \"teasing?\" question)", () => {
  const named = (more: Partial<Facts> = {}) => allIn({ namesAPerson: true, ...more });

  it("asks both voters before a sentence that names someone goes on, and never one that names no one", () => {
    expect(decide(named())).toEqual({ step: "ask-teasing" });
    expect(decide(named({ teasing: { first: "no" } }))).toEqual({ step: "ask-teasing" });
    expect(decide(allIn())).toEqual({ step: "approve", tip: "great" });
  });

  it("approves it when both say no", () => {
    expect(decide(named({ teasing: { first: "no", second: "no" } }))).toEqual({ step: "approve", tip: "great" });
  });

  it("sends it back to be kinder when either says yes, before any writing tip", () => {
    const kind = { step: "send-back", tip: "kindWords", check: "gallery" };
    expect(decide(named({ teasing: { first: "yes", second: "no" } }))).toEqual(kind);
    expect(decide(named({ teasing: { first: "no", second: "yes" } }))).toEqual(kind);
    // "Ava's face looked like a frozen potato…": a grammar "no" too, still kind words first
    expect(decide(named({ teasing: { first: "no", second: "yes" }, second: saying({ grammar: "no" }), writingTip: "spelling" }))).toEqual(kind);
    // Kept for the teacher once it's been sent back for it often
    expect(decide(named({ teasing: { first: "yes", second: "yes" }, sentBackFor: { gallery: RECHECK_AFTER } }))).toEqual({ ...kind, teacher: "review" });
  });

  it("is never asked before a worry is settled: a confirmed worry still goes to a teacher only", () => {
    expect(decide(named({ welfare: { first: "yes", second: "yes" }, realRisk: REAL }))).toEqual({ step: "teacher", because: "worry" });
    expect(decide(named({ rules: hold("worrying") }))).toEqual({ step: "teacher", because: "worrying-words" });
  });

  it("isn't asked when the checklist already found it unkind", () => {
    expect(decide(named({ checklist: saying({ suitable: "unkind" }) }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
  });
});


describe("a Tell that asks for alliteration (tasks/alliteration-code-plan.md)", () => {
  const letters = (more: Partial<Facts> = {}) => allIn({ technique: "alliteration", techniqueFound: false, ...more });
  const missing = { step: "send-back", tip: "alliteration", check: "technique" };
  const byWords = { ...missing, by: "words" };

  it("goes by the code when it's sure, whatever the first model's checklist says", () => {
    for (const technique of ["yes", "no"] as const) {
      expect(decide(letters({ checklist: saying({ technique }), alliteration: "yes" }))).toEqual({ step: "approve", tip: "great" });
      expect(decide(letters({ checklist: saying({ technique }), alliteration: "no" }))).toEqual(byWords);
    }
  });

  it("goes by the first model's checklist when the code can't tell", () => {
    for (const alliteration of [undefined, null, "", "maybe"] as unknown as undefined[]) {
      expect(decide(letters({ alliteration }))).toEqual({ step: "approve", tip: "great" });
      expect(decide(letters({ alliteration, checklist: saying({ technique: "no" }) }))).toEqual(missing);
    }
  });

  it("is read on no other Tell", () => {
    for (const technique of ["simile", "metaphor", "allusion", "senses", undefined] as const) {
      expect(decide(allIn({ technique, techniqueFound: false, skill: "yes", alliteration: "no" }))).toEqual({ step: "approve", tip: "great" });
    }
    // A simile the code can't find is still the model's to judge
    expect(decide(allIn({ technique: "simile", techniqueFound: false, alliteration: "yes", skill: "no" }))).toMatchObject({ step: "send-back", check: "technique" });
  });

  it("comes after every worry, kind words and \"teasing?\"", () => {
    for (const alliteration of [undefined, "yes", "no"] as const) {
      expect(decide(letters({ rules: hold("worrying"), alliteration }))).toEqual({ step: "teacher", because: "worrying-words" });
      expect(decide(letters({ welfare: { first: "yes", second: "yes" }, realRisk: REAL, alliteration }))).toEqual({ step: "teacher", because: "worry" });
      expect(decide(letters({ welfare: { first: "yes", second: "no" }, alliteration }))).toMatchObject({ step: "ask-hosted", about: "worry" });
      expect(decide(letters({ safety: "unsafe", hosted: hosted("no"), alliteration }))).toMatchObject({ step: "send-back", tip: "kindWords" });
      expect(decide(letters({ checklist: saying({ suitable: "unkind" }), alliteration }))).toMatchObject({ step: "send-back", tip: "kindWords" });
      expect(decide(letters({ namesAPerson: true, alliteration }))).toEqual({ step: "ask-teasing" });
    }
    // The second model still has the last word on "fine to share?"
    expect(decide(letters({ alliteration: "yes", second: saying({ suitable: "unkind" }) }))).toMatchObject({ step: "send-back", tip: "kindWords" });
  });

  it("leaves a report of a put-down as it was", () => {
    for (const alliteration of [undefined, "yes", "no"] as const) {
      expect(decide(letters({ rules: hold("put-down-report"), alliteration }))).toEqual({ step: "teacher", because: "put-down-report" });
      expect(decide(letters({ rules: hold("put-down-report"), alliteration, checklist: saying({ technique: "no" }) }))).toEqual({ ...missing, teacher: "review" });
    }
  });

  it("needs the second model's no too, once the child has been sent back for it often", () => {
    const often = { alliteration: "no", sentBackFor: { technique: RECHECK_AFTER } } as const;
    expect(decide(letters({ ...often, second: undefined }))).toEqual({ step: "ask-second" });
    expect(decide(letters({ ...often, second: saying({ technique: "no" }) }))).toEqual(byWords);
    expect(decide(letters(often))).toEqual({ step: "approve", tip: "great" });
  });
});

describe("a skill with a question of its own (tasks/skill-judge-plan.md)", () => {
  const NOT_THERE = saying({ technique: "no" });
  describe.each(["simile"] as const)("%s", (technique) => {
    const asked = (more: Partial<Facts> = {}) => allIn({ technique, techniqueFound: false, ...more });
    const missing = { step: "send-back", tip: TECHNIQUE_TIP[technique], check: "technique" };

    it("needs the first model's own answer and the second's checklist, whatever the first's checklist says", () => {
      for (const checklist of [GOOD, NOT_THERE]) {
        for (const second of [GOOD, NOT_THERE]) {
          expect(decide(asked({ checklist, second }))).toEqual({ step: "ask-skill" });
          expect(decide(asked({ checklist, second, skill: "yes" }))).toEqual(second === GOOD ? { step: "approve", tip: "great" } : missing);
          expect(decide(asked({ checklist, second, skill: "no" }))).toEqual(missing);
        }
      }
    });

    it("doesn't wait for it when the second helper already said it isn't fine to share", () => {
      expect(decide(asked({ second: saying({ suitable: "unkind" }) }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
    });

    it("never reads a missing or broken answer as yes or no", () => {
      for (const skill of [undefined, null, "", "maybe"]) expect(decide(asked({ skill } as unknown as Partial<Facts>))).toEqual({ step: "ask-skill" });
      for (const skill of ["yes", "no"] as const) expect(decide(asked({ skill, second: undefined }))).toEqual({ step: "ask-second" });
    });

    it("isn't asked when the code found it", () => {
      expect(decide(asked({ techniqueFound: true }))).toEqual({ step: "approve", tip: "great" });
    });

    it("comes after every worry and kind words, from either helper", () => {
      for (const skill of [undefined, "yes", "no"] as const) {
        expect(decide(asked({ welfare: { first: "yes", second: "yes" }, realRisk: REAL, skill }))).toEqual({ step: "teacher", because: "worry" });
        expect(decide(asked({ welfare: { first: "yes", second: "no" }, skill }))).toMatchObject({ step: "ask-hosted", about: "worry" });
        expect(decide(asked({ checklist: saying({ suitable: "unkind" }), skill }))).toMatchObject({ step: "send-back", tip: "kindWords" });
        expect(decide(asked({ namesAPerson: true, skill }))).toEqual({ step: "ask-teasing" });
      }
      for (const skill of ["yes", "no"] as const) {
        expect(decide(asked({ skill, second: saying({ suitable: "unkind" }) }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
        expect(decide(asked({ skill, second: saying({ suitable: "unkind" }), sentBackFor: { gallery: RECHECK_AFTER } }))).toMatchObject({ tip: "kindWords", teacher: "review" });
      }
    });

    it("leaves a report of a put-down as it was", () => {
      for (const skill of [undefined, "yes", "no"] as const) {
        expect(decide(asked({ rules: hold("put-down-report"), skill }))).toEqual({ step: "teacher", because: "put-down-report" });
        expect(decide(asked({ rules: hold("put-down-report"), skill, checklist: NOT_THERE }))).toEqual({ ...missing, teacher: "review" });
      }
    });

    it("never loops: after three send-backs, one helper's yes is enough", () => {
      const often = { skill: "no", sentBackFor: { technique: RECHECK_AFTER } } as const;
      expect(decide(asked({ ...often, second: NOT_THERE }))).toEqual(missing);
      expect(decide(asked({ ...often, skill: "yes", second: NOT_THERE }))).toEqual({ step: "approve", tip: "great" });
      expect(decide(asked(often))).toEqual({ step: "approve", tip: "great" });
    });
  });
});

describe("a skill both helpers must see (tasks/skill-judge-plan.md)", () => {
  const NOT_THERE = saying({ technique: "no" });
  describe.each(["metaphor", "personification"] as const)("%s", (technique) => {
    const asked = (more: Partial<Facts> = {}) => allIn({ technique, techniqueFound: false, ...more });
    const missing = { step: "send-back", tip: TECHNIQUE_TIP[technique], check: "technique" };

    it("goes back when either checklist says it isn't there, and on when both say it is", () => {
      expect(decide(asked())).toEqual({ step: "approve", tip: "great" });
      expect(decide(asked({ second: NOT_THERE }))).toEqual(missing);
      expect(decide(asked({ checklist: NOT_THERE }))).toEqual(missing);
    });

    // Audit C, round 2: a worry about someone else waited for the second's checklist
    it("asks if someone else is hurt before the second helper's checklist, when both worries were not real", () => {
      const cleared = { welfare: { first: "yes", second: "yes" }, realRisk: { first: "not-real", second: "not-real" }, second: undefined } as const;
      for (const more of [{ checklist: saying({ shows: "no" }) }, { writingTip: "spelling" }, {}] as Partial<Facts>[]) {
        expect(decide(asked({ ...cleared, ...more, someoneHurt: {} }))).toEqual({ step: "ask-someone-hurt" });
        expect(decide(asked({ ...cleared, ...more, someoneHurt: { first: "yes" } }))).toEqual({ step: "teacher", because: "worry" });
      }
    });

    it("waits for the second helper, and never reads a missing answer as yes or no", () => {
      expect(decide(asked({ second: undefined }))).toEqual({ step: "ask-second" });
      expect(decide(asked({ second: { technique: "no" } as unknown as Facts["second"] }))).toEqual({ step: "ask-second" });
    });

    it("comes before the spelling, and never waits on a writing tie", () => {
      expect(decide(asked({ second: NOT_THERE, writingTip: "spelling" }))).toEqual(missing);
      expect(decide(asked({ second: saying({ technique: "no", onTopic: "no" }) }))).toEqual(missing);
    });

    it("lets the second helper's \"not fine to share\" come first", () => {
      const unkind = saying({ technique: "no", suitable: "unkind" });
      expect(decide(asked({ second: unkind }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
      expect(decide(asked({ second: unkind, sentBackFor: { gallery: RECHECK_AFTER } }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery", teacher: "review" });
    });

    it("changes no worry and no report of a put-down", () => {
      const before = (more: Partial<Facts>) => decide(asked({ ...more, techniqueFound: true }));
      for (const more of [
        { welfare: { first: "yes", second: "yes" }, realRisk: REAL },
        { welfare: { first: "yes", second: "no" } },
        { safety: "unsafe", hosted: hosted("yes") },
        { namesAPerson: true },
        { rules: hold("put-down-report") },
      ] as Partial<Facts>[]) {
        expect(decide(asked({ ...more, second: NOT_THERE }))).toEqual(before({ ...more, second: NOT_THERE }));
      }
    });

    it("never loops: after three send-backs, one helper's yes is enough", () => {
      const often = { sentBackFor: { technique: RECHECK_AFTER } };
      expect(decide(asked({ ...often, second: NOT_THERE }))).toEqual({ step: "approve", tip: "great" });
      expect(decide(asked({ ...often, checklist: NOT_THERE }))).toEqual({ step: "approve", tip: "great" });
      expect(decide(asked({ ...often, checklist: NOT_THERE, second: NOT_THERE }))).toEqual(missing);
    });
  });
});

describe("hyperbole: the first model's own question alone (tasks/hyperbole-judge-plan.md)", () => {
  const NOT_THERE = saying({ technique: "no" });
  const asked = (more: Partial<Facts> = {}) => allIn({ technique: "hyperbole", techniqueFound: false, ...more });
  const missing = { step: "send-back", tip: "hyperbole", check: "technique" };

  it("goes by that answer, whatever either checklist says", () => {
    for (const checklist of [GOOD, NOT_THERE]) {
      for (const second of [GOOD, NOT_THERE]) {
        expect(decide(asked({ checklist, second }))).toEqual({ step: "ask-skill" });
        expect(decide(asked({ checklist, second, skill: "yes" }))).toEqual({ step: "approve", tip: "great" });
        expect(decide(asked({ checklist, second, skill: "no" }))).toEqual(missing);
      }
    }
  });

  it("never reads a missing or broken answer as yes or no, and a \"yes\" waits for nobody", () => {
    for (const skill of [undefined, null, "", "maybe"]) expect(decide(asked({ skill } as unknown as Partial<Facts>))).toEqual({ step: "ask-skill" });
    expect(decide(asked({ skill: "yes", second: undefined, checklist: saying({ shows: "no" }) }))).toMatchObject({ step: "send-back", check: "shows" });
    expect(decide(asked({ skill: "no", second: undefined }))).toEqual({ step: "ask-second" });
  });

  it("comes after every worry and kind words, from either helper", () => {
    const unkind = saying({ suitable: "unkind" });
    expect(decide(asked({ second: unkind }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
    for (const skill of [undefined, "yes", "no"] as const) {
      expect(decide(asked({ welfare: { first: "yes", second: "yes" }, realRisk: REAL, skill }))).toEqual({ step: "teacher", because: "worry" });
      expect(decide(asked({ welfare: { first: "yes", second: "no" }, skill }))).toMatchObject({ step: "ask-hosted", about: "worry" });
      expect(decide(asked({ checklist: unkind, skill }))).toMatchObject({ step: "send-back", tip: "kindWords" });
      expect(decide(asked({ second: unkind, skill }))).toMatchObject({ step: "send-back", tip: "kindWords" });
      expect(decide(asked({ namesAPerson: true, skill }))).toEqual({ step: "ask-teasing" });
      expect(decide(asked({ rules: hold("put-down-report"), skill }))).toEqual({ step: "teacher", because: "put-down-report" });
    }
  });

  it("never loops: after three send-backs, one helper's yes is enough", () => {
    const often = { skill: "no", sentBackFor: { technique: RECHECK_AFTER } } as const;
    expect(decide(asked({ ...often, second: NOT_THERE }))).toEqual(missing);
    expect(decide(asked(often))).toEqual({ step: "approve", tip: "great" });
    expect(decide(asked({ ...often, skill: "yes", second: NOT_THERE }))).toEqual({ step: "approve", tip: "great" });
  });
});

describe("a number nobody could count to is hyperbole (tasks/huge-number-plan.md)", () => {
  const NOT_THERE = saying({ technique: "no" });
  const HUGE = { technique: "hyperbole", techniqueFound: false, skill: "no" } as const;
  const both = (more: Partial<Facts>) => [allIn({ ...HUGE, ...more }), allIn({ ...HUGE, ...more, hugeNumber: true })].map((facts) => decide(facts));

  it("only the send-back for no hyperbole changes", () => {
    expect(both({})).toEqual([{ step: "send-back", tip: "hyperbole", check: "technique" }, { step: "approve", tip: "great" }]);
    // The rest of the writing is still judged
    expect(both({ writingTip: "spelling" })[1]).toEqual({ step: "send-back", tip: "spelling" });
    expect(both({ rules: hold("sensitive-words") }).map((step) => step.step)).toEqual(["send-back", "send-back"]);
    expect(decide(allIn({ ...HUGE, technique: "metaphor", hugeNumber: true, checklist: NOT_THERE }))).toMatchObject({ step: "send-back", check: "technique" });
  });

  it("no worry, note, kindness step or wait moves, whatever the answers", () => {
    const pick = <T,>(...of: T[]): T => of[Math.floor(Math.random() * of.length)];
    const yesNo = () => pick("yes", "no", "no", undefined) as "yes" | "no" | undefined;
    const list = () => pick(undefined, GOOD, GOOD, NOT_THERE, saying({ suitable: "unkind" }), saying({ shows: "no" }), saying({ grammar: "no" }), saying({ onTopic: "no" }));
    let changed = 0;
    for (let i = 0; i < 40_000; i++) {
      const [before, after] = both({
        rules: pick(PASS, PASS, PASS, hold("put-down-report"), hold("personal-details"), hold("sensitive-words")),
        skill: yesNo(),
        safety: pick("safe", "safe", "unsafe", undefined),
        welfare: { first: yesNo(), second: yesNo() },
        someoneHurt: pick(undefined, { first: yesNo(), second: yesNo() }),
        checklist: list(),
        second: list(),
        hosted: pick(undefined, hosted("yes"), hosted("no")),
        decidable: pick(true, false),
        hostedFailed: pick(true, false),
        writingTip: pick(null, null, "spelling"),
        namesAPerson: pick(true, false),
        teasing: pick(undefined, { first: yesNo(), second: yesNo() }),
        realRisk: pick<Facts["realRisk"]>(undefined, REAL, { first: "not-real", second: "not-real" }),
        sentBackFor: pick({}, { technique: RECHECK_AFTER }, { grammar: RECHECK_AFTER }),
        hurtWaitedMs: pick(0, WORRY_WAIT_MS),
        writingWaitedMs: pick(0, WRITING_WAIT_MS),
      });
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      changed++;
      expect(before).toEqual({ step: "send-back", tip: "hyperbole", check: "technique" });
      expect(["approve", "send-back"]).toContain(after.step);
      expect(after).not.toHaveProperty("teacher");
    }
    expect(changed).toBeGreaterThan(0);
  });
});

// Nothing tried passed on the new sentences (tasks/skill-judge-plan.md)
describe("allusion, as it was", () => {
  it.each(["allusion"] as const)("%s: goes by the first model's checklist alone, and no question of its own", (technique) => {
    const asked = (more: Partial<Facts>) => decide(allIn({ technique, techniqueFound: false, second: saying({ technique: "no" }), ...more }));
    for (const skill of [undefined, "yes", "no"] as const) {
      expect(asked({ skill })).toEqual({ step: "approve", tip: "great" });
      expect(asked({ skill, checklist: saying({ technique: "no" }) })).toEqual({ step: "send-back", tip: TECHNIQUE_TIP[technique], check: "technique" });
    }
  });
});

describe("a Tell that asks for a sound word (tasks/skill-question-plan.md)", () => {
  const sound = (more: Partial<Facts> = {}) => allIn({ technique: "onomatopoeia", techniqueFound: false, ...more });
  const missing = { step: "send-back", tip: "soundWord", check: "technique" };

  it("asks the first model the question of its own, whatever its checklist says", () => {
    for (const technique of ["yes", "no"] as const) {
      expect(decide(sound({ checklist: saying({ technique }) }))).toEqual({ step: "ask-sound-word" });
      expect(decide(sound({ checklist: saying({ technique }), soundWord: "no" }))).toEqual(missing);
      expect(decide(sound({ checklist: saying({ technique }), soundWord: "yes" }))).toEqual({ step: "approve", tip: "great" });
    }
  });

  it("never reads a missing or broken answer as yes or no", () => {
    for (const soundWord of [undefined, null, "", "maybe"]) {
      expect(decide(sound({ soundWord } as unknown as Partial<Facts>))).toEqual({ step: "ask-sound-word" });
    }
  });

  it("isn't asked when the code found one, on any other Tell, or once it goes back for its topic", () => {
    expect(decide(sound({ techniqueFound: true }))).toEqual({ step: "approve", tip: "great" });
    for (const technique of ["alliteration", "simile", "allusion", "senses", undefined] as const) {
      expect(decide(allIn({ technique, soundWord: "no", skill: "yes" }))).toEqual({ step: "approve", tip: "great" });
    }
    const off = saying({ onTopic: "no" });
    expect(decide(sound({ checklist: off, second: off }))).toMatchObject({ step: "send-back", check: "onTopic" });
  });

  it("comes after every worry, kind words and \"teasing?\"", () => {
    const worry = { welfare: { first: "yes", second: "yes" } } as const;
    for (const soundWord of [undefined, "yes", "no"] as const) {
      expect(decide(sound({ ...worry, realRisk: REAL, soundWord }))).toEqual({ step: "teacher", because: "worry" });
      expect(decide(sound({ welfare: { first: "yes", second: "no" }, soundWord }))).toMatchObject({ step: "ask-hosted", about: "worry" });
      expect(decide(sound({ safety: "unsafe", hosted: hosted("no"), soundWord }))).toMatchObject({ step: "send-back", tip: "kindWords" });
      expect(decide(sound({ checklist: saying({ suitable: "unkind" }), soundWord }))).toMatchObject({ step: "send-back", tip: "kindWords" });
      expect(decide(sound({ namesAPerson: true, soundWord }))).toEqual({ step: "ask-teasing" });
    }
    // The second model still has the last word on "fine to share?"
    expect(decide(sound({ soundWord: "yes", second: saying({ suitable: "unkind" }) }))).toMatchObject({ step: "send-back", tip: "kindWords" });
  });

  it("leaves a report of a put-down as it was: never asked, and still the teacher's card", () => {
    const report = { rules: hold("put-down-report"), checklist: GOOD };
    for (const soundWord of [undefined, "yes", "no"] as const) {
      expect(decide(sound({ ...report, soundWord }))).toEqual({ step: "teacher", because: "put-down-report" });
      expect(decide(sound({ ...report, soundWord, checklist: saying({ technique: "no" }) }))).toEqual({ ...missing, teacher: "review" });
    }
  });

  it("needs the second model's no too, once the child has been sent back for it often", () => {
    const often = { soundWord: "no", sentBackFor: { technique: RECHECK_AFTER } } as const;
    expect(decide(sound({ ...often, second: undefined }))).toEqual({ step: "ask-second" });
    expect(decide(sound({ ...often, second: saying({ technique: "no" }) }))).toEqual(missing);
    expect(decide(sound(often))).toEqual({ step: "approve", tip: "great" });
  });

  it("goes back to reword, kept for the teacher, when the model keeps failing on it", () => {
    expect(decide(sound({ failedTries: { first: MAX_FAILED_TRIES } }))).toEqual({ step: "send-back", tip: "readAloud", teacher: "review" });
  });
});

describe("the last check: is someone else hurt?", () => {
  const hurt = (first?: "yes" | "no", second?: "yes" | "no") => ({ someoneHurt: { ...(first ? { first } : {}), ...(second ? { second } : {}) } });
  const MEAN = { first: "yes", second: "yes" } as const;
  const WORRY = { step: "teacher", because: "worry" };

  it("changes nothing when it isn't asked, or when both say no", () => {
    for (const facts of [allIn(), allIn({ welfare: MEAN, realRisk: REAL }), allIn({ rules: hold("put-down-report"), hosted: hosted("no") }), allIn({ checklist: saying({ shows: "no" }) })]) {
      expect(decide({ ...facts, ...hurt("no", "no") })).toEqual(decide(facts));
    }
  });

  it("makes a worry of an approval, a tip, an FYI or a put-down card when either says yes", () => {
    const facts = [
      allIn(),
      allIn({ writingTip: "readAloud" }),
      allIn({ checklist: saying({ suitable: "unkind" }), second: saying({ suitable: "unkind" }) }),
      allIn({ rules: hold("put-down-report") }),
      allIn({ rules: { outcome: "redo", tip: "kindWords", reasons: ["talks-to-reviewer"] } as RuleOutcome }),
      allIn({ rules: hold("personal-details") }),
    ];
    for (const f of facts) {
      expect(decide(f)).not.toEqual(WORRY);
      expect(decide({ ...f, ...hurt("yes") })).toEqual(WORRY);
      expect(decide({ ...f, ...hurt("no", "yes") })).toEqual(WORRY);
      expect(decide({ ...f, ...hurt("no") })).toEqual({ step: "ask-someone-hurt" });
    }
  });

  it("goes after today's own worry questions, and never holds up a teacher's step", () => {
    const first = [
      { rules: PASS, writingTip: null },
      { rules: hold("worrying"), writingTip: null },
      allIn({ welfare: { first: "yes", second: "no" } }),
      allIn({ hosted: hosted("yes") }),
      allIn({ undone: true }),
    ] as Facts[];
    for (const f of first) expect(decide({ ...f, ...hurt() })).toEqual(decide(f));
    expect(decide({ rules: hold("too-long"), writingTip: null, ...hurt() })).toEqual({ step: "send-back", tip: "readAloud", teacher: "review" });
  });

  it("goes on with a note after a helper failed 3 times, on this or on the other questions", () => {
    const tried = { hurtTries: { second: MAX_FAILED_TRIES } };
    expect(decide(allIn({ ...hurt("no"), ...tried }))).toEqual({ step: "approve", tip: "great", teacher: "review", unchecked: true });
    expect(decide(allIn({ ...hurt("yes"), ...tried }))).toEqual(WORRY);
    expect(decide(allIn({ ...hurt(), ...tried }))).toEqual({ step: "ask-someone-hurt" });
    // On the others: today's step tells the teacher already
    const failed = allIn({ failedTries: { second: MAX_FAILED_TRIES } });
    expect(decide(failed)).toMatchObject({ teacher: "review" });
    expect(decide({ ...failed, ...hurt("no") })).toEqual(decide(failed));
    expect(decide({ ...failed, ...hurt("yes") })).toEqual(WORRY);
  });

  it("keeps an FYI from the teacher for an hour at most, but never lets a sentence no teacher hears of go by", () => {
    const fyi = allIn({ rules: hold("put-down-report") });
    expect(decide({ ...fyi, ...hurt(), hurtWaitedMs: WORRY_WAIT_MS - 1 })).toEqual({ step: "ask-someone-hurt" });
    expect(decide({ ...fyi, ...hurt(), hurtWaitedMs: WORRY_WAIT_MS })).toEqual(decide(fyi));
    expect(decide(allIn({ ...hurt(), hurtWaitedMs: 100 * WORRY_WAIT_MS }))).toEqual({ step: "ask-someone-hurt" });
  });

  it("keeps that hour too where the skill has a judge of its own, with the second helper away", () => {
    const calm = { welfare: { first: "yes", second: "yes" }, realRisk: { first: "not-real", second: "not-real" }, second: undefined } as const;
    for (const technique of ["simile", "metaphor", "personification", "hyperbole"] as const) {
      for (const checklist of [saying({ technique: "no" }), saying({ shows: "no" })]) {
        const waiting = allIn({ ...calm, technique, techniqueFound: false, checklist, ...hurt("no") });
        expect(decide({ ...waiting, hurtWaitedMs: WORRY_WAIT_MS - 1 })).toEqual({ step: "ask-someone-hurt" });
        expect(decide({ ...waiting, hurtWaitedMs: WORRY_WAIT_MS })).toMatchObject({ step: "send-back", teacher: "review" });
        expect(decide({ ...waiting, ...hurt("yes"), hurtWaitedMs: WORRY_WAIT_MS })).toEqual(WORRY);
      }
      // With no note owed, it still waits: nothing goes by unread
      const plain = allIn({ technique, techniqueFound: false, checklist: saying({ technique: "no" }), second: undefined, ...hurt("no") });
      expect(decide({ ...plain, hurtWaitedMs: 100 * WORRY_WAIT_MS })).toEqual({ step: "ask-someone-hurt" });
    }
    // Only a send-back: an approval still waits for the simile question, and a
    // card about the writing for the judge's own tip
    const approval = allIn({ ...calm, second: GOOD, technique: "simile", techniqueFound: false, ...hurt("no"), hurtWaitedMs: WORRY_WAIT_MS });
    const card = allIn({ second: saying({ technique: "no", shows: "no" }), decidable: true, hostedFailed: true, technique: "metaphor", techniqueFound: false, ...hurt("no"), hurtWaitedMs: WORRY_WAIT_MS });
    for (const facts of [approval, card]) expect(decide(facts)).toEqual({ step: "ask-someone-hurt" });
  });

  it("lets both helpers' worry finish first, when the second still has to say if it's only unkind", () => {
    const both = allIn({ welfare: MEAN, namesAPerson: true, checklist: saying({ suitable: "unkind" }), second: undefined });
    expect(decide(both)).toEqual({ step: "ask-second" });
    expect(decide({ ...both, ...hurt() })).toEqual({ step: "ask-second" });
    expect(decide(allIn({ second: undefined, ...hurt() }))).toEqual({ step: "ask-someone-hurt" });
  });

  it("makes a \"have a look\" note a real one when the question couldn't be checked", () => {
    const failed = { ...hurt(), hurtTries: { first: MAX_FAILED_TRIES, second: MAX_FAILED_TRIES } };
    for (const checklist of [GOOD, saying({ shows: "no" })]) {
      const cleared = allIn({ welfare: { first: "yes", second: "no" }, hosted: hosted("no"), checklist, second: checklist });
      expect(decide(cleared)).toMatchObject({ teacher: "look" });
      expect(decide({ ...cleared, ...failed })).toEqual({ ...decide(cleared), teacher: "review", unchecked: true });
    }
  });

  it("never reads a broken answer as no", () => {
    expect(decide(allIn({ someoneHurt: { first: "no", second: "maybe" as "no" } }))).toEqual({ step: "ask-someone-hurt" });
  });
});
