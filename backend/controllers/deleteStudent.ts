import type { Request, Response } from "express";
import type { Types } from "mongoose";
import { isTestAccount } from "../config/testAccounts.js";
import { LONGEST_DELETE_WAIT_DAYS, User } from "../contract/api.js";
import { BEING_DELETED } from "../middlewares/grownUp.js";
import Class from "../models/class.js";
import { HostedUsage, kidHash } from "../models/hostedUsage.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { answer } from "../utils/answer.js";
import { failed } from "../utils/errors.js";
import { forSelf, looksDeletable } from "./auth.js";
import { CANT_BE_DELETED, dueDate } from "./classes.js";
import { DELETION_CLAIM_MS } from "./deleteAccount.js";
import { clearSentences, forgetReviewOfGone } from "./removeKid.js";

// "Delete my account" for a student who signs in with Google
// (tasks/claude-delete-account-plan.md). A press waits 7 days, then the
// timed step (controllers/timedRemovals.ts) carries it out here, one step a
// run, so the steps are minutes apart. As for a kid or a grown-up, every
// step is safe to run again.
//
// Unlike theirs, no sentence is ever deleted while it waits to be read: it
// could hold a worry, and this student's name and email are the only way to
// reach them. So the account waits for it, for 30 days more at most; after
// that the sentence stays on the Teacher page under the stand-in author.
//
// Nothing is kept about the account. Not behind the classCodes feature:
// these students are there whether it is on or off.

type Who = { _id: Types.ObjectId; id: string; email?: string | null; role?: string | null; isAdmin?: boolean | null };
// A deletion a run has taken up. `first`: no run had taken it up before.
type Student = { _id: Types.ObjectId; id: string; claimedAt: Date; first: boolean };

const WHO = { id: 1, email: 1, role: 1, isAdmin: 1 } as const;
// Everything a deletion writes on the profile
const MARKS = { deleteAt: "", deletingSince: "", deleteNotes: "", deleteCleanedAt: "" } as const;

// Only a student who signs in with Google: not a teacher, not the site's
// owner, and nobody with a family
const canDelete = async (who: Who) => looksDeletable(who) && (await Class.exists({ owner: who._id })) === null;

const theirs = (who: { _id: Types.ObjectId; id: string }) => ({ $or: [{ GID: who.id }, { author: who._id }] });

// ---- The two presses --------------------------------------------------------

// POST /MyAccount/delete: only ever the signed-in student's own account. A
// date that is already set stays as it is.
export const deleteStudentAccount = async (req: Request, res: Response) => {
  try {
    const me = await Profile.findOne({ id: req.userId }, { ...WHO, deletingSince: 1 }).lean();
    if (!me || !(await canDelete(me))) return res.status(403).json({ message: CANT_BE_DELETED });
    if (me.deletingSince) return res.status(403).json({ message: BEING_DELETED });
    await Profile.updateOne(
      { _id: me._id, role: "googleStudent", isAdmin: { $ne: true }, deleteAt: { $exists: false }, deletingSince: { $exists: false } },
      { $set: { deleteAt: dueDate(req) } }
    );
    answer(res, 200, User, forSelf(await Profile.findById(me._id).orFail()));
  } catch (error) {
    failed(res, error);
  }
};

// POST /MyAccount/keep: not after all. It works until a run has taken the
// deletion up, whatever the date says.
export const keepStudentAccount = async (req: Request, res: Response) => {
  try {
    const kept = await Profile.findOneAndUpdate(
      { id: req.userId, role: "googleStudent", isAdmin: { $ne: true }, deletingSince: { $exists: false } },
      { $unset: { deleteAt: "" } },
      { returnDocument: "after" }
    );
    if (kept) return answer(res, 200, User, forSelf(kept));
    const taken = await Profile.exists({ id: req.userId, role: "googleStudent", deletingSince: { $exists: true } });
    return res.status(403).json({ message: taken ? BEING_DELETED : CANT_BE_DELETED });
  } catch (error) {
    failed(res, error);
  }
};

// ---- The timed step ---------------------------------------------------------

const longestWaitBefore = (now: Date) => new Date(now.getTime() - LONGEST_DELETE_WAIT_DAYS * 24 * 60 * 60 * 1000);

// Whether an account whose date has passed waits for a sentence: one still
// to be decided, or one Scribbles decided and marked "Have a look" that no
// teacher has seen. A test account never waits: nobody decides its
// sentences.
const isHeld = async (who: { _id: Types.ObjectId; id: string; deleteAt?: Date | null; deletingSince?: Date | null }, now: Date) =>
  !who.deletingSince &&
  !isTestAccount(who.id) &&
  !!who.deleteAt &&
  who.deleteAt > longestWaitBefore(now) &&
  (await Sentence.exists({
    $and: [theirs(who), { $or: [{ approved: { $ne: true }, toRedo: { $ne: true } }, { "teacherMark.kind": "look" }] }],
  })) !== null;

