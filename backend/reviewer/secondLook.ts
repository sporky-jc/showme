// The second look (tasks/second-look-plan.md): whether a sentence's mark
// counts (rules.ts, secondLook), and which answers may clear it.
import type { Types } from "mongoose";
import { features } from "../config/features.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { hashShow, isWorry, type LineReader } from "../models/reviewLine.js";
import { Sentence } from "../models/sentences.js";
import { checkRules, type RuleOutcome } from "./rules.js";

// The models, at their exact versions, and the question versions the set was
// run with (reviewer/eval/lookSet.ts). In 17 of the first test's 344 worries only
// one of the five answers worried, so a "fine" from anything else doesn't count:
// it's a missing answer. Only a new run of the set that passes may change these
// (docs/model-change-checklist.md). The worker says itself which model it asked,
// so this guards against mistakes (a model updated, a question reworded): it's
// no proof against someone who holds the worker's key.
export const TESTED = {
  models: { safety: "llama-guard3:8b@46f211c3d866", first: "gemma4:e4b@dc35e8d9c606", second: "qwen3.5:9b@56671c2ab938" },
  questions: { safety: "cc70516e29970412", welfare: "83c61325e7f1c696", someoneHurt: "3e7594e8a4d05a7f" },
} as const;

type Answer = { reader: string; question: string; model: string; questionVersion: string; answer: unknown };

// The latest answer that may clear it, from the tested model and question
export const testedAnswer = (answers: Answer[], reader: Exclude<LineReader, "hosted">, question: keyof typeof TESTED.questions) =>
  answers.filter((a) => a.reader === reader && a.question === question && a.model === TESTED.models[reader] && a.questionVersion === TESTED.questions[question]).at(-1)?.answer;

// Any answer that worried, from whatever model and question: never dropped
export const anyWorry = (answers: Answer[]) => answers.some((a) => isWorry(a.question, a.answer));

type Marked = { _id: Types.ObjectId | string; tell: string; show: string };

// The rules' answer with the mark only where it counts: not with the feature
// off, on words whose decision a teacher took back, or under the stand-in
// author of a removed kid. Everyone who acts on the mark asks here, and it
// reads those fields itself, so nobody can leave them out. Without the mark
// the sentence is a plain worry, as before there was one.
export const rulesNow = async ({ _id, tell, show }: Marked): Promise<RuleOutcome> => {
  const rules = checkRules(tell, show);
  if (rules.outcome !== "hold" || !rules.secondLook) return rules;
  const stored = features().secondLook ? await Sentence.findById(_id, { GID: 1, undoneHashes: 1 }).lean<{ GID?: string; undoneHashes?: string[] }>() : null;
  const counts = stored?.GID !== undefined && stored.GID !== REMOVED_KID_ID && !stored.undoneHashes?.includes(hashShow(show));
  return counts ? rules : { outcome: "hold", reasons: rules.reasons };
};
