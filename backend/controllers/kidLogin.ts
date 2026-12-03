import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ClassCodeBody, ClassRoster, KidLoginBody } from "../contract/api.js";
import { features } from "../config/features.js";
import { isKidAccount } from "../config/kidAccounts.js";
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

// Wrong secret words slow a kid's next try down; they never lock the kid
// out, since anyone in the class knows the class code and the names, and
// could lock a classmate out. The first two wrong tries cost nothing (a
// typo). From the third, the next try must wait 5 seconds, then 10, 20, 40,
// and from then on 60. A right try starts over. Kept on the kid's profile,
// in the database: the server's memory is per instance and no request says
// truly where it came from (every one comes through Netlify's proxy).
export const FREE_TRIES = 2;
export const LONGEST_WAIT_SECONDS = 60;
export const waitSecondsAfter = (wrongTries: number) =>
  wrongTries <= FREE_TRIES ? 0 : Math.min(5 * 2 ** (wrongTries - FREE_TRIES - 1), LONGEST_WAIT_SECONDS);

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

    const now = Date.now();
    const waitMs = (kid.tryAgainAt?.getTime() ?? 0) - now;
    if (waitMs > 0) return res.status(429).json({ message: TOO_SOON, waitSeconds: Math.ceil(waitMs / 1000) });

    // Count this try before checking it, and only if no other try was
    // counted since the profile was read: tries sent all at once get one
    // check between them, not one each.
    const tries = (kid.wrongTries ?? 0) + 1;
    const counted = await Profile.updateOne(
      { _id: kid._id, wrongTries: kid.wrongTries ?? 0, tryAgainAt: kid.tryAgainAt ?? { $exists: false } },
      { $set: { wrongTries: tries, tryAgainAt: new Date(now + waitSecondsAfter(tries) * 1000) } }
    );
    if (counted.modifiedCount !== 1) return res.status(429).json({ message: TOO_SOON, waitSeconds: 1 });

    if (!same(body.data.secret, kid.secret)) {
      const waitSeconds = waitSecondsAfter(tries);
      return res.status(401).json({ message: WRONG_WORDS, ...(waitSeconds ? { waitSeconds } : {}) });
    }

    await Profile.updateOne({ _id: kid._id }, { $set: { wrongTries: 0 }, $unset: { tryAgainAt: 1 } });
    startSession(res, kid);
  } catch (error) {
    failed(res, error);
  }
};
