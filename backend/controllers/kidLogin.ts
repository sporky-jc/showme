import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { FamilyCodeBody, FamilyRoster, KidLoginBody } from "../contract/api.js";
import { features } from "../config/features.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { answer } from "../utils/answer.js";
import { messageOf } from "../utils/errors.js";
import { startSession } from "./auth.js";

// A kid signs in with their slip (spec/SPEC-family-sign-up.md): the family's
// code, their picked name and their secret words. Two steps:
//   POST /auth/class  the code -> the family's kids' names
//   POST /auth/kid    the code, the kid tapped and the secret words -> the
//                     same one-hour session every other login starts
// With the classCodes feature off, both answer as if they weren't there.
// No device is remembered here: that is the device cookie's job.

export const NO_FAMILY = "No family has that code. Check it, then try again.";
export const WRONG_WORDS = "Those aren't the right words. Try again, or ask your grown-up.";
export const TOO_SOON = "Too many tries. Wait a bit, then try again.";

// Wrong secret words make a kid's next try wait; they never lock the kid
// out. The first two wrong tries cost nothing (a typo). From the third, the
// next try must wait 5 seconds, then 10, 20, and so on, up to an hour:
// three words can't be guessed at that pace (utils/kidWords.ts). A right try
// starts over, and so does the grown-up's "New secret"
// (controllers/classes.ts). Kept on the kid's profile, in the database: a
// server's memory is per instance, and no request says truly where it came
// from (every one comes through Netlify's proxy).
//
// There is no limit on requests as a whole: one shared by everyone would
// let anyone shut every kid out by sending a few requests a second, and a
// code (378 billion of them) can't be found by guessing.
export const FREE_TRIES = 2;
export const LONGEST_WAIT_SECONDS = 60 * 60;
export const waitSecondsAfter = (wrongTries: number, longest = LONGEST_WAIT_SECONDS) =>
  wrongTries <= FREE_TRIES ? 0 : Math.min(5 * 2 ** Math.min(wrongTries - FREE_TRIES - 1, 20), longest);

export const classCodesOn = (_req: Request, res: Response, next: NextFunction) =>
  features().classCodes ? next() : res.status(404).json({ message: "Not found" });

// Only the site's own requests: JSON (a form on another website can't send
// that), and, where the browser says which site asked, this one. The cookie
// is already kept from other sites' requests (config/session.ts); this is a
// second lock. A browser too old to say which site asked is let through on
// the first two.
export const fromSite = (req: Request, res: Response, next: NextFunction) => {
  const site = req.get("Sec-Fetch-Site");
  if (!req.is("application/json") || (site !== undefined && site !== "same-origin")) {
    return res.status(403).json({ message: "Not allowed" });
  }
  next();
};

const failed = (res: Response, error: unknown) => {
  res.locals.error = error;
  res.status(500).json({ message: messageOf(error) });
};

// The family with this code, if the request holds one. The code goes into a
// database query, so it must be text (the contract sees to that) and is
// only ever compared as a whole ($eq).
const familyFor = async (body: unknown) => {
  const parsed = FamilyCodeBody.safeParse(body ?? {});
  return parsed.success && parsed.data.code ? Class.findOne({ code: { $eq: parsed.data.code } }).lean() : null;
};

// Compared by their hashes, in the same time whatever they hold
const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export const findFamily = async (req: Request, res: Response) => {
  try {
    const family = await familyFor(req.body);
    if (!family) return res.status(404).json({ message: NO_FAMILY });
    const kids = await Profile.find({ classId: family._id, role: "kid" }, { id: 1, firstName: 1 }).sort({ firstName: 1 }).lean();
    answer(res, 200, FamilyRoster, { kids: kids.map(({ id, firstName }) => ({ id, name: firstName })) });
  } catch (error) {
    failed(res, error);
  }
};

export const kidLogin = async (req: Request, res: Response) => {
  try {
    const body = KidLoginBody.safeParse(req.body ?? {});
    const family = body.success ? await familyFor(body.data) : null;
    // A kid of that family, or the same answer as for wrong words: nothing
    // says whether a kid id or a code exists
    const kid =
      body.success && family
        ? await Profile.findOne({ id: { $eq: body.data.kidId }, classId: family._id, role: "kid" }).select("+secret").lean()
        : null;
    if (!body.success || !kid?.secret) return res.status(401).json({ message: WRONG_WORDS });

    const tries = kid.wrongTries ?? 0;
    const tryAgainAt = kid.tryAgainAt;

    const now = Date.now();
    const waitMs = (tryAgainAt?.getTime() ?? 0) - now;
    if (waitMs > 0) return res.status(429).json({ message: TOO_SOON, waitSeconds: Math.ceil(waitMs / 1000) });

    // Count this try before checking it, and only if no other try was
    // counted since the profile was read: tries sent all at once get one
    // check between them, not one each.
    const waitSeconds = waitSecondsAfter(tries + 1);
    const counted = await Profile.updateOne(
      { _id: kid._id, wrongTries: tries === 0 ? { $in: [0, null] } : tries, tryAgainAt: tryAgainAt ?? { $exists: false } },
      { $set: { wrongTries: tries + 1, tryAgainAt: new Date(now + waitSeconds * 1000) } }
    );
    if (counted.modifiedCount !== 1) return res.status(429).json({ message: TOO_SOON, waitSeconds: 1 });

    if (!same(body.data.secret, kid.secret)) {
      return res.status(401).json({ message: WRONG_WORDS, ...(waitSeconds ? { waitSeconds } : {}) });
    }

    // Right: the count starts over
    await Profile.updateOne({ _id: kid._id }, { $set: { wrongTries: 0 }, $unset: { tryAgainAt: 1 } });
    startSession(res, kid);
  } catch (error) {
    failed(res, error);
  }
};
