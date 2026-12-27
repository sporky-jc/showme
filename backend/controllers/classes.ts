import type { Request, Response } from "express";
import type { Types } from "mongoose";
import {
  Families,
  Family,
  FamilyIdParam,
  KidIdParam,
  KidPrivateBody,
  KidSecret,
  NumberAnswer,
  NumberRequestBody,
} from "../contract/api.js";
import { newKidId } from "../config/kidAccounts.js";
import { isTestAccount } from "../config/testAccounts.js";
import Class, { MAX_KIDS, MAX_KIDS_OWNER } from "../models/class.js";
import { MAX_DEVICE_KIDS } from "../config/session.js";
import { isPaused } from "./kidLogin.js";
import { cantBeDeleted } from "./deleteAccount.js";
import { isStagingServer } from "./testLogin.js";
import { BEING_DELETED } from "../middlewares/grownUp.js";
import Profile from "../models/profile.js";
import { isOwnerEmail } from "../middlewares/owner.js";
import { answer } from "../utils/answer.js";
import { failed, firstProblem } from "../utils/errors.js";
import { newClassCode, newPickedName, newSecret } from "../utils/kidWords.js";
import { newNumber, numberHash, numberState, numberUntil } from "../utils/familyNumber.js";

// My kids (spec/SPEC-family-sign-up.md), for a grown-up (middlewares/
// grownUp.ts): their family, adding a kid, and looking up a kid's secret
// words or making new ones. The server makes every code, name and secret:
// nothing a kid is known by is ever typed in. Every route only reaches the
// signed-in grown-up's own families and their kids.

const NO_FAMILY = "No family of yours has that id";
const NO_KID = "No kid of yours has that id";
// (A 409's line has no period at its end: the page adds it)
export const BEING_REMOVED = "This kid is being removed";
// Part of each write to a kid from My kids too, so one that read the kid
// just before the removal was taken up changes nothing after
const notBeingRemoved = { removingSince: { $exists: false } };

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

// The signed-in grown-up (the grownUp middleware has already found that
// there is one). The site's owner is the one whose families hold more kids.
export const me = async (req: Request) => {
  const profile = await Profile.findOne({ id: req.userId }, { email: 1 }).lean();
  if (!profile) throw new Error("The signed-in profile is gone");
  const owner = !isTestAccount(req.userId) && isOwnerEmail(profile.email ?? undefined);
  return { _id: profile._id, mostKids: owner ? MAX_KIDS_OWNER : MAX_KIDS };
};

// The grown-up's families, oldest first. A grown-up with none gets their
// one family now. Two requests at once can't make two: the index on a
// grown-up's main family refuses the second, which then reads the first's.
// (A code another family has is refused the same way: try another.)
export const familiesOf = async (owner: Types.ObjectId) => {
  for (let attempt = 1; ; attempt++) {
    const families = await Class.find({ owner }).sort({ createdAt: 1 }).lean();
    if (families.length > 0) return families;
    try {
      await Class.create({ owner, main: true, code: newClassCode(), kidCount: 0 });
    } catch (error) {
      if (!isDuplicate(error) || attempt === 5) throw error;
    }
  }
};

// A family with its kids, oldest first, as the contract sends it
const withKids = async <
  T extends { _id: Types.ObjectId; owner: Types.ObjectId; paused?: boolean | null; number?: { until: Date; tries?: number | null } | null; numberDied?: boolean | null },
>(
  family: T
) => {
  const kids = await Profile.find({ classId: family._id }, { id: 1, firstName: 1, devices: 1, keepPrivate: 1, signedIn: 1, removeAt: 1 })
    .sort({ dateJoined: 1, _id: 1 })
    .lean();
  const owner = await Profile.findOne({ _id: family.owner }, { deleteAt: 1, saidYes: 1 }).lean();
  const saidYes = owner?.saidYes;
  const now = Date.now();
  return {
    ...family,
    number: numberState(family),
    // Only ever sent as true
    paused: family.paused === true ? true : undefined,
    // When "Delete my account" is due, if it was pressed
    deleteAt: owner?.deleteAt?.toISOString(),
    // The yes they said at sign-up, if it was saved
    saidYes: saidYes?.at && saidYes.words ? { at: saidYes.at.toISOString(), words: saidYes.words } : undefined,
    kids: kids.map((kid) => ({
      id: kid.id,
      name: kid.firstName,
      // Only devices a tap would still work on
      devices: (kid.devices ?? []).filter((device) => device.until.getTime() > now).length,
      private: kid.keepPrivate === true,
      canRename: kid.signedIn !== true,
      // When "Remove" is due, if it was pressed
      removeAt: kid.removeAt?.toISOString(),
    })),
  };
};

