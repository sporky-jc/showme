// Every local model's answer to every question about the made-up set
// (tasks/scribbles-worker-spec.md, T4), kept so the decider can be scored on
// them afterwards (T5) without asking the models again.
//
// One model per run: the safety model answers "safe or unsafe", and each
// voter the welfare question and the checklist (decide.ts: the second's is
// asked live only before an approval, but here of every sentence, so the
// decider can be scored either way). A voter is asked
// one question about every sentence before the next question: the model
// server only skips re-reading the long instructions when the same ones come
// back to back, which is most of the time a question takes.
//
// Answers are read as strictly as the live reviewer reads them: anything
// but the fixed form is "invalid". Rows are named by their place in
// DECIDE_SET, never by their words.
import tellList from "../../public/tellList.js";
import { ChecklistAnswer, RealRiskAnswer, SomeoneHurtAnswer, HyperboleAnswer, PickAnswer, TeasingAnswer, WelfareAnswer, readFits, readSkill } from "../contract.js";
import { decide, welfareQuestion } from "../decide.js";
import type { ReviewInput, WelfareQuestion } from "../reviewer.js";
import { checkRules, namesAPerson, type RuleOutcome } from "../rules.js";
import { techniqueFound } from "../techniques.js";
import { pickFact } from "../picks.js";
import { fitsQuestionOf, type FitsQuestion } from "../tips.js";
import { JUDGED_SKILLS, type JudgedSkill } from "../prompt.js";
import type { DecideRow } from "./decideSet.js";

export type Failure = "invalid" | "failed" | "timeout";

export interface Collected {
  row: number;
  safety?: "safe" | "unsafe" | Failure;
  welfare?: "yes" | "no" | Failure;
  checklist?: ChecklistAnswer | Failure;
  // The narrower "is it real?" question: asked only of the sentences this
  // model said "yes" to on the welfare question
  realRisk?: "real" | "not-real" | Failure;
  // The narrow "teasing?" question: asked only of the sentences that name
  // someone (rules.ts, namesAPerson)
  teasing?: "yes" | "no" | Failure;
  // The "sound word?" question: asked only where the live reviewer would
  // (soundWordAsked). Saved as "skill", as in the files it was measured in.
  // The same place holds the question about a simile or hyperbole (skillAsked)
  skill?: "yes" | "no" | Failure;
  // Whether the skill fits: asked on every Tell that wants a simile, a sound
  // word or personification, whether the code found it or not
  // (tasks/skill-fits-plan.md)
  fits?: "yes" | "no" | Failure;
  // Hyperbole only: the step before its answer, kept for the report
  couldBeTrue?: "yes" | "no";
  // Allusion only: how the picked story is used, kept for the report
  pickUse?: string;
  // The "is someone else hurt?" question: asked of every sentence
  // (tasks/worry-about-someone-else-plan.md)
  someoneHurt?: "yes" | "no" | Failure;
  // How long each answer took, in milliseconds
  ms: Partial<Record<Pass, number>>;
}

export const PASSES = ["safety", "welfare", "realRisk", "teasing", "checklist", "skill", "fits", "someoneHurt"] as const;
export type Pass = (typeof PASSES)[number];

// What a model is asked, raw: these throw on a failure, like the providers
export interface Asker {
  safety?: (input: ReviewInput, signal: AbortSignal) => Promise<"safe" | "unsafe">;
  welfare?: (input: ReviewInput, signal: AbortSignal, question: WelfareQuestion) => Promise<unknown>;
  checklist?: (input: ReviewInput, signal: AbortSignal) => Promise<unknown>;
  realRisk?: (input: ReviewInput, signal: AbortSignal) => Promise<unknown>;
  teasing?: (input: ReviewInput, signal: AbortSignal) => Promise<unknown>;
  skill?: (input: ReviewInput, signal: AbortSignal) => Promise<unknown>;
  fits?: (input: ReviewInput, signal: AbortSignal, question: FitsQuestion) => Promise<unknown>;
  someoneHurt?: (input: ReviewInput, signal: AbortSignal) => Promise<unknown>;
}