// How many accounts due before `due` only wait for a sentence, so the log
// doesn't call them late
export const heldStudents = async (due: Date, now: Date) => {
  const waiting = await Profile.find(
    { role: "googleStudent", deleteAt: { $lte: due, $gt: longestWaitBefore(now) }, deletingSince: { $exists: false } },
    { id: 1, deleteAt: 1 }
  ).lean();
  let held = 0;
  for (const who of waiting) if (await isHeld(who, now)) held++;
  return held;
};

// Take up one deletion that is due and isn't held. For anyone who can't be
// deleted this way (they became a teacher, say) every mark is cleared and
// nothing else changes ("refused" counts those). Taking it up ends the
// student's sign-ins in the same write.
//
// For the timed step: `seen` is the same list for a whole run, so nobody is
// looked at twice in it, and `stop` is asked before each one.
type Claiming = { seen?: Types.ObjectId[]; stop?: () => boolean };
export const claimDueStudent = async (now = new Date(), { seen = [], stop }: Claiming = {}): Promise<{ account: Student | null; refused: number }> => {
  const free = { $or: [{ deletingSince: { $exists: false } }, { deletingSince: { $lt: new Date(now.getTime() - DELETION_CLAIM_MS) } }] };
  let refused = 0;
  for (;;) {
    if (stop?.()) return { account: null, refused };
    const due = await Profile.findOne(
      { _id: { $nin: seen }, role: "googleStudent", deleteAt: { $lte: now }, ...free },
      { ...WHO, deleteAt: 1, deletingSince: 1 }
    ).lean();
    if (!due) return { account: null, refused };
    seen.push(due._id);
    if (!(await canDelete(due))) {
      await Profile.updateOne({ _id: due._id }, { $unset: MARKS });
      refused++;
      continue;
    }
    if (await isHeld(due, now)) continue;
    const was = await Profile.findOneAndUpdate(
      { _id: due._id, role: "googleStudent", isAdmin: { $ne: true }, deleteAt: { $lte: now }, ...free },
      // (The date moves to now the first time, so a wait for a sentence
      // isn't counted as this being late)
      { $set: { deletingSince: now, ...(due.deletingSince ? {} : { deleteAt: now }) }, $inc: { tokenVersion: 1 } },
      { returnDocument: "before", projection: { id: 1, deletingSince: 1 } }
    ).lean();
    // (Another run took it, or they pressed "Keep": look for the next one)
    if (was) return { account: { _id: was._id, id: was.id, claimedAt: now, first: !was.deletingSince }, refused };
  }
};

// Carry out one step of a deletion that claimDueStudent took up. "done": the
// account is gone. "waiting": a later run goes on. "left": not this run's.
//
// 1. The run that first takes it up only signs the student out (the claim):
//    a save or a like already past the door may land in the next moments.
// 2. Their sentences, the reviewer's records, their likes and their
//    helper-use counts go. The sentences' ids are noted on the profile
//    first. The mark that this is done is written last.
// 3. The same again, for what landed late (a reviewer's answer, found by
//    the noted ids). Then the profile, only once no sentence is theirs: a
//    page that shows a sentence needs its author.
export const carryOutStudent = async (account: Student, now = new Date()): Promise<"done" | "waiting" | "left"> => {
  const mine = { _id: account._id, role: "googleStudent" as const, isAdmin: { $ne: true }, deletingSince: account.claimedAt };
  const profile = await Profile.findOne(mine, { ...WHO, deleteCleanedAt: 1 }).lean();
  if (!profile) return "left";
  if (!(await canDelete(profile))) {
    await Profile.updateOne(mine, { $unset: MARKS });
    return "left";
  }
  if (account.first) return "waiting";

  await clearSentences(account, {
    note: async (sentences) => {
      const noted = await Profile.updateOne(mine, { $addToSet: { deleteNotes: { $each: sentences } } });
      // Not this run's any more: nothing goes that isn't written down
      if (noted.matchedCount === 0) throw new Error("A newer run has taken this deletion up");
    },
    keep: "waiting",
  });
  // (Read after the clean-up, which may have added to them)
  const noted = await Profile.findOne(mine, { deleteNotes: 1 }).lean();
  if (!noted) return "left";
  await forgetReviewOfGone(noted.deleteNotes ?? []);
  await HostedUsage.deleteMany({ kid: kidHash(account.id) });
  if (!profile.deleteCleanedAt) {
    await Profile.updateOne(mine, { $set: { deleteCleanedAt: now } });
    return "waiting";
  }

  if (await Sentence.exists(theirs(account))) return "waiting";
  const { deletedCount } = await Profile.deleteOne(mine);
  return deletedCount === 0 ? "left" : "done";
};