// The family a kid of the signed-in grown-up is in, as the contract sends it
const answerFamilyOf = async (res: Response, kid: { classId?: Types.ObjectId | null }) => {
  const family = await Class.findById(kid.classId).lean();
  if (!family) return res.status(404).json({ message: NO_FAMILY });
  answer(res, 200, Family, await withKids(family));
};

// One of the signed-in grown-up's kids, by the id in the address
export const myKid = async (req: Request, res: Response) => {
  const id = KidIdParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ message: firstProblem(id.error) });
    return undefined;
  }
  const kid = await Profile.findOne({ id: id.data, role: "kid" }, { classId: 1, removingSince: 1 }).lean();
  const mine = kid?.classId && (await Class.exists({ _id: kid.classId, owner: (await me(req))._id }));
  if (!kid || !mine) {
    res.status(404).json({ message: NO_KID });
    return undefined;
  }
  // A removal under way only goes forward (controllers/removeKid.ts):
  // nothing here may give the kid new words, a new name or a way back in
  if (kid.removingSince) {
    res.status(409).json({ message: BEING_REMOVED });
    return undefined;
  }
  return kid;
};

// GET /Family: the grown-up's families (a parent has one), each with its kids
export const getFamilies = async (req: Request, res: Response) => {
  try {
    await answerMyFamilies(req, res);
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/:id/kids: a new kid with a picked name and secret words.
// Answers with the family as it is now.
export const addKid = async (req: Request, res: Response) => {
  try {
    const id = FamilyIdParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: firstProblem(id.error) });
    const { _id: owner, mostKids } = await me(req);
    const family = await Class.findOne({ _id: id.data, owner }).lean();
    if (!family) return res.status(404).json({ message: NO_FAMILY });
    // Before a place is taken, so the count of kids never drifts
    if (family.paused) return res.status(409).json({ message: "Writing is paused for now, so you can't add a kid" });

    // A family from before the count was kept gets it now, once
    if (family.kidCount === undefined || family.kidCount === null) {
      const kids = await Profile.countDocuments({ classId: family._id });
      await Class.updateOne({ _id: family._id, kidCount: { $exists: false } }, { $set: { kidCount: kids } });
    }
    // Take a place and count it in one step, so requests sent at once
    // can't get past the most a family holds
    const place = await Class.updateOne({ _id: family._id, kidCount: { $lt: mostKids } }, { $inc: { kidCount: 1 } });
    if (place.modifiedCount !== 1) {
      return res.status(409).json({ message: `A family can have ${mostKids} kids at most` });
    }

    try {
      const taken = (await Profile.find({ classId: family._id }, { firstName: 1 }).lean()).map((kid) => kid.firstName ?? "");
      const name = newPickedName(taken);
      if (!name) throw new Error("Every picked name is taken");
      // The picked name goes where a first name does, so the gallery, the
      // menu and the Teacher page show it with no changes
      await Profile.create({
        id: newKidId(isTestAccount(req.userId)),
        firstName: name,
        role: "kid",
        classId: family._id,
        secret: newSecret(),
      });
    } catch (error) {
      // No kid was made: give the place back
      await Class.updateOne({ _id: family._id }, { $inc: { kidCount: -1 } });
      throw error;
    }
    answer(res, 201, Family, await withKids(family));
  } catch (error) {
    failed(res, error);
  }
};

