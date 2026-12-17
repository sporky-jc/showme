import mongoose from "mongoose";
import { TIP_IDS } from "../reviewer/tips.js";

// Every decision a teacher makes on the Teacher page (PATCH /Admin), one
// record each, kept apart from the sentence. The sentence itself only holds
// its latest state, and a student's edit puts it back to waiting, so without
// these a "Try again" is forgotten as soon as the student rewrites it. The
// shadow report (scripts/shadow-report.ts) compares these with Scribbles'
// suggestions to see how often the two agree.
//
// `show` is the exact words the teacher decided on, so a decision is only
// ever compared with a suggestion for those same words. Never sent to a
// browser, and it names no teacher: the report only needs what was decided
// and when.
// Who can decide a sentence: a teacher on the Teacher page (or Stage 4's
// made-up class), or Scribbles in "decide" mode (reviewer/apply.ts)
export const DECIDERS = ["teacher", "scribbles"] as const;
export type Decider = (typeof DECIDERS)[number];

const reviewDecisionSchema = new mongoose.Schema({
  sentence: { type: mongoose.Schema.Types.ObjectId, ref: "Sentence", required: true },
  show: { type: String, required: true },
  status: { type: String, enum: ["approve", "redo"], required: true },
  // The tip the student got: the praise with an approval, the teacher's
  // choice (or none) with "redo"
  tip: { type: String, enum: [...TIP_IDS, null], default: null },
  // Who decided, so the report can keep the two apart. saveDecision, the
  // only writer outside tests, must always say (its argument is required).
  // Records from before it was written have none, and were a teacher's
  // (TEACHERS_DECISIONS).
  decidedBy: { type: String, enum: DECIDERS, default: "teacher", required: true },
  decidedAt: { type: Date, default: Date.now, required: true },
  // When a teacher took this decision back (PATCH /Admin/undo: out of the
  // gallery, or no longer sent back), so the sentence waits again. The
  // shadow report leaves these out: the teacher changed their mind, so it
  // isn't what they decided. Like the rest, it names no teacher (the
  // request's log line has who).
  undoneAt: { type: Date },
});
reviewDecisionSchema.index({ sentence: 1, show: 1 });

const ReviewDecision = mongoose.model("ReviewDecision", reviewDecisionSchema);

export { ReviewDecision };

// The decisions the shadow report compares with Scribbles' suggestions:
// teachers' only. Scribbles' own would always agree with itself. Records
// from before decidedBy was written have none, and are a teacher's.
export const TEACHERS_DECISIONS = { decidedBy: { $ne: "scribbles" as const } };

// The same, for a decision read from the sentence's own state (the report's
// fallback when there is no record)
export const decidedByATeacher = (sentence: { decidedBy?: string | null }) => sentence.decidedBy !== "scribbles";