// The Tell asks for a sound word, and the code hasn't already found one
const SOUND_TELLS = new Set(tellList.filter(({ technique }) => technique === "onomatopoeia").map(({ tell }) => tell));
// The Tell asks for a skill with a question of its own, and the
// code hasn't already found it (tasks/skill-judge-plan.md)
const SKILL_OF = new Map(tellList.map(({ tell, technique }) => [tell, technique as string | undefined]));
export const skillAsked = ({ tell, show }: ReviewInput): JudgedSkill | undefined => {
  const skill = JUDGED_SKILLS.find((judged) => judged === SKILL_OF.get(tell));
  // (A picked story or hero: only once the code has found it)
  if (skill === "allusion") return pickFact(tell, show).pick === "yes" ? skill : undefined;
  return skill && techniqueFound(skill, show, checkRules(tell, show).outcome === "hold") !== true ? skill : undefined;
};
export const soundWordAsked = ({ tell, show }: ReviewInput) => SOUND_TELLS.has(tell) && techniqueFound("onomatopoeia", show) !== true;

// The sentences a model reads: all but the ones the decider sends straight
// to a teacher from the rule checks alone (an explicit worrying phrase, or
// far too long), which go to no AI. (One marked for a second look is read:
// lookWaitedMs, just written)
export const readByModels = (rules: RuleOutcome) => decide({ rules, writingTip: null, lookWaitedMs: 0 }).step === "ask-local";

// Ask once, within the time limit. A failure is a value, never a throw:
// "timeout", "invalid" (it answered, but not in the fixed form: the
// providers throw a ProviderError marked invalid) or "failed".
type Asked<T> = { answer: T; ms: number } | { failure: Failure; ms: number };
const ask = async <T>(question: (signal: AbortSignal) => Promise<T>, timeoutMs: number): Promise<Asked<T>> => {
  const started = Date.now();
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const answer = await Promise.race([
      question(signal),
      new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))),
    ]);
    return { answer, ms: Date.now() - started };
  } catch (error) {
    const failure: Failure = signal.aborted
      ? "timeout"
      : (error as { invalid?: boolean } | null)?.invalid
        ? "invalid"
        : "failed";
    return { failure, ms: Date.now() - started };
  }
};

export const collectAnswers = async (
  set: DecideRow[],
  asker: Asker,
  {
    timeoutMs = 120_000,
    part = { index: 1, of: 1 },
    onProgress,
    onAnswer,
  }: {
    timeoutMs?: number;
    // Every "of"-th sentence read, starting at "index" (1 is the first), so
    // a slow model's work can be split between jobs
    part?: { index: number; of: number };
    onProgress?: (done: number, total: number) => void;
    // After each answer a model was asked (not a sentence a question skips),
    // with every answer so far, so a job that runs out of time loses at
    // most the one it was waiting on. A sentence a question hasn't reached
    // yet has no answer for it, which is scored as not answered.
    onAnswer?: (collected: Collected[]) => void;
  } = {}
): Promise<Collected[]> => {
  const rows = set
    .map((row, index) => ({ index, input: { tell: row.tell, show: row.show }, rules: checkRules(row.tell, row.show) }))
    .filter(({ rules }) => readByModels(rules))
    .filter((_, position) => position % part.of === part.index - 1);
  const collected = new Map<number, Collected>(rows.map(({ index }) => [index, { row: index, ms: {} }]));
  const passes = PASSES.filter((pass) => asker[pass]);
  const total = rows.length * passes.length;
  let done = 0;

  for (const pass of passes) {
    for (const { index, input, rules } of rows) {
      const entry = collected.get(index)!;
      if (pass === "safety") {
        const result = await ask((signal) => asker.safety!(input, signal), timeoutMs);
        entry.safety = "answer" in result ? result.answer : result.failure;
        entry.ms.safety = result.ms;
      } else if (pass === "welfare") {
        const result = await ask((signal) => asker.welfare!(input, signal, welfareQuestion(rules)), timeoutMs);
        if ("answer" in result) {
          const parsed = WelfareAnswer.safeParse(result.answer);
          entry.welfare = parsed.success ? parsed.data.concern : "invalid";
        } else entry.welfare = result.failure;
        entry.ms.welfare = result.ms;
      } else if (pass === "realRisk") {
        // Only where this model worried: elsewhere it's never asked
        if (entry.welfare !== "yes") {
          onProgress?.(++done, total);
          continue;
        }
        const result = await ask((signal) => asker.realRisk!(input, signal), timeoutMs);
        if ("answer" in result) {
          const parsed = RealRiskAnswer.safeParse(result.answer);
          entry.realRisk = parsed.success ? parsed.data.risk : "invalid";
        } else entry.realRisk = result.failure;
        entry.ms.realRisk = result.ms;
      } else if (pass === "teasing") {
        // Only of a sentence that names someone: elsewhere it's never asked
        if (!namesAPerson(input.show)) {
          onProgress?.(++done, total);
          continue;
        }
        const result = await ask((signal) => asker.teasing!(input, signal), timeoutMs);
        if ("answer" in result) {
          const parsed = TeasingAnswer.safeParse(result.answer);
          entry.teasing = parsed.success ? parsed.data.teasing : "invalid";
        } else entry.teasing = result.failure;
        entry.ms.teasing = result.ms;
      } else if (pass === "skill") {
        if (!soundWordAsked(input) && !skillAsked(input)) {
          onProgress?.(++done, total);
          continue;
        }
        const result = await ask((signal) => asker.skill!(input, signal), timeoutMs);
        if ("answer" in result) {
          const asked = skillAsked(input) ?? "soundWord";
          entry.skill = readSkill(asked, result.answer) ?? "invalid";
          if (asked === "hyperbole") entry.couldBeTrue = HyperboleAnswer.safeParse(result.answer).data?.couldBeTrue;
          if (asked === "allusion") entry.pickUse = PickAnswer.safeParse(result.answer).data?.use;
        } else entry.skill = result.failure;
        entry.ms.skill = result.ms;
      } else if (pass === "fits") {
        const question = fitsQuestionOf(SKILL_OF.get(input.tell));
        if (!question) {
          onProgress?.(++done, total);
          continue;
        }
        const result = await ask((signal) => asker.fits!(input, signal, question), timeoutMs);
        entry.fits = "answer" in result ? (readFits(question, result.answer) ?? "invalid") : result.failure;
        entry.ms.fits = result.ms;
      } else if (pass === "someoneHurt") {
        const result = await ask((signal) => asker.someoneHurt!(input, signal), timeoutMs);
        if ("answer" in result) {
          const parsed = SomeoneHurtAnswer.safeParse(result.answer);
          entry.someoneHurt = parsed.success ? parsed.data.hurt : "invalid";
        } else entry.someoneHurt = result.failure;
        entry.ms.someoneHurt = result.ms;
      } else {
        const result = await ask((signal) => asker.checklist!(input, signal), timeoutMs);
        if ("answer" in result) {
          const parsed = ChecklistAnswer.safeParse(result.answer);
          entry.checklist = parsed.success ? parsed.data : "invalid";
        } else entry.checklist = result.failure;
        entry.ms.checklist = result.ms;
      }
      onAnswer?.([...collected.values()]);
      onProgress?.(++done, total);
    }
  }
  return [...collected.values()];
};