// GET /Family/kids/:id/secret: a kid's secret words, for "Show secret"
export const getKidSecret = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    const stored = await Profile.findById(kid._id).select("+secret").lean();
    answer(res, 200, KidSecret, { secret: stored?.secret });
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/kids/:id/secret: new secret words for a kid ("New secret").
// The old ones stop working, and so does every sign-in made with them.
// "Sign out on every device": no device knows the kid any more, and every
// session of theirs ends. Their secret words stay.
export const forgetKidDevices = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    // A live number ends too, so a lost tablet's number can't add it back
    await endFamilyNumber(kid.classId);
    await Profile.updateOne({ _id: kid._id, ...notBeingRemoved }, { $set: { devices: [] }, $inc: { tokenVersion: 1 } });
    await answerFamilyOf(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

// A family's live number and start codes stop working. "New secret", "New code", "Sign
// out on every device" and (task 17) pausing the family each end it.
export const endFamilyNumber = (familyId: unknown) => Class.updateOne({ _id: familyId }, { $unset: { number: 1, startCodes: 1 } });

// A 409's line has no period at its end: the page adds it
const NO_NUMBERS = "Writing is paused for now, so there are no numbers";

export const renewKidSecret = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    if (await isPaused(kid.classId)) {
      return res.status(409).json({ message: "Writing is paused for now, so there are no new secrets" });
    }
    const secret = newSecret();
    // The number first: one used in between could otherwise add a device
    // after the list below is emptied
    await endFamilyNumber(kid.classId);
    const saved = await Profile.updateOne({ _id: kid._id, ...notBeingRemoved }, { $set: { secret, wrongTries: 0, knownWrongTries: 0, devices: [] }, $unset: { tryAgainAt: 1, knownTryAgainAt: 1 }, $inc: { tokenVersion: 1 } });
    if (saved.matchedCount !== 1) return res.status(409).json({ message: BEING_REMOVED });
    answer(res, 200, KidSecret, { secret });
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/kids/:id/name: "Pick another name", only until the kid's
// first sign-in. After that the name is theirs: it is on their sentences.
export const renameKid = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    const taken = (await Profile.find({ classId: kid.classId }, { firstName: 1 }).lean()).map((other) => other.firstName ?? "");
    const name = newPickedName(taken);
    if (!name) throw new Error("Every picked name is taken");
    const renamed = await Profile.updateOne({ _id: kid._id, signedIn: { $ne: true }, ...notBeingRemoved }, { $set: { firstName: name } });
    if (renamed.matchedCount !== 1) {
      return res.status(409).json({ message: "This kid has signed in, so their name stays" });
    }
    await answerFamilyOf(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

// PUT /Family/kids/:id/private: "Keep this notebook private", on or off
export const setKidPrivate = async (req: Request, res: Response) => {
  try {
    const body = KidPrivateBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });
    const kid = await myKid(req, res);
    if (!kid) return;
    await Profile.updateOne({ _id: kid._id, ...notBeingRemoved }, { $set: { keepPrivate: body.data.private } });
    await answerFamilyOf(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/:id/code: "New code". Old slips stop working: the old code
// is no family's any more. Devices that know a kid go on working.
export const renewFamilyCode = async (req: Request, res: Response) => {
  try {
    const id = FamilyIdParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: firstProblem(id.error) });
    const { _id: owner } = await me(req);
    for (let attempt = 1; ; attempt++) {
      try {
        // A live number (and every start code) ends with the old code, and the warning about
        // wrong numbers goes: "New code" is what it told the grown-up to do
        const family = await Class.findOneAndUpdate(
          { _id: id.data, owner },
          { $set: { code: newClassCode(), numberDied: false }, $unset: { number: 1, startCodes: 1 } },
          { returnDocument: "after" }
        ).lean();
        if (!family) return res.status(404).json({ message: NO_FAMILY });
        return answer(res, 200, Family, await withKids(family));
      } catch (error) {
        // Another family has that code: try another
        if (!isDuplicate(error) || attempt === 5) throw error;
      }
    }
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/:id/number: "Get a number for your kid". A new number ends
// the old one, and the warning about wrong numbers goes. The number is sent
// only in this answer: the family keeps a scrambled copy.
export const makeNumber = async (req: Request, res: Response) => {
  try {
    const id = FamilyIdParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: firstProblem(id.error) });
    const body = NumberRequestBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });
    // A device knows so many kids at most
    if (body.data.kidIds.length > MAX_DEVICE_KIDS) {
      return res.status(400).json({ message: `A device can know ${MAX_DEVICE_KIDS} kids at most` });
    }
    const { _id: owner } = await me(req);
    const family = await Class.findOne({ _id: id.data, owner }).lean();
    if (!family) return res.status(404).json({ message: NO_FAMILY });
    if (family.paused) return res.status(409).json({ message: NO_NUMBERS });
    // Every kid ticked is a kid of this family
    // (and none is being removed: a number would let them back in)
    const kids = await Profile.countDocuments({ id: { $in: body.data.kidIds }, role: "kid", classId: family._id, removingSince: { $exists: false } });
    if (kids !== body.data.kidIds.length) return res.status(404).json({ message: NO_KID });

    const number = newNumber();
    const until = numberUntil();
    // Saved only if the family still isn't paused at this instant
    const saved = await Class.updateOne(
      { _id: family._id, paused: { $ne: true } },
      {
        $set: {
          number: { hash: numberHash(family._id, number), until, kind: body.data.kind, kidIds: body.data.kidIds, tries: 0 },
          numberDied: false,
        },
      }
    );
    if (saved.matchedCount !== 1) return res.status(409).json({ message: NO_NUMBERS });
    answer(res, 201, NumberAnswer, { number, until });
  } catch (error) {
    failed(res, error);
  }
};

