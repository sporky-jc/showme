// A worry that stays when a kid changes the words (tasks/claude-decide-gaps-plan.md,
// PR 2). The Teacher page's Check in goes by the words a sentence holds now,
// so a kid who changes worrying words would take the worry off the page
// before a teacher saw it. So the edit itself looks at what's known about the
// words it replaces and, if anything worried, marks the sentence with them
// (teacherMark, models/sentences.ts).
import type { Types } from "mongoose";
import { Sentence, keepWords } from "../models/sentences.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { newWordsUpdate } from "../models/sentenceWrites.js";
import { lineSuggestionsFor } from "./lineSuggestions.js";
import { checkRules, heldForWorry, isPersonWord } from "./rules.js";
import { rulesNow } from "./secondLook.js";
import { misspelledWords } from "./spelling.js";
import type { Reason } from "./contract.js";

// What a model said that counts as a worry (lineSuggestion.ts)
const WORRYING_SAID = new Set(["unsafe", "worried", "real"]);

type Old = { _id: Types.ObjectId; tell: string; show: string };

// Whether anything worried about these words, by either reviewer: the word
// check (sensitive words too) while the line hasn't settled them, a saved
// worry for a teacher, or, while the line is still reading, any model's
// worry. A worry the line settled as cleared (the big helper said it's OK)
// doesn't count.
export const worriedAbout = async (old: Old): Promise<boolean> => {
  const fromLine = (await lineSuggestionsFor([old])).get(String(old._id));
  if (fromLine) {
    if (fromLine.reasons.includes("worrying") || fromLine.teacher === "worry") return true;
    // (An answer that can't be read may have been a worry: a mark too many
    // is safer than one lost)
    if (fromLine.waiting && fromLine.unread) return true;
    if (fromLine.waiting && fromLine.trail?.some((step) => WORRYING_SAID.has(step.said))) return true;
  }
  if (!fromLine || fromLine.waiting) {
    const rules = checkRules(old.tell, old.show);
    if (rules.outcome === "hold" && rules.reasons.includes("worrying")) return true;
  }
  return (await ReviewSuggestion.exists({ sentence: old._id, show: { $eq: old.show }, reasons: { $eq: "worrying" } })) !== null;
};

const wordsOf = (text: string) => text.normalize("NFC").toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}]+)*/gu) ?? [];
// Letters to add, take out or change to get from one word to the other
const apart = (a: string, b: string): number => {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};
// Whether an edit only added words or fixed spelling: every old word is still
// there, in order, or was flagged by the spelling check and has a close one in
// its place (the same first letter, at most two letters different), neither of
// them a word for a person or a name: "My unkle locked me in" to "My puppy
// locked me in" took something away.
export const nothingTakenAway = (was: string, now: string): boolean => {
  const old = wordsOf(was);
  const flagged = new Set(misspelledWords(was).flatMap(wordsOf));
  const fits = (a: string, b: string) => a === b || (flagged.has(a) && a[0] === b[0] && apart(a, b) <= 2 && !isPersonWord(a) && !isPersonWord(b));
  // How many of the old words can be matched so far, one new word at a time
  let done = new Set([0]);
  for (const word of wordsOf(now)) done = new Set([...done].flatMap((n) => (n < old.length && fits(old[n], word) ? [n, n + 1] : [n])));
  return done.has(old.length);
};

// The mark an edit of these words leaves. Words the helpers cleared (a second
// look) may still hide a worry they missed, so a teacher sees them whatever the
// kid does next: as a "have a look" when nothing was taken away and the new
// words get a second look too, as a Check in otherwise. None when a teacher
// pressed Seen: Scribbles decided them, and their look mark is gone.
type Mark = { kind?: string; words?: string[] };
const markFor = async (old: Old & { decidedBy?: string; teacherMark?: Mark }, now: { tell: string; show: string }): Promise<"worry" | "look" | undefined> => {
  if (await worriedAbout(old)) return "worry";
  if (!heldForWorry(checkRules(old.tell, old.show))) return undefined;
  if (old.decidedBy === "scribbles" && !old.teacherMark?.words?.includes(old.show)) return undefined;
  const rules = await rulesNow({ _id: old._id, ...now });
  return rules.outcome === "hold" && rules.secondLook && nothingTakenAway(old.show, now.show) ? "look" : "worry";
};

