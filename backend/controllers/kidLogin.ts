import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { ClassCodeBody, ClassRoster, KidLoginBody } from "../contract/api.js";
import { features } from "../config/features.js";
import { isKidAccount } from "../config/kidAccounts.js";
import { KNOWN_KIDS_COOKIE, KNOWN_KIDS_SECONDS, MAX_KNOWN_KIDS, jwtSecret, sessionCookieOptions } from "../config/session.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { answer } from "../utils/answer.js";
import { messageOf } from "../utils/errors.js";
import { startSession } from "./auth.js";

// Kids sign in with a class code, their picked name and their secret words
// (the classCodes feature, config/features.ts). Two steps:
//   POST /auth/class  the class code -> the class's name and kids' names
//   POST /auth/kid    the code, the kid tapped and the secret words -> the
//                     same session every other login starts
// With the feature off, both answer as if they weren't there.

export const NO_CLASS = "No class has that code. Check it, then try again.";
export const WRONG_WORDS = "Those aren't the right words. Try again, or ask your teacher.";
export const TOO_SOON = "Too many tries. Wait a bit, then try again.";

// Wrong secret words make a kid's next try wait; they never lock the kid
// out. The first two wrong tries cost nothing (a typo). From the third, the
// next try must wait 5 seconds, then 10, 20, and so on, up to a longest
// wait. A right try starts over. Kept on the kid's profile, in the database:
// the server's memory is per instance, and no request says truly where it
// came from (every one comes through Netlify's proxy).
//
// Anyone in the class knows the class code and the names, so anyone could
// send wrong tries for a classmate. So there are two counts:
// - Devices where this kid has signed in before ("known": they hold the
//   known_kids cookie, config/session.ts) have a count of their own, with a
//   longest wait of 5 minutes. Wrong tries from anywhere else don't touch
//   it, so nobody without such a device can keep the kid out of theirs.
// - Every other device shares the other count, with a longest wait of an
//   hour: three words can't be guessed at that pace (utils/kidWords.ts).
// The owner's "New secret" clears both (controllers/classes.ts).
//
// There is no limit on requests as a whole: one shared by everyone would
// let anyone shut every kid out by sending a few requests a second, and a
// class code (480 million of them) can't be found by guessing.
export const FREE_TRIES = 2;
export const LONGEST_WAIT_SECONDS = 60 * 60;
export const LONGEST_KNOWN_WAIT_SECONDS = 5 * 60;
export const waitSecondsAfter = (wrongTries: number, longest = LONGEST_WAIT_SECONDS) =>
  wrongTries <= FREE_TRIES ? 0 : Math.min(5 * 2 ** Math.min(wrongTries - FREE_TRIES - 1, 20), longest);

// The two counts' fields on a kid's profile (models/profile.ts)
const COUNTS = {
  known: { tries: "knownWrongTries", at: "knownTryAgainAt", longest: LONGEST_KNOWN_WAIT_SECONDS },
  other: { tries: "wrongTries", at: "tryAgainAt", longest: LONGEST_WAIT_SECONDS },
} as const;

// The ids of the kids who have signed in on this device before, from its
// known_kids cookie; none if the cookie is missing, expired or not ours
const knownKids = (req: Request): string[] => {
  try {
    const payload = jwt.verify(req.cookies?.[KNOWN_KIDS_COOKIE] ?? "", jwtSecret());
    const kids = typeof payload === "object" ? payload.kids : undefined;
    return Array.isArray(kids) ? kids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

// Remembers on this device that the kid has signed in here: newest first,
// and only so many (the oldest drop off)
const rememberKid = (req: Request, res: Response, kidId: string) => {
  const kids = [kidId, ...knownKids(req).filter((id) => id !== kidId)].slice(0, MAX_KNOWN_KIDS);
  // "use" keeps this token from ever being taken for a login token
  const token = jwt.sign({ use: "known-kids", kids }, jwtSecret(), { expiresIn: KNOWN_KIDS_SECONDS });
  res.cookie(KNOWN_KIDS_COOKIE, token, { ...sessionCookieOptions, maxAge: KNOWN_KIDS_SECONDS * 1000 });
};

export const classCodesOn = (_req: Request, res: Response, next: NextFunction) =>
  features().classCodes ? next() : res.status(404).json({ message: "Not found" });

const failed = (res: Response, error: unknown) => {
  res.locals.error = error;
  res.status(500).json({ message: messageOf(error) });
};

// The class with this code, if the request holds one. The code goes into a
// database query, so it must be text (the contract sees to that).
const classFor = async (body: unknown) => {
  const parsed = ClassCodeBody.safeParse(body ?? {});
  return parsed.success && parsed.data.code ? Class.findOne({ code: parsed.data.code }).lean() : null;
};

// Compared by their hashes, in the same time whatever they hold
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const findClass = async (req: Request, res: Response) => {
  try {
    const schoolClass = await classFor(req.body);
    if (!schoolClass) return res.status(404).json({ message: NO_CLASS });
    const kids = await Profile.find({ classId: schoolClass._id }, { id: 1, firstName: 1 }).sort({ firstName: 1 }).lean();
    answer(res, 200, ClassRoster, { name: schoolClass.name, kids: kids.map(({ id, firstName }) => ({ id, name: firstName })) });
  } catch (error) {
    failed(res, error);
  }
};

export const kidLogin = async (req: Request, res: Response) => {
  try {
    const body = KidLoginBody.safeParse(req.body ?? {});
    const schoolClass = body.success ? await classFor(body.data) : null;
    // A kid of that class, or the same answer as for wrong words: nothing
    // says whether a kid id or a class code exists
    const kid =
      body.success && schoolClass && isKidAccount(body.data.kidId)
        ? await Profile.findOne({ id: body.data.kidId, classId: schoolClass._id }).select("+secret").lean()
        : null;
    if (!body.success || !kid?.secret) return res.status(401).json({ message: WRONG_WORDS });

    const count = knownKids(req).includes(kid.id) ? COUNTS.known : COUNTS.other;
    const tries = kid[count.tries] ?? 0;
    const tryAgainAt = kid[count.at];

    const now = Date.now();
    const waitMs = (tryAgainAt?.getTime() ?? 0) - now;
    if (waitMs > 0) return res.status(429).json({ message: TOO_SOON, waitSeconds: Math.ceil(waitMs / 1000) });

    // Count this try before checking it, and only if no other try was
    // counted since the profile was read: tries sent all at once get one
    // check between them, not one each.
    const waitSeconds = waitSecondsAfter(tries + 1, count.longest);
    const counted = await Profile.updateOne(
      { _id: kid._id, [count.tries]: tries === 0 ? { $in: [0, null] } : tries, [count.at]: tryAgainAt ?? { $exists: false } },
      { $set: { [count.tries]: tries + 1, [count.at]: new Date(now + waitSeconds * 1000) } }
    );
    if (counted.modifiedCount !== 1) return res.status(429).json({ message: TOO_SOON, waitSeconds: 1 });

    if (!same(body.data.secret, kid.secret)) {
      return res.status(401).json({ message: WRONG_WORDS, ...(waitSeconds ? { waitSeconds } : {}) });
    }

    // Right: this count starts over (the other is left alone: a kid signing
    // in on their own device mustn't hand a guesser elsewhere fresh tries),
    // and this device now knows the kid
    await Profile.updateOne({ _id: kid._id }, { $set: { [count.tries]: 0 }, $unset: { [count.at]: 1 } });
    rememberKid(req, res, kid.id);
    startSession(res, kid);
  } catch (error) {
    failed(res, error);
  }
};