// ---- Remove a kid, delete my account (task 18) -----------------------------
// A press only sets a date, 7 days on. Until then nothing changes for the
// kid or the grown-up, and "Keep" takes the date off again. When the date
// has passed, the timed step takes the removal or deletion up
// (controllers/timedRemovals.ts), and from then it only goes forward: the
// claim, not the clock, decides, so a "Keep" and the timed step can't both
// win.

export const REMOVAL_WAIT_MS = 7 * 24 * 60 * 60 * 1000;
// For the test login's grown-ups on the staging server only, so a browser
// test can see a removal through
export const TEST_WAIT_MS = 60 * 1000;
export const dueDate = (req: Request) =>
  new Date(Date.now() + (isTestAccount(req.userId) && isStagingServer() ? TEST_WAIT_MS : REMOVAL_WAIT_MS));

export const CANT_BE_DELETED = "This account can't be deleted here.";

// POST /Family/kids/:id/remove: the kid is removed in 7 days. A date that
// is already set stays as it is.
export const removeKid = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    await Profile.updateOne({ _id: kid._id, role: "kid", removeAt: { $exists: false }, ...notBeingRemoved }, { $set: { removeAt: dueDate(req) } });
    await answerFamilyOf(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/kids/:id/keep: the kid isn't removed after all
export const keepKid = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    const { matchedCount } = await Profile.updateOne({ _id: kid._id, role: "kid", ...notBeingRemoved }, { $unset: { removeAt: 1 } });
    // (Taken up since myKid read them)
    if (matchedCount === 0) return res.status(409).json({ message: BEING_REMOVED });
    await answerFamilyOf(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

const answerMyFamilies = async (req: Request, res: Response) =>
  answer(res, 200, Families, await Promise.all((await familiesOf((await me(req))._id)).map(withKids)));

// POST /Family/delete: the grown-up's account, kids and family are deleted
// in 7 days. Never a teacher's, the site's owner's, or a grown-up's with
// sentences of their own (controllers/deleteAccount.ts checks again when
// the date comes). A date that is already set stays as it is.
export const deleteMyAccount = async (req: Request, res: Response) => {
  try {
    const mine = await Profile.findOne({ id: req.userId, role: "grownUp" }, { id: 1, email: 1, isAdmin: 1 }).lean();
    if (!mine || (await cantBeDeleted(mine))) return res.status(403).json({ message: CANT_BE_DELETED });
    await Profile.updateOne(
      { _id: mine._id, role: "grownUp", isAdmin: { $ne: true }, deleteAt: { $exists: false }, deletingSince: { $exists: false } },
      { $set: { deleteAt: dueDate(req) } }
    );
    await answerMyFamilies(req, res);
  } catch (error) {
    failed(res, error);
  }
};

// POST /Family/keep: the account isn't deleted after all
export const keepMyAccount = async (req: Request, res: Response) => {
  try {
    const { matchedCount } = await Profile.updateOne({ id: req.userId, role: "grownUp", deletingSince: { $exists: false } }, { $unset: { deleteAt: 1 } });
    // (Taken up since the grownUp check read them)
    if (matchedCount === 0) return res.status(403).json({ message: BEING_DELETED });
    await answerMyFamilies(req, res);
  } catch (error) {
    failed(res, error);
  }
};