// A kid's new words for one of their sentences (PATCH /MyPage, and the class
// week's second tries), in one write. When the words it replaces worried and
// no teacher decided them, the write also adds them to the sentence's mark,
// and matches those exact words, still undecided by a teacher, so it can't
// mark other words changed in between: it reads again and tries once more.
// After two tries it marks without matching the words: a mark too many is
// safer than one lost. A write with no mark matches the words and the
// decider it read too, so worrying words from a second tab (or an undo) in
// between are read, not overwritten unmarked. Its last try writes without
// matching, so a save is never lost: only three races in a row get past.
// Returns the sentence as saved, or null when there's none.
// (`_id`: which one, when the student has two old ones for one day)
export const editWords = async (filter: { GID: string; title: string; _id?: string }, show: string, tell: string | undefined, now = new Date()) => {
  const update = newWordsUpdate(show, tell, now);
  for (let tries = 0; tries < 3; tries++) {
    const old = await Sentence.findOne({ GID: { $eq: filter.GID }, title: { $eq: filter.title }, ...(filter._id === undefined ? {} : { _id: { $eq: filter._id } }) })
      .select("_id tell show decidedBy +teacherMark")
      .lean<Old & { decidedBy?: string; teacherMark?: Mark }>();
    const marking =
      old &&
      old.show !== show &&
      old.decidedBy !== "teacher" &&
      !(old.teacherMark?.kind === "worry" && old.teacherMark.words?.includes(old.show)) &&
      (await markFor(old, { tell: tell ?? old.tell, show }));
    // A "have a look" mark (reviewer/apply.ts) with these words already
    // becomes a worry mark: its words aren't kept twice
    const kept = old?.teacherMark?.words?.includes(old.show) ?? false;
    const mark = marking && !(marking === "look" && kept);
    if (!mark) {
      if (!old || tries === 2) return Sentence.findOneAndUpdate(filter, update, { returnDocument: "after" as const });
      // (no decider read matches none: decidedBy null)
      const unchanged: Record<string, unknown> = { ...filter, show: { $eq: old.show }, decidedBy: old.decidedBy === undefined ? null : { $eq: old.decidedBy } };
      const saved = await Sentence.findOneAndUpdate(
        unchanged,
        update,
        { returnDocument: "after" as const }
      );
      if (saved) return saved;
      continue;
    }
    const saved = await Sentence.findOneAndUpdate(
      // (Not kept: a look mark with these words written since the read
      // makes this miss, and the next try reads it. The last try always marks.)
      { ...filter, decidedBy: { $ne: "teacher" }, ...(tries < 2 ? { show: { $eq: old.show }, ...(kept ? {} : { "teacherMark.words": { $ne: old.show } }) } : {}) },
      {
        ...update,
        // (A worry mark stays one, and the last try, which matches less, marks a worry)
        $set: { ...update.$set, "teacherMark.kind": marking === "look" && tries < 2 && old.teacherMark?.kind !== "worry" ? "look" : "worry" },
        $min: { "teacherMark.at": now },
        ...(kept ? {} : { $push: { "teacherMark.words": keepWords(old.show) } }),
      },
      { returnDocument: "after" as const }
    );
    if (saved) return saved;
  }
  // A teacher decided the words in between: they saw them
  return Sentence.findOneAndUpdate(filter, update, { returnDocument: "after" as const });
};

// Which of these sentences carry a mark, its kind, and the words that
// worried: for the Teacher page's queue and its Check in counts only (routes.ts)
export const marksFor = async (ids: (Types.ObjectId | string)[], kinds: ("worry" | "look")[] = ["worry", "look"]) => {
  if (ids.length === 0) return new Map<string, Required<Mark>>();
  const marked = await Sentence.find({ _id: { $in: ids }, "teacherMark.kind": { $in: kinds } })
    .select("_id +teacherMark")
    .lean<{ _id: Types.ObjectId; teacherMark: { kind: string; words?: unknown } }[]>();
  return new Map(marked.map((s) => [String(s._id), { kind: s.teacherMark.kind, words: readableWords(s.teacherMark.words) }]));
};

// A mark's words that can be shown: a broken record may hold something else
// among them, which must not take the rest along
export const readableWords = (words: unknown): string[] => (Array.isArray(words) ? words.filter((said) => typeof said === "string") : []);

// What Scribbles says about a marked sentence, whatever he thinks of its new
// words: Check in, and why (the card shows the earlier words too). What each
// check said about the new words stays, for the teacher.
// (changed: false when there are no earlier words to show: a broken mark, or a
// removed kid's, kept with a mark on the words it has now)
export const markedSuggestion = (about: object | undefined, changed = true) => {
  const kept = (about ?? {}) as { misspelled?: unknown; mechanics?: unknown; trail?: { why?: boolean }[] };
  return {
    verdict: "unsure" as const,
    tip: null,
    reasons: (changed ? ["worrying", "words-changed"] : ["worrying"]) satisfies Reason[],
    // The new words' spelling marks stay; no step is why it's sent back now
    ...(kept.misspelled ? { misspelled: kept.misspelled } : {}),
    ...(kept.mechanics ? { mechanics: kept.mechanics } : {}),
    ...(Array.isArray(kept.trail) ? { trail: kept.trail.map((step) => ({ ...step, why: false })) } : {}),
  };
};
