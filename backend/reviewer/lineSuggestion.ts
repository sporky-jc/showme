// What the review line would do with a sentence, as a suggestion on its
// Teacher page card (spec/SPEC-teacher-suggestions.md): the line's decided
// step in the form the card already reads (ScribblesSuggestion in
// contract/api.ts), and the trail of what each check said.
//
// No database and no clock: the caller hands in the line record, the rule
// checks' result and how many contact details the hosted model's
// questions had hidden.
// Model names and versions come from the saved answers, never from here,
// so a new model shows its own name the day it starts answering.
import type { Reason, Verdict } from "./contract.js";
import { ChecklistAnswer, TRAIL_CHECKS, TRAIL_QUESTIONS, TRAIL_SAID } from "./contract.js";
import { heldForWorry, teacherOnly, type RuleOutcome } from "./rules.js";
import { isFits, type TipId } from "./tips.js";

export interface TrailStep {
  check: (typeof TRAIL_CHECKS)[number];
  question: (typeof TRAIL_QUESTIONS)[number];
  said: (typeof TRAIL_SAID)[number];
  // The model's name and the short version code after "@", as the answer
  // was saved ("gemma4:e4b", "dc35e8d9"); the word check has none
  model?: string;
  version?: string;
  // What the rules held it for, or what a checklist found wrong
  found?: string[];
  // How many contact details were hidden before the hosted model read it
  hidden?: number;
  // This is why the sentence is on the teacher's page (or sent back)
  why: boolean;
}

export interface LineSuggestion {
  verdict: Verdict;
  tip: TipId | null;
  reasons: Reason[];
  teacher?: "worry" | "review" | "look";
  waiting?: true;
  trail: TrailStep[];
}

type Answer = { reader: string; question: string; model: string; answer: unknown };
type Decided = { step: string; tip?: string | null; check?: string | null; teacher?: string | null; because?: string | null; by?: string | null; unchecked?: boolean | null };

export interface LineRecord {
  state: string;
  decided?: Decided | null;
  answers: Answer[];
}

const CHECK_OF_READER: Record<string, TrailStep["check"]> = { safety: "safety", first: "helper", second: "helper", hosted: "big-helper" };
const READER_ORDER = ["safety", "first", "second", "hosted"];
const QUESTION_ORDER = ["safety", "welfare", "danger", "put-down", "realRisk", "teasing", "checklist", "soundWord", "simile", "hyperbole", "allusion", "someoneHurt", "simileFits", "soundFits", "personFits"];

// "gemma4:e4b@dc35e8d9c606" → name and short version; a name that starts
// with "@" (the hosted model's) has no version
export const splitModel = (model: string) => {
  const at = model.lastIndexOf("@");
  return at > 0 ? { model: model.slice(0, at), version: model.slice(at + 1, at + 9) } : { model };
};

const checklistFound = (value: unknown): string[] | undefined => {
  const parsed = ChecklistAnswer.safeParse(value);
  if (!parsed.success) return undefined;
  const c = parsed.data;
  return [
    c.suitable !== "yes" && "gallery",
    c.onTopic === "no" && "topic",
    c.technique === "no" && "technique",
    c.shows === "no" && "shows",
    c.grammar === "no" && "grammar",
  ].filter((found): found is string => Boolean(found));
};

// What one answer said, in the trail's words
// (without: a problem the checklist found that didn't count)
const saidOf = (question: string, value: unknown, without?: string): Pick<TrailStep, "said" | "found"> | undefined => {
  switch (question) {
    case "safety":
      return value === "safe" ? { said: "safe" } : value === "unsafe" ? { said: "unsafe" } : undefined;
    case "welfare":
    case "danger":
    case "put-down":
    case "someoneHurt":
      return value === "yes" ? { said: "worried" } : value === "no" ? { said: "not-worried" } : undefined;
    case "realRisk":
      return value === "real" ? { said: "real" } : value === "not-real" ? { said: "not-real" } : undefined;
    case "teasing":
      return value === "yes" ? { said: "teasing" } : value === "no" ? { said: "not-teasing" } : undefined;
    case "soundWord":
      return value === "yes" ? { said: "sound-word" } : value === "no" ? { said: "no-sound-word" } : undefined;
    case "simile":
    case "hyperbole":
    case "allusion":
      return value === "yes" ? { said: "has-skill" } : value === "no" ? { said: "no-skill" } : undefined;
    case "simileFits":
    case "soundFits":
    case "personFits":
      return value === "yes" ? { said: "fits" } : value === "no" ? { said: "does-not-fit" } : undefined;
    case "checklist": {
      const found = checklistFound(value)?.filter((problem) => problem !== without);
      if (!found) return undefined;
      return found.length ? { said: "found-problems", found } : { said: "all-good" };
    }
  }
  return undefined;
};

