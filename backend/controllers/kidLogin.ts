import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { DeviceKids, FamilyCodeBody, FamilyRoster, KidLoginBody, NumberBody, NumberWhoIsWriting, TapBody } from "../contract/api.js";
import { features } from "../config/features.js";
import {
  DEVICE_COOKIE,
  DEVICE_COOKIE_SECONDS,
  DEVICE_DAYS,
  MAX_DEVICE_KIDS,
  MAX_KID_DEVICES,
  PAUSED_DEVICE_DATE,
  SESSION_COOKIE,
  jwtSecret,
  sessionCookieOptions,
} from "../config/session.js";
import Class, { NUMBER_TRIES } from "../models/class.js";
import Profile from "../models/profile.js";
import { answer } from "../utils/answer.js";
import { failed } from "../utils/errors.js";
import { readSession } from "../middlewares/auth.js";
import { startSession } from "./auth.js";
import { numberHash, sameHash } from "../utils/familyNumber.js";

// A kid signs in with their slip (spec/SPEC-family-sign-up.md): the family's
// code, their picked name and their secret words. Two steps:
//   POST /auth/class  the code -> the family's kids' names
//   POST /auth/kid    the code, the kid tapped and the secret words -> the
//                     same one-hour session every other login starts
// With the classCodes feature off, all of it answers as if it weren't there.
//
// A device can also know a kid (the device cookie, config/session.ts):
//   GET  /auth/device         the kids this device knows ("Who's writing?")
//   POST /auth/tap            a tap on one of those names -> a session
//   POST /auth/device         the signed-in kid: "Yes, it's ours"
//   POST /auth/device/forget  the signed-in kid: "Forget me on this computer"
//   POST /auth/number         a number from the grown-up -> a session, or
//                             a device that knows the ticked kids
//   POST /auth/start          a start code (controllers/startCode.ts)
// No session is ever longer than an hour: a device that knows a kid only
// makes starting the next one a tap.

export const NO_FAMILY = "No family has that code. Check it, then try again.";
export const WRONG_WORDS = "Those aren't the right words. Try again, or ask your grown-up.";
export const TOO_SOON = "Too many tries. Wait a bit, then try again.";
// Every way in says this for a paused family, with 403: never 401, which
// would take a name off "Who's writing?"
export const PAUSED = "Writing is paused for now. Ask your grown-up.";
// `paused` lets the page tell this answer from a wrong code or wrong words
export const PAUSED_ANSWER = { message: PAUSED, paused: true } as const;
export const refusePaused = (res: Response) => res.status(403).json(PAUSED_ANSWER);
// Asked after the kid's profile is read, on every way in: so a pause that
// lands in the middle of a sign-in still stops it
export const isPaused = async (familyId: unknown) => (familyId ? (await Class.exists({ _id: familyId, paused: true })) !== null : false);

// Wrong secret words make a kid's next try wait; they never lock the kid
// out. The first two wrong tries cost nothing (a typo). From the third, the
// next try must wait 5 seconds, then 10, 20, and so on, up to a longest
// wait. A right try starts over, and so does the grown-up's "New secret"
// (controllers/classes.ts). Kept on the kid's profile, in the database: a
// server's memory is per instance, and no request says truly where it came
// from (every one comes through Netlify's proxy).
//
// Anyone who knows the family's code could send wrong tries for a kid. So
// there are two counts:
// - A device that knows the kid has a count of its own, with a longest
//   wait of 5 minutes. Wrong tries from anywhere else don't touch it, so
//   nobody without such a device can hold the kid up on theirs.
// - Every other device shares the other count, with a longest wait of an
//   hour: three words can't be guessed at that pace (utils/kidWords.ts).
//
// There is no limit on requests as a whole: one shared by everyone would
// let anyone shut every kid out by sending a few requests a second, and a
// code (378 billion of them) can't be found by guessing.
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

export const classCodesOn = (_req: Request, res: Response, next: NextFunction) =>
  features().classCodes ? next() : res.status(404).json({ message: "Not found" });

// Only the site's own requests. Where the browser says which site asked,
// it must be this one; and anything that changes something must be JSON (a
// form on another website can't send that). The cookies are already kept
// from other sites' requests (config/session.ts); this is a second lock. A
// browser too old to say which site asked is let through on the others.
export const ownSite = (req: Request, res: Response, next: NextFunction) => {
  const site = req.get("Sec-Fetch-Site");
  if (site !== undefined && site !== "same-origin") return res.status(403).json({ message: "Not allowed" });
  next();
};
export const fromSite = (req: Request, res: Response, next: NextFunction) =>
  req.is("application/json") ? ownSite(req, res, next) : res.status(403).json({ message: "Not allowed" });

