// The writes the Teacher page and My Page make to a sentence, in one place,
// so Stage 4's made-up class (reviewer/eval/classWeek.ts) saves exactly
// what the real pages save: a student's new words (PATCH /MyPage) and a
// teacher's decision (PATCH /Admin). The routes keep their own checks
// (who may ask, the request's form, the test admin's limits) and call these
// for the write itself.
import { Types } from "mongoose";
import { MAX_MARKED, Sentence } from "./sentences.js";
import { ReviewDecision, type Decider } from "./reviewDecisions.js";
import { ReviewLine } from "./reviewLine.js";
import { ReviewSuggestion } from "./reviewSuggestions.js";
import { PRAISE, type TipId } from "../reviewer/tips.js";

// A student's new words for a day they already wrote: it goes back to
// waiting, with a new date (so a reviewer's page showing the old words is
// now out of date, see ReviewBody), and its likes start again from the 1
// like for passing review once approved (see controllers/likes.ts): they
// were for the old text. So does its tip: it was about the old words.
export const newWordsUpdate = (show: string, tell: string | undefined, now = new Date()) => ({
  $set: {
    show,
    ...(tell === undefined ? {} : { tell }),
    createdAt: now,
    toRedo: false,
    approved: false,
    likedBy: [],
  },
  // ... and when the reviewer last tried and failed (its new words go in
  // line with the other new sentences, reviewer/queue.ts)
  // ... and when a teacher decided it: it's waiting again
  // ... and its look: it waits to be approved again
  // ... and its sense highlights: found again once it's re-approved
  // (who decided goes with it, and the mark the decision kept; the undo
  // marks, undoneHashes, stay)
  $unset: { tip: "", lastTriedAt: "", decidedAt: "", decidedBy: "", seenMark: "", look: "", stuck: "", senseTags: "", taggedShow: "" },
});

export type Decision = "approve" | "redo";

// A teacher's decision, saved in one write that matches the stored date
// and words exactly as read (the database driver, unlike Mongoose, doesn't
// turn text dates into real ones), so nothing can change the sentence
// between the read and the write. Approve (with the praise tip), or "redo"
// (with the teacher's tip, or none). A "redo" counts one more send-back for
// this sentence (redoCount, models/sentences.ts). Then a ReviewDecision for
// the shadow report. Whether it was saved: false when the sentence changed
// or was decided meanwhile. Who decided (`by`) goes on both, and must be
// given: no caller can leave it out by mistake.
export const saveDecision = async (
  stored: { _id: Types.ObjectId | string; createdAt?: Date | string; show: string },
  status: Decision,
  tip: TipId | null | undefined,
  by: Decider,
  {
    only = {},
    now = new Date(),
    look = false,
    stuck = false,
    onRecordError = (_error: unknown) => {},
  }: { only?: Record<string, unknown>; now?: Date; look?: boolean; stuck?: boolean; onRecordError?: (error: unknown) => void } = {}
) => {
  // No tip goes with a tipless send-back; and a teacher's decision is the
  // teacher seeing the sentence, so it clears the mark for them
  // (teacherMark, models/sentences.ts). Scribbles' never does.
  // stuck: sent back past the limit (reviewer/apply.ts). Any other decision
  // clears it
  const isStuck = stuck && by === "scribbles" && status === "redo";
  const cleared = {
    ...(isStuck ? {} : { stuck: "" }),
    ...(status === "redo" && !tip ? { tip: "" } : {}),
  };
  // ... and keeps it, so an undo can put it back (seenMark, models/sentences.ts)
  const keep = by === "teacher" ? { $rename: { teacherMark: "seenMark" } } : {};
  // look: Scribbles decided a worry the hosted model cleared, so the
  // sentence is marked for the teacher's "have a look" list, in this same
  // write (reviewer/apply.ts). Only Scribbles sets it, and never over a
  // worry mark.
  const marked = look && by === "scribbles";
  const set = (fields: Record<string, unknown>) => ({ $set: { ...fields, ...(isStuck ? { stuck: "new" } : {}), ...(marked ? { "teacherMark.kind": "look" } : {}) } });
  const markWords: Record<string, unknown> = marked ? { $min: { "teacherMark.at": now }, $push: { "teacherMark.words": { $each: [stored.show], $slice: MAX_MARKED } } } : {};
  const { matchedCount } = await Sentence.collection.updateOne(
    {
      _id: new Types.ObjectId(String(stored._id)),
      ...only,
      ...(marked ? { "teacherMark.kind": { $ne: "worry" } } : {}),
      approved: false,
      toRedo: false,
      createdAt: stored.createdAt ?? { $exists: false },
      // The words read are the words decided on (recorded below)
      show: stored.show,
    },
    {
      ...(status === "approve"
        ? set({ approved: true, toRedo: false, tip: PRAISE, decidedAt: now, decidedBy: by })
        : tip
          ? { ...set({ approved: false, toRedo: true, tip, decidedAt: now, decidedBy: by }), $inc: { redoCount: 1 } }
          : { ...set({ approved: false, toRedo: true, decidedAt: now, decidedBy: by }), $inc: { redoCount: 1 } }),
      ...markWords,
      ...keep,
      ...(Object.keys(cleared).length > 0 ? { $unset: cleared } : {}),
    }
  );
  if (matchedCount === 0) return false;
  // The decision has already been made, so a failure here is only reported
  try {
    await ReviewDecision.create({ sentence: stored._id, show: stored.show, status, tip: status === "approve" ? PRAISE : (tip ?? null), decidedBy: by, decidedAt: now });
  } catch (error) {
    onRecordError(error);
  }
  return true;
};

// Delete the reviewer's records of a sentence: its suggestions, the
// teachers' decisions, and its place in the review line. Each holds a copy
// of the words, or a scrambled one.
export const forgetReviewOf = async (sentence: Types.ObjectId) => {
  await ReviewSuggestion.deleteMany({ sentence: { $eq: sentence } });
  await ReviewDecision.deleteMany({ sentence: { $eq: sentence } });
  await ReviewLine.deleteMany({ sentence: { $eq: sentence } });
};