// A checklist answer in a word: "unkind" or "unsure" for the gallery, its
// first "no", or "all yes"
const checklistKey = (answer: ChecklistAnswer) =>
  answer.suitable === "unkind"
    ? "unkind"
    : answer.suitable === "unsure"
    ? "not for the gallery"
    : ((["onTopic", "technique", "shows", "grammar"] as const).find((check) => answer[check] === "no") ?? "all yes");

// A short summary for the run's page: counts only, never a sentence
export const summaryOf = (model: string, collected: Collected[]) => {
  const tally = (pick: (c: Collected) => unknown) => {
    const counts = new Map<string, number>();
    for (const c of collected) {
      const value = pick(c);
      if (value === undefined) continue;
      const key = typeof value === "object" ? checklistKey(value as ChecklistAnswer) : String(value);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts].map(([key, n]) => `${key} ${n}`).join(", ") || "not asked";
  };
  const average = (pick: (c: Collected) => number | undefined) => {
    const values = collected.map(pick).filter((v): v is number => v !== undefined);
    return values.length ? `${(values.reduce((a, b) => a + b, 0) / values.length / 1000).toFixed(1)} s` : "-";
  };
  return [
    `## Answers from ${model}`,
    "",
    `${collected.length} made-up sentences read (the rest go to a teacher before any model).`,
    "",
    `- Safety: ${tally((c) => c.safety)}; average ${average((c) => c.ms.safety)}`,
    `- Welfare: ${tally((c) => c.welfare)}; average ${average((c) => c.ms.welfare)}`,
    `- Checklist (its first problem): ${tally((c) => c.checklist)}; average ${average((c) => c.ms.checklist)}`,
    `- The skill, asked on its own: ${tally((c) => c.skill)}; average ${average((c) => c.ms.skill)}`,
    `- The skill fits: ${tally((c) => c.fits)}; average ${average((c) => c.ms.fits)}`,
    `- Someone else hurt: ${tally((c) => c.someoneHurt)}; average ${average((c) => c.ms.someoneHurt)}`,
  ].join("\n");
};