// After auth: only a kid who signs in with a slip
export const kidOnly = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const kid = await Profile.exists({ id: req.userId, role: "kid" });
    if (!kid) return res.status(403).json({ message: "Not allowed" });
    next();
  } catch (error) {
    failed(res, error);
  }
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

type KidWithSecret = {
  _id: unknown;
  secret?: string | null;
  wrongTries?: number | null;
  tryAgainAt?: Date | null;
  knownWrongTries?: number | null;
  knownTryAgainAt?: Date | null;
};

// Whether these are the kid's secret words, counting the try. If not, the
// refusal has been sent.
const rightWords = async (res: Response, kid: KidWithSecret, secret: string, count: (typeof COUNTS)[keyof typeof COUNTS]) => {
  const tries = kid[count.tries] ?? 0;
  const tryAgainAt = kid[count.at];

  const now = Date.now();
  const waitMs = (tryAgainAt?.getTime() ?? 0) - now;
  if (waitMs > 0) {
    res.status(429).json({ message: TOO_SOON, waitSeconds: Math.ceil(waitMs / 1000) });
    return false;
  }

  // Count this try before checking it, and only if no other try was
  // counted since the profile was read: tries sent all at once get one
  // check between them, not one each.
  const waitSeconds = waitSecondsAfter(tries + 1, count.longest);
  const counted = await Profile.updateOne(
    { _id: kid._id, [count.tries]: tries === 0 ? { $in: [0, null] } : tries, [count.at]: tryAgainAt ?? { $exists: false } },
    { $set: { [count.tries]: tries + 1, [count.at]: new Date(now + waitSeconds * 1000) } }
  );
  if (counted.modifiedCount !== 1) {
    res.status(429).json({ message: TOO_SOON, waitSeconds: 1 });
    return false;
  }

  if (!kid.secret || !same(secret, kid.secret)) {
    res.status(401).json({ message: WRONG_WORDS, ...(waitSeconds ? { waitSeconds } : {}) });
    return false;
  }

  // Right: this count starts over. (The other is left alone: a kid signing
  // in on their own device mustn't hand a guesser elsewhere fresh tries.)
  await Profile.updateOne({ _id: kid._id }, { $set: { [count.tries]: 0 }, $unset: { [count.at]: 1 } });
  return true;
};

// --- The device cookie ---

type CookieEntry = { id: string; key: string };
type Device = { keyHash: string; until: Date; by: "grownUp" | "kid" };

const hashOf = (key: string) => createHash("sha256").update(key).digest("hex");

// This device's entries, from its cookie; none if the cookie is missing,
// expired or not ours
const cookieEntries = (req: Request): CookieEntry[] => {
  try {
    const payload = jwt.verify(req.cookies?.[DEVICE_COOKIE] ?? "", jwtSecret());
    const kids: unknown = typeof payload === "object" && payload.use === "device" ? payload.kids : undefined;
    return Array.isArray(kids)
      ? kids.filter((entry): entry is CookieEntry => typeof entry?.id === "string" && typeof entry?.key === "string")
      : [];
  } catch {
    return [];
  }
};

const setCookieEntries = (res: Response, entries: CookieEntry[]) => {
  if (entries.length === 0) return void res.clearCookie(DEVICE_COOKIE, sessionCookieOptions);
  // "use" keeps this token from ever being taken for a login token
  const token = jwt.sign({ use: "device", kids: entries }, jwtSecret(), { expiresIn: DEVICE_COOKIE_SECONDS });
  res.cookie(DEVICE_COOKIE, token, { ...sessionCookieOptions, maxAge: DEVICE_COOKIE_SECONDS * 1000 });
};

// The entry on the kid's list that this device's cookie holds the key to,
// if it still lasts
const deviceEntry = (req: Request, kid: { id: string; devices?: Device[] | null }) => {
  const key = cookieEntries(req).find((entry) => entry.id === kid.id)?.key;
  if (!key) return undefined;
  const keyHash = hashOf(key);
  return kid.devices?.find((device) => device.keyHash === keyHash && device.until.getTime() > Date.now());
};

