import { SENSE_KEYS } from "../tagger/senseTags.js";
import mongoose from "mongoose";
import { TIP_IDS } from "../reviewer/tips.js";
import { DECIDERS } from "./reviewDecisions.js";
import { FRAMES } from "../contract/api.js";

// User sentence schema
const sentenceSchema = new mongoose.Schema({
  title: { type: String, required: true },
  tell: { type: String, required: true },
  show: { type: String, required: true },
  hideedit: {
    type: Boolean,
    default: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  author: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Profile",
    required: true,
  },
  toRedo: {
    type: Boolean,
    default: false,
  },
  approved: {
    type: Boolean,
    default: false,
  },
  // The profiles of the students who liked it, each at most once (see
  // controllers/likes.ts). Its like count is worked out from this, never
  // stored: 1 for passing review, plus one per entry. (Older sentences may
  // also hold a likeCount of 0 from before likes existed; nothing reads it.)
  likedBy: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Profile",
    },
  ],
  GID: { type: String, required: true },
  // Its look in the gallery, picked by its author once it's approved (PUT
  // /MyPage/:id/look, see Look in contract/api.ts): its frame's color.
  // Cleared when the student edits it.
  look: {
    type: new mongoose.Schema(
      { frame: { type: String, enum: FRAMES, required: true } },
      { _id: false }
    ),
    default: undefined,
  },
  // The tip from Scribbles' list (reviewer/tips.ts) the student sees with
  // their teacher's decision: one they chose with "Try again", or the
  // praise tip once approved. Cleared when the student edits the sentence.
  tip: { type: String, enum: TIP_IDS },
  // When a teacher last approved it or sent it back (PATCH /Admin), so the
  // Teacher page can list its most recent decisions to take one back
  // (GET /Admin/decisions). Cleared when the decision is taken back or the
  // student edits the sentence: it is waiting again. Sentences decided
  // before this was added have none. Sent to teachers only
  // (RecentDecision, contract/api.ts).
  decidedAt: { type: Date },
  // Who made that decision: a teacher on the Teacher page, or Scribbles in
  // "decide" mode (reviewer/apply.ts). Cleared with decidedAt. Sentences
  // decided before this was added have none (a teacher decided them).
  decidedBy: { type: String, enum: DECIDERS },
  // The words (hashShow, models/reviewLine.ts) whose decision a teacher took
  // back (PATCH /Admin/undo), added in the undo's own write. Scribbles never
  // decides these words again by itself, whoever decided them first
  // (tasks/decide-mode-plan.md). Kept when the student edits, so editing
  // away and back can't clear them. Only read on the server (select: false),
  // and in no answer the contract sends.
  undoneHashes: { type: [String], default: undefined, select: false },
  // How many times a teacher has sent this sentence back with "Try again"
  // (PATCH /Admin), one more each time; one less when a send-back is taken
  // back (PATCH /Admin/undo), since the teacher changed their mind. Never
  // reset by the student's edit: it counts the tries for this day's
  // sentence, however its words change, so Scribbles never suggests a third
  // (MAX_SEND_BACKS, reviewer/sendBacks.ts), and one he sends back himself
  // past that is marked stuck (below). Sentences sent back before this
  // was added have none, and count from 0. Only the reviewer reads it
  // (select: false), and it's in no answer the contract sends, so a student
  // never sees how many tries they've used.
  redoCount: { type: Number, select: false },
  // For Scribbles' scheduled reviewer only (reviewer/queue.ts): the exact
  // words it last saved a suggestion for, and when, so it can find the
  // sentences still to review in one query. Never read by default (select:
  // false), and not in any answer the contract sends (contract/api.ts), so
  // they never reach a student, the gallery or the Teacher page. Left alone
  // when a student edits: an edit with new words no longer matches
  // `reviewedShow`, so it's reviewed again; an unchanged resubmission keeps
  // its suggestion.
  reviewedShow: { type: String, select: false },
  // The sense tagger's highlights (tagger/queue.ts, Stage A of
  // tasks/sense-words-plan.md): the words of the sentence two models agree
  // show a sense, each with that sense, and the exact words they were found
  // for. The gallery may only use them while `taggedShow` is still the
  // sentence's `show`. Cleared when the student edits the sentence or a
  // teacher takes back its approval. Not read by default (select: false)
  // and in no answer the contract sends yet (Stage A2 adds them).
  senseTags: {
    type: [
      new mongoose.Schema(
        { word: { type: String, required: true }, sense: { type: String, enum: SENSE_KEYS, required: true } },
        { _id: false }
      ),
    ],
    default: undefined,
    select: false,
  },
  taggedShow: { type: String, select: false },
  // When the tagger last saved highlights, for its daily limit
  taggedAt: { type: Date, select: false },
  // How many times in a row the tagger failed on `tagFailedShow` (a timeout,
  // a network error): after 3 it gives up on those words (tagger/queue.ts),
  // so a sentence that always fails isn't tried every 10 minutes. New words
  // start again from 0.
  tagFailures: { type: Number, select: false },
  tagFailedShow: { type: String, select: false },
  reviewedAt: { type: Date, select: false },
  // For a teacher (tasks/claude-decide-gaps-plan.md, PR 2): a worry was
  // seen on earlier words of this sentence, and the kid has changed them
  // since. The words that worried (the first few, in order, and the latest) and when they
  // were first changed. It keeps the sentence in the Teacher page's Check
  // in, with those words, and Scribbles never decides it by himself
  // (reviewer/apply.ts). Added to by each edit of worrying words
  // (reviewer/worryMark.ts), and cleared only by a teacher's decision
  // (models/sentenceWrites.ts), which keeps it in seenMark below. Never
  // read by default (select: false), and only the Teacher page's queue
  // sends the words: never the kid, the
  // gallery or another kid. kind "look" (PR 3) is other: Scribbles sets it
  // as he decides a worry the hosted model cleared (reviewer/apply.ts), it
  // never stops him deciding, and a teacher's decision clears it too. An
  // edit of worrying words turns it into a worry mark, keeping its time. One
  // that only adds to a second look's words leaves it a look (worryMark.ts).
  teacherMark: {
    type: new mongoose.Schema(
      { kind: { type: String, enum: ["worry", "look"], required: true }, words: { type: [String], default: undefined }, at: { type: Date, required: true } },
      { _id: false }
    ),
    default: undefined,
    select: false,
  },
  // Scribbles sent it back past the limit (MAX_SEND_BACKS) for its writing
  // (tasks/third-miss-plan.md): "new" until a teacher presses Seen in "Have a
  // look". While it's sent back, its page gives the child bigger help either
  // way. Not a teacherMark: nothing worried, so it holds no deletion. Cleared by
  // new words, any other decision, and Undo.
  stuck: { type: String, enum: ["new", "seen"], select: false },
  // A teacher's decision keeps the mark it cleared here
  // (tasks/claude-undo-worry-and-race-plan.md), so taking the decision back
  // (routes.ts, undoDecision) puts it back as it was. Only a sentence a
  // teacher decided holds one: the decision moves teacherMark here, Undo
  // moves it back, and new words drop it (models/sentenceWrites.ts). It is
  // never read as a mark, and never sent anywhere. (A teacher's decision
  // can't come while a mark is here, so Undo never moves it onto one.)
  seenMark: {
    type: new mongoose.Schema(
      { kind: { type: String, enum: ["worry", "look"], required: true }, words: { type: [String], default: undefined }, at: { type: Date, required: true } },
      { _id: false }
    ),
    default: undefined,
    select: false,
  },
  // The words the safety check (or the welfare check) last gave an invalid
  // answer about: a second invalid answer for the same words is saved as a
  // hold, so one bad answer is tried again on a later run, but never
  // forever (reviewer/queue.ts)
  safetyInvalidShow: { type: String, select: false },
  // How many runs in a row a review of these exact words failed or took
  // too long, and when the reviewer last tried and couldn't save one: after
  // a few, a hold is saved so a person sees it, and recently tried ones wait
  // behind the rest, so a sentence that fails every time can't block newer
  // ones (reviewer/queue.ts)
  failedShow: { type: String, select: false },
  failedCount: { type: Number, select: false },
  lastTriedAt: { type: Date, select: false },
  // "<GID>|<title>", set only when a sentence is written through POST
  // /MyPage (see dayKeyOf), so one student can't have two for a day even
  // when two requests arrive together. Never changed afterwards, and never
  // sent to the website (the answers in contract/api.ts don't list it).
  dayKey: { type: String },
});

