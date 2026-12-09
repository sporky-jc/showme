import { Types } from "mongoose";
import { isTestAccount } from "../config/testAccounts.js";
import Class from "../models/class.js";
import { HostedUsage, kidHash } from "../models/hostedUsage.js";
import Profile from "../models/profile.js";
import { REMOVED_KID_ID, removedKid } from "../models/removedKid.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { hashShow, ReviewLine } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { forgetReviewOf } from "../models/sentenceWrites.js";
import { Sentence } from "../models/sentences.js";
import { endFamilyNumber } from "./classes.js";
import { worryingAmong } from "./routes.js";

// Removing a kid (spec/SPEC-family-sign-up.md, "Remove"): a grown-up's
// "Remove" waits 7 days, then a timed step carries it out here. The kid's
// sign-ins end, and their profile, their sentences, the reviewer's records
// of those sentences and the likes they gave are deleted, which frees a
// place in the family. One thing stays: a waiting sentence held as worrying
// moves to the stand-in author (models/removedKid.ts) until a teacher has
// decided it.
//
// The database has no transactions here, so every step is safe to run
// again, and a run that stops anywhere is finished by a later one.

// How long a run has to finish a removal it took up, before another run
// takes it up again
export const REMOVAL_CLAIM_MS = 15 * 60 * 1000;
// How long after a kid's profile is gone the last sweep waits: a save or a
// like that was already under way has landed by then
export const LAST_SWEEP_AFTER_MS = 60 * 1000;

type Kid = { _id: Types.ObjectId; id: string; classId: Types.ObjectId };

// Take up one removal that is due: one write, so two runs can't both take
// it. Only ever a kid in a family: a Google student, a grown-up or the
// stand-in can't be removed this way, whatever date they hold. A removal
// taken up over 15 minutes ago and not finished is taken up again.
export const claimDueKid = async (now = new Date()): Promise<Kid | null> => {
  const kid = await Profile.findOneAndUpdate(
    {
      role: "kid",
      classId: { $type: "objectId" },
      removeAt: { $lte: now },
      $or: [{ removingSince: { $exists: false } }, { removingSince: { $lt: new Date(now.getTime() - REMOVAL_CLAIM_MS) } }],
    },
    { $set: { removingSince: now } },
    { returnDocument: "after", projection: { id: 1, classId: 1 } }
  ).lean();
  return kid?.classId ? { _id: kid._id, id: kid.id, classId: kid.classId } : null;
};

// Everything of the kid's that hangs on a sentence, by the kid's two ids
// (so it also works once the profile is gone):
// - a waiting sentence held as worrying moves to the stand-in author;
// - every other sentence goes, with the reviewer's records of it;
// - the kid's likes come off every sentence.
// The ids of deleted sentences are noted on the family's "to finish" entry
// first, so a reviewer's record that lands late can still be found.
const clearSentences = async (kid: Kid) => {
  const theirs = { $or: [{ GID: kid.id }, { author: kid._id }] };
  // A test kid's sentence is never kept: under the stand-in it would land in
  // the real teachers' queue, where the test teacher can't see it
  if (!isTestAccount(kid.id)) {
    const waiting = await Sentence.find({ ...theirs, approved: false, toRedo: false }, { _id: 1, tell: 1, show: 1 }).lean<
      { _id: Types.ObjectId; tell: string; show: string }[]
    >();
    // Worrying by either source, whichever the Teacher page shows now
    const worrying = new Set([...(await worryingAmong(waiting, true)), ...(await worryingAmong(waiting, false))]);
    for (const sentence of waiting.filter((s) => worrying.has(String(s._id)))) {
      const standIn = await removedKid();
      // One write: the author and the id together, and only if it is still
      // waiting with the same words. The day key goes (not set to nothing:
      // the one-a-day index would count that). Nothing else changes, so the
      // reviewer has no reason to read it again.
      const moved = await Sentence.collection.updateOne(
        { _id: sentence._id, ...theirs, approved: false, toRedo: false, show: sentence.show },
        { $set: { author: standIn._id, GID: REMOVED_KID_ID }, $unset: { dayKey: "" } }
      );
      if (moved.matchedCount === 0) continue;
      // Records about its older words go; those for these words stay
      await ReviewSuggestion.deleteMany({ sentence: sentence._id, show: { $ne: sentence.show } });
      await ReviewDecision.deleteMany({ sentence: sentence._id });
      await ReviewLine.deleteMany({ sentence: sentence._id, showHash: { $ne: hashShow(sentence.show) } });
    }
  }

  const rest = (await Sentence.find(theirs, { _id: 1 }).lean()).map((sentence) => sentence._id);
  if (rest.length > 0) {
    await Class.updateOne({ _id: kid.classId, "toFinish.id": kid.id }, { $addToSet: { "toFinish.$.sentences": { $each: rest } } });
    for (const sentence of rest) await forgetReviewOf(sentence);
    // (Never one that has just moved to the stand-in)
    await Sentence.deleteMany({ _id: { $in: rest }, ...theirs });
  }

  await Sentence.updateMany({ likedBy: kid._id }, { $pull: { likedBy: kid._id } });
};

