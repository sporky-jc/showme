// One answer file, as the soften check (ask-hosted-soften.ts) and
// Score-the-decider (score-decider.ts) read it: the file, or a plain
// message if it's broken, ending with what to do next. The message names
// only the file, never the parse error or the file's text, which could
// land in the run's log (tasks/soften-broken-file-plan.md,
// tasks/score-broken-file-plan.md, tasks/stricter-answer-file-plan.md)
import type { AnswerFile } from "../reviewer/eval/decideScore.js";

// What to do next: a file cut on the way may come whole next time; one
// written wrong never will
export interface NextStep {
  cut: string;
  wrong: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown) => Number.isInteger(value) && (value as number) >= 0;

// Every field the two scripts and the scoring read. The answers' own values
// aren't checked: the scoring takes any value it doesn't know as a failed
// answer. Whether the reader, model and version are the right ones is left
// to the checks that ask that (wrongModels, unknownVersions, "same model")
const whole = (file: unknown): file is AnswerFile =>
  isObject(file) &&
  typeof file.reader === "string" &&
  typeof file.model === "string" &&
  typeof file.digest === "string" &&
  isCount(file.set) &&
  (file.setName === undefined || typeof file.setName === "string") &&
  (file.checklistVersion === undefined || typeof file.checklistVersion === "string") &&
  Array.isArray(file.answers) &&
  file.answers.every((answer) => isObject(answer) && isCount(answer.row));

export const readAnswerFile = (name: string, text: string, then: NextStep): { file: AnswerFile } | { stop: string } => {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { stop: `${name} is cut off or broken, so it can't be read. ${then.cut}` };
  }
  if (!whole(file)) return { stop: `${name} has a part that is missing or the wrong kind. ${then.wrong}` };
  return { file };
};