// The entry this device holds the key to, if a pause ended it: its date is
// the pause's. One that ran out by itself, or that a grown-up took off,
// isn't one, so that device learns nothing.
const pausedEntry = (req: Request, kid: { id: string; devices?: Device[] | null }) => {
  const key = cookieEntries(req).find((entry) => entry.id === kid.id)?.key;
  if (!key) return undefined;
  const keyHash = hashOf(key);
  return kid.devices?.find((device) => device.keyHash === keyHash && device.until.getTime() === PAUSED_DEVICE_DATE.getTime());
};

const lastsUntil = (by: Device["by"]) => new Date(Date.now() + DEVICE_DAYS[by] * 24 * 60 * 60 * 1000);

// Only a kid still at the token version they were read at
export const stillThe = (version: number) => ({ tokenVersion: version === 0 ? { $in: [0, null] } : version });

// This device knows these kids from now on. `by` says who chose that, and
// so how long it lasts (config/session.ts). The cookie is read once and
// written once, so every kid is kept; kids it knew already stay, newest
// first, up to the most a device holds, and a kid pushed past that has
// this device's key taken off their list. Answers which kids were added.
// Each kid comes with the token version it was last read at: the device
// is added for a kid only if that is still their version, so a "Sign out
// on every device" or "New secret" that lands in between wins, and nothing
// is added for them.
export const knowKids = async (
  req: Request,
  res: Response,
  kids: { id: string; tokenVersion?: number | null }[],
  by: Device["by"]
) => {
  const before = cookieEntries(req);
  const ids = new Set(kids.map((kid) => kid.id));
  const fresh = kids.map((kid) => ({ id: kid.id, key: randomBytes(32).toString("base64url") }));
  const entries = [...fresh, ...before.filter((entry) => !ids.has(entry.id))];
  const kept = entries.slice(0, MAX_DEVICE_KIDS);
  // Keys this device no longer holds come off their kids' lists
  const dropped = [...before.filter((entry) => ids.has(entry.id)), ...entries.slice(MAX_DEVICE_KIDS)];
  const versionOf = new Map(kids.map((kid) => [kid.id, kid.tokenVersion ?? 0]));
  for (const entry of dropped) {
    // A kid being added again: only at the version read, so a pause that
    // landed since keeps its entry
    const still = versionOf.has(entry.id) ? stillThe(versionOf.get(entry.id) ?? 0) : {};
    await Profile.updateOne({ id: { $eq: entry.id }, role: "kid" as const, ...still }, { $pull: { devices: { keyHash: hashOf(entry.key) } } });
  }
  const added = new Set<string>();
  // Only the new entries the cookie keeps get onto their kids' lists
  for (const entry of fresh.filter((each) => kept.includes(each))) {
    const still = { id: entry.id, role: "kid" as const, ...stillThe(versionOf.get(entry.id) ?? 0) };
    // Devices that no longer last come off first; then the newest so many
    // stay. Only at the version read too: a pause's entries stay.
    await Profile.updateOne(still, { $pull: { devices: { until: { $lte: new Date() } } } });
    const pushed = await Profile.updateOne(
      still,
      { $push: { devices: { $each: [{ keyHash: hashOf(entry.key), until: lastsUntil(by), by }], $slice: -MAX_KID_DEVICES } } }
    );
    if (pushed.matchedCount === 1) added.add(entry.id);
  }
  if (added.size === 0) return added;
  setCookieEntries(res, kept.filter((entry) => added.has(entry.id) || !ids.has(entry.id)));
  return added;
};

// GET /auth/device: the kids this device knows, by name. Only ones a tap
// would work for, and ones a pause stopped it working for (marked paused:
// the page says why). Paused names don't make a device one family's.
export const deviceKids = async (req: Request, res: Response) => {
  try {
    const ids = cookieEntries(req).map((entry) => entry.id);
    const kids = ids.length
      ? await Profile.find({ id: { $in: ids }, role: "kid" }, { id: 1, firstName: 1, classId: 1, devices: 1, keepPrivate: 1 }).lean()
      : [];
    const paused = await Class.find({ _id: { $in: kids.map((kid) => kid.classId) }, paused: true }, { _id: 1 }).lean();
    const pausedIds = new Set(paused.map((family) => String(family._id)));
    const isPausedKid = (kid: (typeof kids)[number]) => pausedIds.has(String(kid.classId));
    const known = kids
      .filter((kid) => (isPausedKid(kid) ? pausedEntry(req, kid) : deviceEntry(req, kid)))
      .sort((a, b) => (a.firstName ?? "").localeCompare(b.firstName ?? ""));
    const families = new Set(known.filter((kid) => !isPausedKid(kid)).map((kid) => String(kid.classId)));
    answer(res, 200, DeviceKids, {
      kids: known.map((kid) => ({
        id: kid.id,
        name: kid.firstName,
        private: kid.keepPrivate === true,
        ...(isPausedKid(kid) ? { paused: true } : {}),
      })),
      ...(families.size === 1 ? { oneFamily: true } : {}),
    });
  } catch (error) {
    failed(res, error);
  }
};