// Carry out a removal that claimDueKid took up. Safe to run again.
export const carryOutKid = async (kid: Kid, now = new Date()) => {
  // Only while the profile is there and taken up. Once it is gone the place
  // has been freed: freeing it again would lose count. What is left then is
  // the sweep alone.
  if (!(await Profile.exists({ _id: kid._id, role: "kid", classId: kid.classId, removingSince: { $exists: true } }))) {
    return clearSentences(kid);
  }
  // 1. The family's number first: one used in between could otherwise add
  //    a device after the list below is emptied
  await endFamilyNumber(kid.classId);
  // 2. Every way in ends at once: no secret words, no device, no session
  await Profile.updateOne({ _id: kid._id, role: "kid" }, { $unset: { secret: "" }, $set: { devices: [] }, $inc: { tokenVersion: 1 } });

  // 3. The place is free, once: the kid goes on the family's "to finish"
  //    list and the count drops in one write, which does nothing when the
  //    kid is already listed. The count never drops below 0. (A family from
  //    before counts gets its count first, as when a kid is added.)
  const counted = await Profile.countDocuments({ classId: kid.classId });
  await Class.updateOne({ _id: kid.classId, kidCount: { $exists: false } }, { $set: { kidCount: counted } });
  await Class.collection.updateOne({ _id: kid.classId, "toFinish.id": { $ne: kid.id } }, [
    {
      $set: {
        toFinish: {
          $concatArrays: [{ $ifNull: ["$toFinish", []] }, [{ $literal: { profile: kid._id, id: kid.id, at: now, sentences: [] } }]],
        },
        kidCount: { $max: [0, { $subtract: [{ $ifNull: ["$kidCount", 0] }, 1] }] },
      },
    },
  ]);

  // 4. Their sentences, the reviewer's records and their likes
  await clearSentences(kid);
  // 5. Their count of hosted helper use (it holds a scrambled id)
  await HostedUsage.deleteMany({ kid: kidHash(kid.id) });
  // 6. The profile
  await Profile.deleteOne({ _id: kid._id, role: "kid" });
  // 7. Once more: a save or a like that was already under way when the kid
  //    was signed out may have landed since step 4. finishRemovals does it
  //    a last time on a later run.
  await clearSentences(kid);
};

// The last sweep for every removed kid still on a family's "to finish"
// list whose profile is gone (one whose profile is still there has a
// removal under way, which claimDueKid takes up again): their sentences
// and likes once more, any reviewer's record that landed late, then off
// the list. How many it finished.
export const finishRemovals = async (now = new Date()) => {
  const before = new Date(now.getTime() - LAST_SWEEP_AFTER_MS);
  const families = await Class.find({ toFinish: { $elemMatch: { at: { $lte: before } } } }, { toFinish: 1 }).lean();
  let finished = 0;
  for (const family of families) {
    for (const entry of family.toFinish ?? []) {
      if (entry.at > before) continue;
      if (await Profile.exists({ _id: entry.profile })) continue;
      const kid = { _id: entry.profile, id: entry.id, classId: family._id };
      await clearSentences(kid);
      // Read again: the sweep above may have added to it
      const listed = await Class.findOne({ _id: family._id }, { toFinish: 1 }).lean();
      for (const sentence of listed?.toFinish?.find((e) => e.id === entry.id)?.sentences ?? []) await forgetReviewOf(sentence);
      await HostedUsage.deleteMany({ kid: kidHash(entry.id) });
      await Class.updateOne({ _id: family._id }, { $pull: { toFinish: { id: entry.id } } });
      finished++;
    }
  }
  return finished;
};

// A stand-in's sentence that is no longer waiting has been decided
// (PATCH /Admin marks it, then deletes it): finish any such delete that
// stopped halfway. How many it deleted.
export const sweepStandIn = async () => {
  const decided = await Sentence.find({ GID: REMOVED_KID_ID, $or: [{ approved: true }, { toRedo: true }] }, { _id: 1 }).lean();
  for (const sentence of decided) {
    await forgetReviewOf(sentence._id);
    await Sentence.deleteOne({ _id: sentence._id, GID: REMOVED_KID_ID });
  }
  return decided.length;
};
