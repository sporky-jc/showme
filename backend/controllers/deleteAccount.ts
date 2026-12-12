import { Types } from "mongoose";
import { isTestAccount } from "../config/testAccounts.js";
import { isOwnerEmail } from "../middlewares/owner.js";
import Class from "../models/class.js";
import DeletedAccount, { hashOfAccount } from "../models/deletedAccount.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { carryOutKid, claimKidOf } from "./removeKid.js";

// "Delete my account" (spec/SPEC-family-sign-up.md, "Remove"): a grown-up's
// press waits 7 days, then a timed step carries it out here. Every kid of
// theirs is removed as a removed kid is (controllers/removeKid.ts), then
// their family and their profile go. Only a scrambled copy of their Google
// account id is kept, for 30 days, so the account can't sign up again in
// that time (models/deletedAccount.ts).
//
// Like a kid's removal, every step is safe to run again, and a deletion
// that can't finish in one run is taken up again by a later one.

// How long a run has before another takes the deletion up again. Under the
// 5 minutes between runs of the timed step, so a deletion that waits on its
// kids' last sweep goes on with the next run.
export const DELETION_CLAIM_MS = 4 * 60 * 1000;

// A deletion a run has taken up. `first`: no run had taken it up before.
type Account = { _id: Types.ObjectId; id: string; claimedAt: Date; first: boolean };

// Who can never be deleted this way: a teacher, the site's owner (also told
// by a family that isn't their one main family: only the owner has those,
// one for each home they look after), or a grown-up with sentences of their
// own (deleting their profile would leave those with no author)
export const cantBeDeleted = async (account: { _id: Types.ObjectId; id: string; email?: string | null; isAdmin?: boolean | null }) =>
  account.isAdmin === true ||
  (!isTestAccount(account.id) && isOwnerEmail(account.email ?? undefined)) ||
  (await Class.exists({ owner: account._id, main: { $ne: true } })) !== null ||
  (await Sentence.exists({ $or: [{ GID: account.id }, { author: account._id }] })) !== null;

// Take up one deletion that is due. Only ever a grown-up who may be deleted:
// for anyone else the date is cleared, so My kids stops showing a wait, and
// nothing else about them changes ("refused" counts those, for the log).
// Taking it up ends the grown-up's sign-ins in the same write.
export const claimDueAccount = async (now = new Date()): Promise<{ account: Account | null; refused: number }> => {
  const free = { $or: [{ deletingSince: { $exists: false } }, { deletingSince: { $lt: new Date(now.getTime() - DELETION_CLAIM_MS) } }] };
  let refused = 0;
  // Nobody is looked at twice in one call, so it always ends
  const seen: Types.ObjectId[] = [];
  for (;;) {
    const due = await Profile.findOne(
      { _id: { $nin: seen }, role: "grownUp", deleteAt: { $lte: now }, ...free },
      { id: 1, email: 1, isAdmin: 1 }
    ).lean();
    if (!due) return { account: null, refused };
    seen.push(due._id);
    if (await cantBeDeleted(due)) {
      await Profile.updateOne({ _id: due._id }, { $unset: { deleteAt: "", deletingSince: "" } });
      refused++;
      continue;
    }
    // (The profile as it was before this write says whether this is the
    // first time the deletion is taken up)
    const was = await Profile.findOneAndUpdate(
      { _id: due._id, role: "grownUp", isAdmin: { $ne: true }, deleteAt: { $lte: now }, ...free },
      { $set: { deletingSince: now }, $inc: { tokenVersion: 1 } },
      { returnDocument: "before", projection: { id: 1, deletingSince: 1 } }
    ).lean();
    // (Another run took it first: look for the next one)
    if (was) return { account: { _id: was._id, id: was.id, claimedAt: now, first: !was.deletingSince }, refused };
  }
};

const noLikesOf = (profile: Types.ObjectId) => Sentence.updateMany({ likedBy: profile }, { $pull: { likedBy: profile } });

// The grown-up's families that are empty and have nothing left to finish
// are deleted. Whether every family of theirs is gone.
const deleteEmptyFamilies = async (owner: Types.ObjectId) => {
  for (const family of await Class.find({ owner }, { _id: 1 }).lean()) {
    if (await Profile.exists({ classId: family._id })) continue;
    await Class.deleteOne({ _id: family._id, owner, $or: [{ toFinish: { $exists: false } }, { toFinish: { $size: 0 } }] });
  }
  return (await Class.exists({ owner })) === null;
};

// Carry out a deletion that claimDueAccount took up. Safe to run again.
// "done": the account is gone. "waiting": a later run goes on. "left": not
// this run's to delete.
//
// It always takes two runs or more. The run that first takes a deletion up
// only signs the grown-up out (the claim) and removes their kids: a request
// of theirs that was already past the door (a new kid, a new family, a
// like) may still land in the next moments. The families and the profile
// go on a later run, minutes after, when nothing of theirs can still be
// under way and each kid's last sweep is done.
export const carryOutAccount = async (account: Account, clock = () => new Date()): Promise<"done" | "waiting" | "left"> => {
  const mine = { _id: account._id, role: "grownUp" as const, isAdmin: { $ne: true }, deletingSince: account.claimedAt };
  const profile = await Profile.findOne(mine, { id: 1, email: 1, isAdmin: 1 }).lean();
  if (!profile) return "left";
  // Checked again: a teacher's flag or a sentence may be newer than the
  // claim. (Kids an earlier run began on are still removed: each is a due
  // removal of their own by then, claimKidOf.)
  if (await cantBeDeleted(profile)) {
    await Profile.updateOne(mine, { $unset: { deleteAt: "", deletingSince: "" } });
    return "left";
  }

  // 1. Every kid of every family of theirs, as a removed kid
  for (const family of await Class.find({ owner: account._id }, { _id: 1 }).lean()) {
    for (const kid of await Profile.find({ classId: family._id, role: "kid" }, { _id: 1 }).lean()) {
      const claimed = await claimKidOf(family._id, kid._id, clock());
      if (claimed) await carryOutKid(claimed, clock);
    }
  }
  if (account.first) return "waiting";
  // 2. Each family, once no profile belongs to it and its "to finish" list
  //    is empty (the last sweep empties it on a later run)
  if (!(await deleteEmptyFamilies(account._id))) return "waiting";

  // 3. The likes they gave
  await noLikesOf(account._id);
  // 4. The 30-day record: a scrambled copy of the Google account id, and
  //    nothing else. (Never for a test account: it doesn't sign up.)
  if (!isTestAccount(account.id)) {
    // (Its date is written again if a run stopped here before: the 30 days
    // count from the run that finishes)
    await DeletedAccount.updateOne({ idHash: hashOfAccount(account.id) }, { $set: { at: clock() } }, { upsert: true });
  }
  // 5. The profile, under this run's own claim
  const { deletedCount } = await Profile.deleteOne(mine);
  if (deletedCount === 0) return "left";
  // 6. Once more, as a spare
  await noLikesOf(account._id);
  await deleteEmptyFamilies(account._id);
  return "done";
};
