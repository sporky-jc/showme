import type { Request, Response } from "express";
import { FamilyCodeBody, FamilyIdParam, NumberWhoIsWriting, StartCodeAnswer, StartLook, StartRequestBody } from "../contract/api.js";
import { MAX_DEVICE_KIDS, SESSION_COOKIE, sessionCookieOptions } from "../config/session.js";
import Class, { START_CODE_MINUTES } from "../models/class.js";
import Profile from "../models/profile.js";
import { answer } from "../utils/answer.js";
import { failed, firstProblem } from "../utils/errors.js";
import { newClassCode } from "../utils/kidWords.js";
import { startCodeHash } from "../utils/startCode.js";
import { startSession } from "./auth.js";
import { me, myKid } from "./classes.js";
import { isPaused, knowKids, refusePaused, stillThe } from "./kidLogin.js";

// "Get Brave Otter writing" on My kids (tasks/claude-simple-sign-in-plan.md).
// A grown-up gets a start code, and the kid's device scans or types it: no
// family code, no name to pick, no secret words.
//   POST /Family/:id/start       the grown-up gets a code
//   POST /auth/start/look        who the code is for (uses nothing up)
//   POST /auth/start             uses it: a session, or a device that knows
//                                the brothers and sisters it is for
//   POST /Family/kids/:id/start  "Right here": the kid's session on this
//                                device, in place of the grown-up's

// A 409's line has no period at its end: the page adds it
const NO_STARTS = "Writing is paused for now, so nobody can start";
export const START_REFUSED = "That code didn't work. Ask your grown-up for a new one.";
const refuse = (res: Response) => res.status(401).json({ message: START_REFUSED });

export const makeStartCode = async (req: Request, res: Response) => {
  try {
    const id = FamilyIdParam.safeParse(req.params.id);
    if (!id.success) return res.status(400).json({ message: firstProblem(id.error) });
    const body = StartRequestBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });
    const { kind, kidIds } = body.data;
    if (kidIds.length > MAX_DEVICE_KIDS) {
      return res.status(400).json({ message: `A device can know ${MAX_DEVICE_KIDS} kids at most` });
    }
    const { _id: owner } = await me(req);
    const family = await Class.findOne({ _id: id.data, owner }).lean();
    if (!family) return res.status(404).json({ message: "No family of yours has that id" });
    if (family.paused) return res.status(409).json({ message: NO_STARTS });
    const kids = await Profile.countDocuments({ id: { $in: kidIds }, role: "kid", classId: family._id, removingSince: { $exists: false } });
    if (kids !== kidIds.length) return res.status(404).json({ message: "No kid of yours has that id" });

    const code = newClassCode();
    const until = new Date(Date.now() + START_CODE_MINUTES * 60 * 1000);
    // One update, so a kid is never in two codes: every code with one of
    // these kids ends as the new one starts (and any that ran out go). Only
    // if the family still isn't paused at this instant.
    const saved = await Class.updateOne(
      { _id: family._id, paused: { $ne: true } },
      [
        {
          $set: {
            startCodes: {
              $concatArrays: [
                {
                  $filter: {
                    input: { $ifNull: ["$startCodes", []] },
                    cond: { $and: [{ $gt: ["$$this.until", new Date()] }, { $eq: [{ $setIntersection: ["$$this.kidIds", { $literal: kidIds }] }, []] }] },
                  },
                },
                [{ $literal: { hash: startCodeHash(code), until, kind, kidIds } }],
              ],
            },
          },
        },
      ],
      { updatePipeline: true }
    );
    if (saved.matchedCount !== 1) return res.status(409).json({ message: NO_STARTS });
    answer(res, 201, StartCodeAnswer, { code, until });
  } catch (error) {
    failed(res, error);
  }
};

// The live code in the request, its family and the kids it is still for;
// none if it doesn't work
const startFor = async (body: unknown) => {
  const parsed = FamilyCodeBody.safeParse(body ?? {});
  if (!parsed.success || !parsed.data.code) return null;
  const hash = startCodeHash(parsed.data.code);
  const live = { startCodes: { $elemMatch: { hash, until: { $gt: new Date() } } } };
  const family = await Class.findOne(live).lean();
  const start = family?.startCodes?.find((each) => each.hash === hash);
  if (!family || !start) return null;
  // Not a kid being removed (controllers/removeKid.ts)
  const kids = await Profile.find({ id: { $in: start.kidIds }, role: "kid", classId: family._id, removingSince: { $exists: false } })
    .sort({ firstName: 1 })
    .lean();
  return kids.length ? { hash, live, family, start, kids } : null;
};

export const lookAtStartCode = async (req: Request, res: Response) => {
  try {
    const found = await startFor(req.body);
    if (!found) return refuse(res);
    if (found.family.paused) return refusePaused(res);
    answer(res, 200, StartLook, {
      kids: found.kids.map(({ id, firstName }) => ({ id, name: firstName })),
      remembers: found.start.kind === "ours",
    });
  } catch (error) {
    failed(res, error);
  }
};

// The kids are read before the code is used up. "New secret", "Sign out on
// every device", a pause and a removal each end the code first and then
// change the kid's token version: so whichever lands in the middle, either
// the code is gone or the version read is old, and nobody gets in.
export const startWithCode = async (req: Request, res: Response) => {
  try {
    const found = await startFor(req.body);
    if (!found) return refuse(res);
    const { hash, live, family, start, kids } = found;
    if (family.paused) return refusePaused(res);
    // One step, so two devices can't both use it
    const used = await Class.findOneAndUpdate({ _id: family._id, ...live }, { $pull: { startCodes: { hash } } }).lean();
    if (!used) return refuse(res);
    if (await isPaused(family._id)) return refusePaused(res);

    let ready = kids;
    if (start.kind === "ours") {
      const added = await knowKids(req, res, kids, "grownUp");
      ready = kids.filter((kid) => added.has(kid.id));
      if (ready.length > 1) {
        // Each taps their name next: a session already on the device ends
        res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
        return answer(res, 200, NumberWhoIsWriting, { whoIsWriting: true });
      }
    }
    if (!ready[0] || !(await startAs(res, ready[0]))) return refuse(res);
  } catch (error) {
    failed(res, error);
  }
};

// The kid's session, if their sign-ins weren't ended since they were read.
// Their grown-up can no longer pick another name.
const startAs = async (res: Response, kid: Parameters<typeof startSession>[1] & { _id: unknown }) => {
  const still = await Profile.updateOne({ _id: kid._id, ...stillThe(kid.tokenVersion ?? 0) }, { $set: { signedIn: true } });
  if (still.matchedCount !== 1) {
    // The device was just told to remember a kid it no longer may
    res.removeHeader("Set-Cookie");
    return false;
  }
  startSession(res, kid);
  return true;
};

export const startHere = async (req: Request, res: Response) => {
  try {
    const mine = await myKid(req, res);
    if (!mine) return;
    const kid = await Profile.findOne({ _id: mine._id, role: "kid", removingSince: { $exists: false } }).lean();
    if (!kid) return res.status(404).json({ message: "No kid of yours has that id" });
    // Asked after the kid is read, as on every way in
    if (await isPaused(kid.classId)) return res.status(409).json({ message: NO_STARTS });
    const added = await knowKids(req, res, [kid], "grownUp");
    if (!added.has(kid.id) || !(await startAs(res, kid))) {
      return res.status(409).json({ message: "Something changed for this kid. Try again" });
    }
  } catch (error) {
    failed(res, error);
  }
};