// Finding a student's sentence for a day (POST /MyPage checks there isn't
// one yet; PATCH /MyPage edits it). Not unique: older data may hold two for
// one day, and a unique index couldn't be built over them.
sentenceSchema.index({ GID: 1, title: 1 });
// The sentences waiting for review, oldest first: the scheduled reviewer's
// query (reviewer/queue.ts) and GET /Admin. Not unique.
sentenceSchema.index({ approved: 1, toRedo: 1, createdAt: 1 });
// One sentence per student per day, for every sentence that has a dayKey.
// Older sentences (and sample data) have none, so they're left out of the
// index: it builds even where old duplicates exist.
sentenceSchema.index(
  { dayKey: 1 },
  { unique: true, partialFilterExpression: { dayKey: { $exists: true } } }
);

// How many earlier words a teacher mark keeps: the first ones that worried,
// and always the latest
export const MAX_MARKED = 5;
export const keepWords = (show: string) => ({ $each: [show], $position: MAX_MARKED - 1, $slice: MAX_MARKED });

// A sentence's dayKey: its author and its day
export const dayKeyOf = (gid: string, title: string) => `${gid}|${title}`;

// Creating mongoose model
const Sentence = mongoose.model("Sentence", sentenceSchema);

// A sentence's fields, as TypeScript reads them from the schema above
export type SentenceFields = mongoose.InferSchemaType<typeof sentenceSchema>;

export { Sentence };
