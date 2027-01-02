// The review line's suggestions for the sentences on a Teacher page
// (spec/SPEC-teacher-suggestions.md): for each sentence, its line record
// for its current words, turned into a card's suggestion
// (lineSuggestion.ts). A sentence the line hasn't taken in yet gets none,
// unless the word check holds it as worrying.
import type { Types } from "mongoose";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { tellOnce } from "../utils/rowsThatFit.js";
import { HostedUsage } from "../models/hostedUsage.js";
import type { RuleOutcome } from "./rules.js";
import { rulesNow } from "./secondLook.js";
import { lineSuggestion, notInLineYet, type LineRecord, type LineSuggestion } from "./lineSuggestion.js";

// A line record with broken answers still says what was decided, a worry
// most of all: its note comes with the answers that can be read. `unread`
// says some couldn't be, and is never sent (the contract leaves it out): a
// kid's edit then counts it as a worry (worryMark.ts)
type Note = LineSuggestion & { unread?: true };
const readable = (answers: unknown) =>
  (Array.isArray(answers) ? answers : [])
    .filter((a) => a !== null && typeof a === "object")
    .map((a) => ({ ...a, model: String(a.model ?? "") })) as LineRecord["answers"];
const noteFrom = (line: LineRecord, rules: RuleOutcome, hidden: number, id: Types.ObjectId): Note => {
  try {
    return lineSuggestion(line, rules, hidden);
  } catch {
    tellOnce("A review-line record couldn't be read whole", { sentence: String(id) });
    try {
      return { ...lineSuggestion({ ...line, answers: readable(line.answers) }, rules, hidden), unread: true };
    } catch {
      return { ...lineSuggestion({ ...line, answers: [] }, rules, hidden), unread: true };
    }
  }
};

type Waiting = { _id: Types.ObjectId; tell: string; show: string };

export const lineSuggestionsFor = async (sentences: Waiting[]): Promise<Map<string, Note>> => {
  if (sentences.length === 0) return new Map();
  const lines = await ReviewLine.find(
    { sentence: { $in: sentences.map((s) => s._id) }, state: { $ne: "replaced" } },
    { sentence: 1, showHash: 1, state: 1, decided: 1, answers: 1 }
  ).lean();
  const byWords = new Map(lines.map((line) => [`${String(line.sentence)} ${line.showHash}`, line]));
  // How many contact details the hosted model's questions had hidden, per line
  const usage = await HostedUsage.find({ line: { $in: lines.map((l) => l._id) } }, { line: 1, hidden: 1 }).lean();
  const hidden = new Map<string, number>();
  for (const u of usage) hidden.set(String(u.line), Math.max(hidden.get(String(u.line)) ?? 0, u.hidden ?? 0));

  const suggestions = new Map<string, Note>();
  for (const sentence of sentences) {
    // A broken record may hold no Tell or no words: read as none, so it
    // never stops the others' notes, or the count (utils/rowsThatFit.ts)
    const show = String(sentence.show ?? "");
    const line = byWords.get(`${String(sentence._id)} ${hashShow(show)}`);
    const rules = await rulesNow({ _id: sentence._id, tell: String(sentence.tell ?? ""), show });
    if (!line) {
      // Not taken in yet: only a worry the word check caught
      const early = notInLineYet(rules);
      if (early) suggestions.set(String(sentence._id), early);
      continue;
    }
    suggestions.set(String(sentence._id), noteFrom(line as LineRecord, rules, hidden.get(String(line._id)) ?? 0, sentence._id));
  }
  return suggestions;
};
