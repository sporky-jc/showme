// One answer file, as the soften check (ask-hosted-soften.ts) and
// Score-the-decider (score-decider.ts) read it: the file, or a plain
// message if it's broken, ending with what to do next (then). The message
// names only the file, never the parse error or the file's text, which
// could land in the run's log (tasks/soften-broken-file-plan.md,
// tasks/score-broken-file-plan.md)
import type { AnswerFile } from "../reviewer/eval/decideScore.js";

export const readAnswerFile = (name: string, text: string, then: string): { file: AnswerFile } | { stop: string } => {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { stop: `${name} is cut off or broken, so it can't be read. ${then}` };
  }
  // Every other field is left to the checks that read it
  if (typeof file !== "object" || file === null || Array.isArray(file) || !Array.isArray((file as { answers?: unknown }).answers)) {
    return { stop: `${name} isn't an answer file: it has no list of answers. ${then}` };
  }
  return { file: file as AnswerFile };
};
