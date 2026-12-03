import type { Request, Response } from "express";
import type { Types } from "mongoose";
import { AddKidsBody, ClassIdParam, ClassSlips, KidIdParam, KidSecret, NewClassBody, SchoolClass, SchoolClasses } from "../contract/api.js";
import { newKidId } from "../config/kidAccounts.js";
import Class, { MAX_CLASSES, MAX_KIDS } from "../models/class.js";
import Profile from "../models/profile.js";
import { answer } from "../utils/answer.js";
import { firstProblem, messageOf } from "../utils/errors.js";
import { newClassCode, newPickedName, newSecret } from "../utils/kidWords.js";

// The class page (My class on the Teacher page), for the site's owner only
// (middlewares/owner.ts): make a class, add a kid, look up a kid's secret
// words or make new ones. The server makes every code, name and secret:
// nothing a kid is known by is ever typed in. Every route only reaches the
// signed-in owner's own classes and their kids.

const NO_CLASS = "No class of yours has that id";
const NO_KID = "No kid in your classes has that id";

const failed = (res: Response, error: unknown) => {
  res.locals.error = error;
  res.status(500).json({ message: messageOf(error) });
};

// The signed-in grown-up's profile (the owner middleware has already found
// that there is one)
const me = async (req: Request) => (await Profile.findOne({ id: req.userId }, { _id: 1 }).lean())?._id;

// A class with its kids, oldest first, as the contract sends it
const withKids = async <T extends { _id: Types.ObjectId }>(schoolClass: T) => {
  const kids = await Profile.find({ classId: schoolClass._id }, { id: 1, firstName: 1 }).sort({ dateJoined: 1, _id: 1 }).lean();
  return { ...schoolClass, kids: kids.map(({ id, firstName }) => ({ id, name: firstName })) };
};

// One of the signed-in owner's kids, by the id in the address
const myKid = async (req: Request, res: Response) => {
  const id = KidIdParam.safeParse(req.params.id);
  if (!id.success) {
    res.status(400).json({ message: firstProblem(id.error) });
    return undefined;
  }
  const kid = await Profile.findOne({ id: id.data }, { classId: 1 }).lean();
  const mine = kid?.classId && (await Class.exists({ _id: kid.classId, owner: await me(req) }));
  if (!kid || !mine) {
    res.status(404).json({ message: NO_KID });
    return undefined;
  }
  return kid;
};

export const getClasses = async (req: Request, res: Response) => {
  try {
    const classes = await Class.find({ owner: await me(req) }).sort({ createdAt: 1 }).lean();
    answer(res, 200, SchoolClasses, await Promise.all(classes.map(withKids)));
  } catch (error) {
    failed(res, error);
  }
};

export const createClass = async (req: Request, res: Response) => {
  try {
    const body = NewClassBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });
    const owner = await me(req);
    if ((await Class.countDocuments({ owner })) >= MAX_CLASSES) {
      return res.status(409).json({ message: `You can have ${MAX_CLASSES} classes at most` });
    }
    // A code another class already has is refused by the unique index: try
    // another (with 480 million codes, almost never needed)
    for (let attempt = 1; ; attempt++) {
      try {
        const made = await Class.create({ ...body.data, owner, code: newClassCode() });
        return answer(res, 201, SchoolClass, { ...made.toObject(), kids: [] });
      } catch (error) {
        if ((error as { code?: number }).code !== 11000 || attempt === 5) throw error;
      }
    }
  } catch (error) {
    failed(res, error);
  }
};

// POST /Admin/classes/:id/kids: new kids (one, or as many as `count` says),
// each with a picked name and secret words. All of them or none: a count
// the class has no room for adds nobody. Answers with the class as it is now.
export const addKid = async (req: Request, res: Response) => {
  try {
    const id = ClassIdParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: firstProblem(id.error) });
    const schoolClass = await Class.findOne({ _id: id.data, owner: await me(req) }).lean();
    if (!schoolClass) return res.status(404).json({ message: NO_CLASS });

    const body = AddKidsBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });

    const taken = (await Profile.find({ classId: schoolClass._id }, { firstName: 1 }).lean()).map((kid) => kid.firstName);
    const room = MAX_KIDS - taken.length;
    if (room <= 0) return res.status(409).json({ message: `A class can have ${MAX_KIDS} kids at most` });
    if (body.data.count > room) {
      return res.status(409).json({ message: `This class has room for ${room} more ${room === 1 ? "kid" : "kids"}` });
    }

    // The picked name goes where a first name does, so the gallery, the
    // menu and the Teacher page show it with no changes
    const kids = [];
    for (let i = 0; i < body.data.count; i++) {
      const name = newPickedName(taken);
      if (!name) break;
      taken.push(name);
      kids.push({ id: newKidId(), firstName: name, role: "kid" as const, classId: schoolClass._id, secret: newSecret() });
    }
    await Profile.insertMany(kids);
    answer(res, 201, SchoolClass, await withKids(schoolClass));
  } catch (error) {
    failed(res, error);
  }
};

// GET /Admin/classes/:id/slips: every kid's name and secret words, in the
// order the class page lists them, for "Print slips"
export const getSlips = async (req: Request, res: Response) => {
  try {
    const id = ClassIdParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: firstProblem(id.error) });
    const schoolClass = await Class.exists({ _id: id.data, owner: await me(req) });
    if (!schoolClass) return res.status(404).json({ message: NO_CLASS });
    const kids = await Profile.find({ classId: schoolClass._id }, { firstName: 1, secret: 1 }).sort({ dateJoined: 1, _id: 1 }).lean();
    answer(res, 200, ClassSlips, kids.map(({ firstName, secret }) => ({ name: firstName, secret })));
  } catch (error) {
    failed(res, error);
  }
};

// GET /Admin/kids/:id/secret: a kid's secret words, for "Show secret"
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

// POST /Admin/kids/:id/secret: new secret words for a kid ("New secret").
// The old ones stop working, and so does every login made with them.
export const renewKidSecret = async (req: Request, res: Response) => {
  try {
    const kid = await myKid(req, res);
    if (!kid) return;
    const secret = newSecret();
    // Also clears any wait wrong tries left behind (controllers/kidLogin.ts)
    await Profile.updateOne(
      { _id: kid._id },
      { $set: { secret, wrongTries: 0, knownWrongTries: 0 }, $unset: { tryAgainAt: 1, knownTryAgainAt: 1 }, $inc: { tokenVersion: 1 } }
    );
    answer(res, 200, KidSecret, { secret });
  } catch (error) {
    failed(res, error);
  }
};