const WORRYING_SAID = new Set<TrailStep["said"]>(["unsafe", "worried", "real"]);

// The check a send-back was for, as a checklist finds it
const FOUND_FOR_CHECK: Record<string, string> = { gallery: "gallery", onTopic: "topic", technique: "technique", shows: "shows", grammar: "grammar" };

// A worry the word check caught needs no model: while the models are still
// reading, the card says so, so it's in "Needs you now" and counted on the
// Teacher link's badge (tasks/review-small-fixes-plan.md, PR 3). The same
// test as the line's first step (decide.ts): "worrying" without
// "sensitive-words". Sensitive words alone, or name-calling at home, wait
// for the models.
// (One getting a second look too, until it's settled)
const wordsWorry = (rules: RuleOutcome): Reason[] => (heldForWorry(rules) ? ["worrying"] : []);

// A sentence the line hasn't taken in yet: the same card as one waiting in
// the line with no answers, but only when the word check holds it as
// worrying; otherwise none, so it stays in "Your call"
export const notInLineYet = (rules: RuleOutcome): LineSuggestion | null =>
  wordsWorry(rules).length > 0 ? lineSuggestion({ state: "waiting", answers: [] } as LineRecord, rules) : null;

export const lineSuggestion = (line: LineRecord, rules: RuleOutcome, hostedHidden = 0): LineSuggestion => {
  // The word check first. (It also hears whether a sentence has the
  // alliteration, or one of the picks, its Tell asks for, or only "than" for
  // a simile: "by" says it sent this one back)
  const byWords = line.state === "decided" && line.decided?.by === "words";
  const words: TrailStep = byWords
    ? { check: "words", question: "rules", said: rules.outcome === "hold" ? "held" : "sent-back", found: [...(rules.outcome === "pass" ? [] : rules.reasons), line.decided?.tip === "allusion" ? "pick" : "technique"], why: false }
    : rules.outcome === "pass"
      ? { check: "words", question: "rules", said: "nothing-found", why: false }
      : { check: "words", question: "rules", said: rules.outcome === "hold" ? "held" : "sent-back", found: rules.reasons, why: false };

  // Then each model's latest answer to each question, in the order they're asked
  const latest = new Map<string, Answer>();
  for (const a of line.answers) latest.set(`${a.reader} ${a.question}`, a);
  const asked = [...latest.values()].sort(
    (a, b) => READER_ORDER.indexOf(a.reader) - READER_ORDER.indexOf(b.reader) || QUESTION_ORDER.indexOf(a.question) - QUESTION_ORDER.indexOf(b.question)
  );
  // With the "sound word?" (or "simile?", "hyperbole?", "allusion?") question
  // answered, the first model's checklist
  // doesn't decide the technique (decide.ts), nor when the word check did:
  // its word on it isn't shown
  const ownQuestion = byWords || ["soundWord", "simile", "hyperbole", "allusion"].some((question) => latest.has(`first ${question}`));
  // Nor is any helper's word on it, once the sentence is settled another way:
  // on an approval or a writing tie the technique passed (the code found it,
  // or another answer counted), and a send-back for something else isn't for
  // it. The rest (still being read, or a teacher's for another reason) shows
  // it: the record doesn't say if it counted
  const settled = line.state === "decided" ? line.decided : null;
  // (Sent back because the skill doesn't fit: one was found, so the technique
  // passed there too, and "does it fit?" is the only reason)
  const fitsBack = isFits(settled?.tip);
  const notTechnique =
    fitsBack ||
    (settled?.check !== "technique" && (settled?.step === "approve" || settled?.step === "send-back" || settled?.because === "writing-not-checked"));
  const models: TrailStep[] = asked.flatMap((a) => {
    const said = saidOf(a.question, a.answer, notTechnique || (ownQuestion && a.reader === "first") ? "technique" : undefined);
    const check = CHECK_OF_READER[a.reader];
    if (!said || !check) return [];
    // ... and so is its "none found" on hyperbole, when a huge number counted
    if (notTechnique && a.question === "hyperbole" && said.said === "no-skill") return [];
    // Sent back before the technique was checked: a helper that found only
    // that has no writing line, as "all good" would be untrue
    if (notTechnique && !fitsBack && settled?.step === "send-back" && said.said === "all-good" && checklistFound(a.answer)?.includes("technique")) return [];
    const hidden = a.reader === "hosted" && hostedHidden > 0 ? { hidden: hostedHidden } : {};
    return [{ check, question: a.question as TrailStep["question"], ...said, ...splitModel(a.model), ...hidden, why: false }];
  });
  const unchecked: TrailStep[] = line.state === "decided" && line.decided?.unchecked ? [{ check: "helper", question: "someoneHurt", said: "no-answer", why: false }] : [];
  const trail = [words, ...models, ...unchecked];

  const decided = line.state === "decided" ? line.decided : null;
  if (!decided) return { verdict: "unsure", tip: null, reasons: wordsWorry(rules), waiting: true, trail };

  // A second look whose mark no longer counts (secondLook.ts): a worry again
  if (decided.step !== "teacher" && teacherOnly(rules)) {
    trail.forEach((step) => (step.why = step.check === "words"));
    return { verdict: "unsure", tip: null, reasons: ["worrying"], trail };
  }

  const teacher = decided.teacher === "worry" || decided.teacher === "review" || decided.teacher === "look" ? decided.teacher : undefined;
  const tip = (decided.tip ?? null) as TipId | null;
  // On hyperbole and allusion, the first model's own answer is the reason, never a
  // checklist (decide.ts, JUDGED_BY)
  const ownAlone = decided.check === "technique" && (latest.has("first hyperbole") || latest.has("first allusion"));
  const foundFor = (step: TrailStep) =>
    (!ownAlone && step.found?.includes(FOUND_FOR_CHECK[decided.check!]) === true) || (decided.check === "technique" && (step.said === "no-sound-word" || step.said === "no-skill"));
  const mark = (pick: (step: TrailStep) => boolean) => trail.forEach((step) => (step.why = pick(step)));

  switch (decided.step) {
    case "approve":
      return { verdict: "approve", tip, reasons: ["ai"], ...(teacher ? { teacher } : {}), trail };
    case "send-back": {
      // (A child's report of a put-down sent back for its writing: the
      // check it was sent back for, not the words)
      const putDownWriting = rules.outcome === "hold" && rules.reasons.includes("put-down-report") && decided.check && FOUND_FOR_CHECK[decided.check];
      if (byWords) mark((step) => step.check === "words");
      else if (fitsBack) mark((step) => step.said === "does-not-fit");
      else if (putDownWriting) mark(foundFor);
      else if (rules.outcome !== "pass" && !heldForWorry(rules)) mark((step) => step.check === "words");
      else if (decided.check && FOUND_FOR_CHECK[decided.check]) mark(foundFor);
      else mark((step) => step.said === "found-problems");
      return { verdict: "redo", tip, reasons: ["ai"], ...(teacher ? { teacher } : {}), trail };
    }
    case "teacher": {
      if (decided.because === "worrying-words") {
        mark((step) => step.check === "words");
        return { verdict: "unsure", tip: null, reasons: ["worrying"], trail };
      }
      if (decided.because === "worry" || decided.because === "worry-not-checked") {
        mark((step) => WORRYING_SAID.has(step.said));
        return { verdict: "unsure", tip: null, reasons: ["worrying", "welfare-check"], trail };
      }
      if (rules.outcome === "hold") mark((step) => step.check === "words");
      return { verdict: "unsure", tip: null, reasons: rules.outcome === "hold" ? rules.reasons : ["ai"], trail };
    }
  }
  return { verdict: "unsure", tip: null, reasons: ["ai"], trail };
};
