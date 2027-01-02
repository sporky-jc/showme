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
import { checkRules, heldForWorry } from "../reviewer/rules.js";
import { Sentence } from "../models/sentences.js";
import { endStartCodes } from "./classes.js";
import { worryingAmong } from "./routes.js";

// Removing a kid (spec/SPEC-family-sign-up.md, "Remove"): a grown-up's
// "Remove" waits 7 days, then a timed step carries it out here. The kid's
// sign-ins end, and their profile, their sentences, the reviewer's records
// of those sentences and the likes they gave are deleted, which frees a
// place in the family. One thing stays: a waiting sentence held as worrying, or
// one Scribbles cleared that no teacher has seen,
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

// A removal a run has taken up: the kid's two ids, their family, and when
// this run took it up (its claim)
type Kid = { _id: Types.ObjectId; id: string; classId: Types.ObjectId; claimedAt: Date };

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
  return kid?.classId ? { _id: kid._id, id: kid.id, classId: kid.classId, claimedAt: now } : null;
};

// Take up the removal of one kid of a family whatever their date, for a
// grown-up's deleted account (controllers/deleteAccount.ts). It takes the
// removal over from any run that had it: only the newest claim deletes the
// profile (carryOutKid).
export const claimKidOf = async (family: Types.ObjectId, kid: Types.ObjectId, now = new Date()): Promise<Kid | null> => {
  const claimed = await Profile.findOneAndUpdate(
    { _id: kid, role: "kid", classId: family },
    // Due now, too: if the account's deletion is called off after this, the
    // kid's removal still finishes by itself (claimDueKid)
    { $set: { removingSince: now }, $min: { removeAt: now } },
    { returnDocument: "after", projection: { id: 1 } }
  ).lean();
  return claimed ? { _id: claimed._id, id: claimed.id, classId: family, claimedAt: now } : null;
};

type Ids = Pick<Kid, "_id" | "id">;
// `note`: writes down the ids of sentences about to be deleted, so a
// reviewer's record that lands late can still be found.
// `keep`: which waiting sentences move to the stand-in author: a kid's
// worrying ones, or all of them (a student who signs in with Google,
// controllers/deleteStudent.ts).
type How = { note: (sentences: Types.ObjectId[]) => Promise<void>; keep: "worrying" | "waiting" };

// A kid's are noted on the family's "to finish" entry
const clearKid = (kid: Ids & Pick<Kid, "classId">) =>
  clearSentences(kid, {
    note: async (sentences) =>
      void (await Class.updateOne({ _id: kid.classId, "toFinish.id": kid.id }, { $addToSet: { "toFinish.$.sentences": { $each: sentences } } })),
    keep: "worrying",
  });

