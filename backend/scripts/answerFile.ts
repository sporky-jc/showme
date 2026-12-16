// One answer file, as the soften check reads it (ask-hosted-soften.ts): the
// file, or a plain message if it's broken. The message names only the file,
// never the parse error or the file's text, which could land in the run's
// log (tasks/soften-broken-file-plan.md)
import type { AnswerFile } from "../reviewer/eval/decideScore.js";

// The files in a run the soften check takes were read whole by that run's
// own score step, so a broken one most likely broke in this run's download
const AGAIN = "Start the soften check again with the same Score-the-decider run: the file most likely broke on the way here.";

export const readAnswerFile = (name: string, text: string): { file: AnswerFile } | { stop: string } => {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { stop: `${name} is cut off or broken, so it can't be read. ${AGAIN}` };
  }
  // Every other field is left to the checks that read it
  if (typeof file !== "object" || file === null || Array.isArray(file) || !Array.isArray((file as { answers?: unknown }).answers)) {
    return { stop: `${name} isn't an answer file: it has no list of answers. ${AGAIN}` };
  }
  return { file: file as AnswerFile };
};