export const NOT_KNOWN = "This computer doesn't know you any more. Use your badge, or ask your grown-up.";

// POST /auth/tap: a kid tapped their name on a device that knows them
export const tapName = async (req: Request, res: Response) => {
  try {
    const body = TapBody.safeParse(req.body ?? {});
    const kid = body.success
      ? await Profile.findOne({ id: { $eq: body.data.kidId }, role: "kid" }).select("+secret").lean()
      : null;
    const device = kid ? deviceEntry(req, kid) : undefined;
    const stopped = kid && !device ? pausedEntry(req, kid) : undefined;
    const paused = kid && (device || stopped) ? await isPaused(kid.classId) : false;
    // A device a pause stopped is told why
    if (stopped && paused) return refusePaused(res);
    // One answer whatever else is wrong: no kid, no entry, a wrong or old
    // key, a family paused a moment ago
    if (!body.success || !kid || !device || paused) return res.status(401).json({ message: NOT_KNOWN });

    if (kid.keepPrivate && !(await rightWords(res, kid, body.data.secret ?? "", COUNTS.known))) return;

    // Move the date out, and only if the entry is still on the list: a
    // list emptied a moment ago ("Sign out on every device") starts nothing
    const moved = await Profile.updateOne(
      { _id: kid._id, devices: { $elemMatch: { keyHash: device.keyHash, until: { $gt: new Date() } } } },
      { $set: { "devices.$.until": lastsUntil(device.by), signedIn: true } }
    );
    if (moved.matchedCount !== 1) return res.status(401).json({ message: NOT_KNOWN });
    // The cookie is sent again, so a device in use never runs out of it
    setCookieEntries(res, cookieEntries(req));
    startSession(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

// A kid's own "Yes, it's ours" never undoes a grown-up's choice about a
// device (a grown-up's entry lasts a year, a kid's 30 days):
// - On a device a grown-up set up for this kid, it changes nothing.
// - On a device that already knows the most kids it can, it is refused:
//   nobody is pushed out. (Names a tap no longer works for don't count,
//   and leave the cookie.)
// - On the kid's own list, the new entry only ever pushes off the oldest
//   entry a kid made. A list full of a grown-up's entries takes no more.
// And never after a "Forget me on this computer" that came later than the
// kid's session: the sign-in after it can again.
// And never for a kid of a paused family.
// Answers "added", "kept", "refused" or "paused" (only "added" changes anything).
const kidKnowsDevice = async (req: Request, res: Response, kidId: string, session: { v?: number; f?: number } | null) => {
  const sessionVersion = session?.v ?? 0;
  const sessionForgets = session?.f ?? 0;
  const before = cookieEntries(req);
  const profiles = await Profile.find({ id: { $in: [kidId, ...before.map((entry) => entry.id)] }, role: "kid" }, { id: 1, devices: 1, classId: 1 }).lean();
  const live = before.filter((entry) => {
    const kid = profiles.find((each) => each.id === entry.id);
    return kid && deviceEntry(req, kid);
  });
  const me = profiles.find((kid) => kid.id === kidId);
  if (await isPaused(me?.classId)) return "paused" as const;
  const mine = me ? deviceEntry(req, me) : undefined;
  if (mine?.by === "grownUp") return "kept" as const;
  const others = live.filter((entry) => entry.id !== kidId);
  if (others.length >= MAX_DEVICE_KIDS) return "refused" as const;

  const fresh = { id: kidId, key: randomBytes(32).toString("base64url") };
  const oldKey = before.find((entry) => entry.id === kidId)?.key;
  const now = new Date();
  // One update, so two at once can't pass the cap or drop a grown-up's
  // entry, and a "Sign out on every device" that lands first wins. What
  // stays: entries that still last, without this device's old one (never a
  // grown-up's). When the list is full, the oldest kid-made entry goes.
  const lasting = {
    $filter: {
      input: { $ifNull: ["$devices", []] },
      cond: {
        $and: [
          { $gt: ["$$this.until", now] },
          { $or: [{ $eq: ["$$this.by", "grownUp"] }, { $ne: ["$$this.keyHash", oldKey ? hashOf(oldKey) : ""] }] },
        ],
      },
    },
  };
  const grownUps = { $size: { $filter: { input: lasting, cond: { $eq: ["$$this.by", "grownUp"] } } } };
  const pushed = await Profile.updateOne(
    {
      id: kidId,
      role: "kid",
      tokenVersion: sessionVersion === 0 ? { $in: [0, null] } : sessionVersion,
      // No "Forget me" took a device off since this session started: a
      // session from before one (a copy of its cookie, say) adds nothing
      forgets: sessionForgets === 0 ? { $in: [0, null] } : sessionForgets,
      // Room for one more: not every place is a grown-up's
      $expr: { $lt: [grownUps, MAX_KID_DEVICES] },
    },
    [
      {
        $set: {
          devices: {
            $let: {
              vars: { lasting },
              in: {
                $let: {
                  vars: { oldestKids: { $indexOfArray: [{ $map: { input: "$$lasting", in: "$$this.by" } }, "kid"] } },
                  in: {
                    $concatArrays: [
                      {
                        $cond: [
                          { $lt: [{ $size: "$$lasting" }, MAX_KID_DEVICES] },
                          "$$lasting",
                          {
                            $map: {
                              input: {
                                $filter: { input: { $range: [0, { $size: "$$lasting" }] }, cond: { $ne: ["$$this", "$$oldestKids"] } },
                              },
                              in: { $arrayElemAt: ["$$lasting", "$$this"] },
                            },
                          },
                        ],
                      },
                      [{ keyHash: hashOf(fresh.key), until: lastsUntil("kid"), by: "kid" }],
                    ],
                  },
                },
              },
            },
          },
        },
      },
    ],
    { updatePipeline: true }
  );
  if (pushed.matchedCount !== 1) return "refused" as const;
  setCookieEntries(res, [fresh, ...others]);
  return "added" as const;
};

// POST /auth/device: the signed-in kid said "Yes, it's ours"
export const rememberDevice = async (req: Request, res: Response) => {
  try {
    const outcome = await kidKnowsDevice(req, res, req.userId!, readSession(req));
    if (outcome === "paused") return refusePaused(res);
    if (outcome === "refused") return res.status(401).json({ message: "Unauthorized" });
    res.status(200).json({ message: "This computer knows you now" });
  } catch (error) {
    failed(res, error);
  }
};

// POST /auth/device/forget: "Forget me on this computer". Only the kid who
// is signed in, and only this device: its key comes off their list, they
// come out of its cookie, and its session's cookie is cleared. A copy of
// that session lasts out its hour, but can't make a device known again.
export const forgetDevice = async (req: Request, res: Response) => {
  try {
    const entries = cookieEntries(req);
    const mine = entries.find((entry) => entry.id === req.userId);
    if (mine) {
      // The count goes up only when a device really came off, in the same
      // update: sessions from before it can't make a device known again
      const keyHash = hashOf(mine.key);
      await Profile.updateOne(
        { id: req.userId, role: "kid", "devices.keyHash": keyHash },
        { $pull: { devices: { keyHash } }, $inc: { forgets: 1 } }
      );
    }
    setCookieEntries(res, entries.filter((entry) => entry.id !== req.userId));
    res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
    res.status(200).json({ message: "This computer forgot you" });
  } catch (error) {
    failed(res, error);
  }
};

export const findFamily = async (req: Request, res: Response) => {
  try {
    const family = await familyFor(req.body);
    if (!family) return res.status(404).json({ message: NO_FAMILY });
    // Before any name is listed
    if (family.paused) return refusePaused(res);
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
    // Before any words are checked, and asked after the kid is read
    if (family && (await isPaused(family._id))) return refusePaused(res);
    if (!body.success || !kid?.secret) return res.status(401).json({ message: WRONG_WORDS });

    // A device that knows the kid has its own count
    const count = deviceEntry(req, kid) ? COUNTS.known : COUNTS.other;
    if (!(await rightWords(res, kid, body.data.secret, count))) return;
    // Their first sign-in: their grown-up can no longer pick another name
    if (!kid.signedIn) await Profile.updateOne({ _id: kid._id }, { $set: { signedIn: true } });
    startSession(res, kid);
  } catch (error) {
    failed(res, error);
  }
};

export const NUMBER_REFUSED = "That number didn't work. Ask your grown-up for a new one.";

// The family a number is for: the one with the code sent, or, with no code,
// the one family of every kid this device knows (only kids a tap would
// work for, as "Who's writing?" lists them)
const familyForNumber = async (req: Request, code: string | undefined) => {
  // An empty code box is no code
  if (code) return familyFor({ code });
  const ids = cookieEntries(req).map((entry) => entry.id);
  if (ids.length === 0) return null;
  const kids = await Profile.find({ id: { $in: ids }, role: "kid" }, { id: 1, classId: 1, devices: 1 }).lean();
  const known = kids.filter((kid) => deviceEntry(req, kid));
  // A paused family's kids don't count, as on "Who's writing?"
  const paused = await Class.find({ _id: { $in: known.map((kid) => kid.classId) }, paused: true }, { _id: 1 }).lean();
  const pausedIds = new Set(paused.map((family) => String(family._id)));
  const families = new Set(known.map((kid) => String(kid.classId)).filter((id) => !pausedIds.has(id)));
  return families.size === 1 ? Class.findById([...families][0]).lean() : null;
};

// POST /auth/number: a number from the grown-up. Its tries are counted on
// the number itself, before it is looked at, in one step that only counts
// a live number of a family that isn't paused: so tries sent all at once
// can't get more looks than a number has. A right number is then used up
// in one more step, so two devices can't both use it. It never reads or
// changes the waits on secret words.
export const numberLogin = async (req: Request, res: Response) => {
  const refuse = () => res.status(401).json({ message: NUMBER_REFUSED });
  try {
    const body = NumberBody.safeParse(req.body ?? {});
    if (!body.success || !/^\d{6}$/.test(body.data.number)) return refuse();
    const family = await familyForNumber(req, body.data.code);
    if (!family) return refuse();
    // With its code, a paused family is told why. With no code, the one
    // answer (a pause can land as familyForNumber reads).
    if (family.paused) return body.data.code ? refusePaused(res) : refuse();

    const counted = await Class.findOneAndUpdate(
      { _id: family._id, paused: { $ne: true }, "number.until": { $gt: new Date() }, "number.tries": { $lt: NUMBER_TRIES } },
      { $inc: { "number.tries": 1 } },
      { returnDocument: "after" }
    ).lean();
    if (!counted?.number) return refuse();
    const hash = numberHash(family._id, body.data.number);
    if (!sameHash(hash, counted.number.hash)) {
      // The last try it had: the number is dead, and My kids says so
      if ((counted.number.tries ?? 0) >= NUMBER_TRIES) {
        await Class.updateOne({ _id: family._id, "number.hash": counted.number.hash }, { $unset: { number: 1 }, $set: { numberDied: true } });
      }
      return refuse();
    }
    const used = await Class.findOneAndUpdate({ _id: family._id, "number.hash": hash }, { $unset: { number: 1 } }).lean();
    if (!used?.number) return refuse();

    // The kids it was for, if they are still kids of this family (and not
    // being removed, controllers/removeKid.ts)
    const kids = await Profile.find({ id: { $in: used.number.kidIds }, role: "kid", classId: family._id, removingSince: { $exists: false } }).lean();
    if (kids.length === 0) return refuse();
    // Paused since the first look: nobody gets in, no device is remembered
    if (await isPaused(family._id)) return body.data.code ? refusePaused(res) : refuse();

    if (used.number.kind === "ours") {
      const added = await knowKids(req, res, kids, "grownUp");
      const known = kids.filter((kid) => added.has(kid.id));
      if (known.length === 0) return refuse();
      if (known.length > 1) {
        // Each taps their name next: a session already on the device ends
        res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
        return answer(res, 200, NumberWhoIsWriting, { whoIsWriting: true });
      }
      await Profile.updateOne({ _id: known[0]._id }, { $set: { signedIn: true } });
      return startSession(res, known[0]);
    }
    // "Just this once": the kid gets in, and the device keeps nothing
    await Profile.updateOne({ _id: kids[0]._id }, { $set: { signedIn: true } });
    startSession(res, kids[0]);
  } catch (error) {
    failed(res, error);
  }
};