// Everything of the kid's that hangs on a sentence, by the kid's two ids
// (so it also works once the profile is gone):
// - a waiting sentence held as worrying moves to the stand-in author, and so
//   does one Scribbles cleared that no teacher has seen: back to waiting, in
//   Check in, and never read again (tasks/second-look-plan.md);
// - every other sentence goes, with the reviewer's records of it;
// - the kid's likes come off every sentence.
// The ids of sentences about to be deleted are noted first.
export const clearSentences = async (kid: Ids, { note, keep }: How) => {
  const theirs = { $or: [{ GID: kid.id }, { author: kid._id }] };
  const read = await Sentence.find(theirs, { _id: 1, tell: 1, show: 1, approved: 1, toRedo: 1, teacherMark: 1 }).lean<
    { _id: Types.ObjectId; tell: string; show: string; approved?: boolean; toRedo?: boolean; teacherMark?: { kind?: string } }[]
  >();
  const waiting = read.filter((sentence) => !sentence.approved && !sentence.toRedo);
  const unseen = new Set(read.filter((sentence) => sentence.teacherMark?.kind === "look").map((sentence) => String(sentence._id)));
  const kept = new Set<string>();
  // A test kid's sentence is never kept: under the stand-in it would land in
  // the real teachers' queue, where the test teacher can't see it
  const test = isTestAccount(kid.id);
  if (!test && (waiting.length > 0 || unseen.size > 0)) {
    // Worrying by either source, whichever the Teacher page shows now, or by
    // its words alone, cleared or not
    const ids =
      keep === "waiting"
        ? waiting.map((sentence) => String(sentence._id))
        : [
            ...(await worryingAmong(waiting, true)),
            ...(await worryingAmong(waiting, false)),
            ...waiting.filter((sentence) => heldForWorry(checkRules(sentence.tell, sentence.show))).map((sentence) => String(sentence._id)),
          ];
    for (const id of [...ids, ...unseen]) kept.add(id);
    const standIn = kept.size > 0 ? await removedKid() : null;
    for (const sentence of read.filter((one) => kept.has(String(one._id)))) {
      const look = unseen.has(String(sentence._id));
      // One write: the author and the id together, and only if it is still
      // waiting with the same words. The day key goes (not set to nothing:
      // the one-a-day index would count that). Nothing else changes, so the
      // reviewer has no reason to read it again. (A very old one may have no
      // marks: it gets them here, or the Teacher page wouldn't list it.)
      const move = await Sentence.collection.updateOne(
        { _id: sentence._id, ...theirs, show: sentence.show, ...(look ? { "teacherMark.kind": "look" } : { approved: { $ne: true }, toRedo: { $ne: true } }) },
        {
          $set: { author: standIn!._id, GID: REMOVED_KID_ID, approved: false, toRedo: false, ...(look ? { "teacherMark.kind": "worry" } : {}) },
          // (A decision goes with everything it set, as when a teacher takes
          // one back: routes.ts, undoDecision)
          $unset: { dayKey: "", ...(look ? { tip: "", decidedAt: "", decidedBy: "", stuck: "", senseTags: "", taggedShow: "" } : {}) },
          ...(look ? { $addToSet: { undoneHashes: hashShow(String(sentence.show ?? "")) } } : {}),
        }
      );
      // (It changed since it was read: the next pass judges it afresh)
      if (move.matchedCount === 0) continue;
      // Records about its older words go; those for these words stay
      await ReviewSuggestion.deleteMany({ sentence: sentence._id, show: { $ne: sentence.show } });
      await ReviewDecision.deleteMany({ sentence: sentence._id });
      await ReviewLine.deleteMany({ sentence: sentence._id, showHash: { $ne: hashShow(String(sentence.show ?? "")) } });
    }
  }

  const rest = read.filter((sentence) => !kept.has(String(sentence._id))).map((sentence) => sentence._id);
  if (rest.length > 0) {
    await note(rest);
    // Each goes only as it was read: decided, or waiting and not worrying.
    // One that has changed since (a teacher took a decision back, say) is
    // left for the next pass to judge afresh, with its records.
    await Sentence.deleteMany({
      _id: { $in: rest },
      ...(test ? {} : { "teacherMark.kind": { $ne: "look" } }),
      $and: [theirs, { $or: [{ approved: true }, { toRedo: true }, { _id: { $in: waiting.filter((sentence) => !kept.has(String(sentence._id))).map((sentence) => sentence._id) } }] }],
    });
    await forgetReviewOfGone(rest);
  }

  await Sentence.updateMany({ likedBy: kid._id }, { $pull: { likedBy: kid._id } });
};

// The reviewer's records of those of these sentences that are gone
export const forgetReviewOfGone = async (sentences: Types.ObjectId[]) => {
  if (sentences.length === 0) return;
  const still = new Set((await Sentence.find({ _id: { $in: sentences } }, { _id: 1 }).lean()).map((sentence) => String(sentence._id)));
  for (const sentence of sentences) if (!still.has(String(sentence))) await forgetReviewOf(sentence);
};

// Carry out a removal that claimDueKid took up. Safe to run again. `clock`
// tells the time (tests set it).
export const carryOutKid = async (kid: Kid, clock = () => new Date()) => {
  const profile = await Profile.findOne({ _id: kid._id }, { role: 1, classId: 1, removingSince: 1 }).lean();
  // The profile is gone: the place has been freed (freeing it again would
  // lose count), and what is left is the sweep alone
  if (!profile) return clearKid(kid);
  // Only ever a kid in this family, under this run's own claim. Anyone
  // else is left exactly as they are: a Google student, a grown-up, a kid
  // nobody is removing, or one a newer run has taken up.
  const mine = { _id: kid._id, role: "kid" as const, classId: kid.classId, removingSince: kid.claimedAt };
  if (profile.role !== "kid" || String(profile.classId) !== String(kid.classId) || profile.removingSince?.getTime() !== kid.claimedAt.getTime()) {
    return;
  }

  // 1. The family's start codes first: one used in between could
  //    otherwise add a device after the list below is emptied
  await endStartCodes(kid.classId);
  // 2. Every way in ends at once: no secret words, no device, no session
  await Profile.updateOne(mine, { $unset: { secret: "" }, $set: { devices: [] }, $inc: { tokenVersion: 1 } });

  // 3. The place is free, once: the kid goes on the family's "to finish"
  //    list and the count drops in one write, which does nothing when the
  //    kid is already listed. The count never drops below 0. (A family from
  //    before counts gets its count first, as when a kid is added.)
  const counted = await Profile.countDocuments({ classId: kid.classId });
  await Class.updateOne({ _id: kid.classId, kidCount: { $exists: false } }, { $set: { kidCount: counted } });
  await Class.updateOne(
    { _id: kid.classId, "toFinish.id": { $ne: kid.id } },
    [
      {
        $set: {
          toFinish: {
            $concatArrays: [{ $ifNull: ["$toFinish", []] }, [{ $literal: { profile: kid._id, id: kid.id, at: clock(), sentences: [] } }]],
          },
          kidCount: { $max: [0, { $subtract: [{ $ifNull: ["$kidCount", 0] }, 1] }] },
        },
      },
    ],
    { updatePipeline: true }
  );
  // The kid must be listed before anything is deleted: the list is how a
  // later run finishes what lands late. (No family, no removal: nothing
  // deletes a family while a profile belongs to it.)
  if (!(await Class.exists({ _id: kid.classId, "toFinish.id": kid.id }))) return;

  // 4. Their sentences, the reviewer's records and their likes
  await clearKid(kid);
  // 5. Their count of hosted helper use (it holds a scrambled id)
  await HostedUsage.deleteMany({ kid: kidHash(kid.id) });
  // 6. The profile, under this run's own claim, and the time it went: the
  //    last sweep waits a minute from then. If a newer run has taken the
  //    removal up, this one stops here.
  await Class.updateOne({ _id: kid.classId, "toFinish.id": kid.id }, { $set: { "toFinish.$.at": clock() } });
  const { deletedCount } = await Profile.deleteOne(mine);
  if (deletedCount === 0 && (await Profile.exists({ _id: kid._id }))) return;
  // 7. Once more: a save or a like that was already under way when the kid
  //    was signed out may have landed since step 4. finishRemovals does it
  //    a last time on a later run.
  await clearKid(kid);
};

// The last sweep for every removed kid still on a family's "to finish"
// list whose profile is gone (one whose profile is still there has a
// removal under way, which claimDueKid takes up again): their sentences
// and likes once more, any reviewer's record that landed late, then off
// the list. How many it finished.
//
// For the timed step: `stop` is asked before each one (none is started once
// it says so), and a fault in one is handed to `onFault` and the rest go on
// (without `onFault` the fault is thrown).
type OneByOne = { stop?: () => boolean; onFault?: () => void };
export const finishRemovals = async (now = new Date(), { stop, onFault }: OneByOne = {}) => {
  const before = new Date(now.getTime() - LAST_SWEEP_AFTER_MS);
  const families = await Class.find({ toFinish: { $elemMatch: { at: { $lte: before } } } }, { toFinish: 1 }).lean();
  let finished = 0;
  for (const family of families) {
    for (const entry of family.toFinish ?? []) {
      if (entry.at > before) continue;
      if (stop?.()) return finished;
      try {
        if (await Profile.exists({ _id: entry.profile })) continue;
        const kid = { _id: entry.profile, id: entry.id, classId: family._id };
        await clearKid(kid);
        // One that changed as it was read is left for the next sweep, so the
        // kid stays on the list: once off it, nothing would clear it, and a
        // page that shows a sentence needs its author
        if (await Sentence.exists({ $or: [{ GID: kid.id }, { author: kid._id }] })) continue;
        // Read again: the sweep above may have added to it
        const listed = await Class.findOne({ _id: family._id }, { toFinish: 1 }).lean();
        await forgetReviewOfGone(listed?.toFinish?.find((e) => e.id === entry.id)?.sentences ?? []);
        await HostedUsage.deleteMany({ kid: kidHash(entry.id) });
        await Class.updateOne({ _id: family._id }, { $pull: { toFinish: { id: entry.id } } });
        finished++;
      } catch (error) {
        if (!onFault) throw error;
        onFault();
      }
    }
  }
  return finished;
};

// A stand-in's sentence that is no longer waiting has been decided
// (PATCH /Admin marks it, then deletes it): finish any such delete that
// stopped halfway. How many it deleted.
export const sweepStandIn = async ({ stop, onFault }: OneByOne = {}) => {
  const decided = await Sentence.find({ GID: REMOVED_KID_ID, $or: [{ approved: true }, { toRedo: true }] }, { _id: 1 }).lean();
  let swept = 0;
  for (const sentence of decided) {
    if (stop?.()) return swept;
    try {
      await forgetReviewOf(sentence._id);
      await Sentence.deleteOne({ _id: sentence._id, GID: REMOVED_KID_ID });
      swept++;
    } catch (error) {
      if (!onFault) throw error;
      onFault();
    }
  }
  return swept;
};
