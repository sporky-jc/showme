import type { Request, Response } from "express";
import { Types } from "mongoose";
import { PauseAnswer, PauseBody, PausedFamilies, UnpauseBody } from "../contract/api.js";
import { PAUSED_DEVICE_DATE } from "../config/session.js";
import { TEST_SENTENCES, isTestAccount } from "../config/testAccounts.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { answer } from "../utils/answer.js";
import { failed, firstProblem } from "../utils/errors.js";
import { familyTag } from "../utils/kidWords.js";
import { familiesMayPause, mayPauseAtAll } from "../utils/whoMayPause.js";
import { endStartCodes } from "./classes.js";
import { reviewQueueFor, waitingCounts } from "./routes.js";

// Pause a family (task 17, spec/SPEC-family-sign-up.md): from the Teacher
// page, the site's owner stops a family's kids signing in and writing, and
// takes their waiting sentences off the page, until the unpause. Nothing
// about a sentence changes, and nothing is deleted.
//   GET  /Admin/family/paused   the paused families this teacher may unpause
//   POST /Admin/family/pause    { sentence }: pause that sentence's family
//   POST /Admin/family/unpause  { family }
// Who may: utils/whoMayPause.ts. Who did it, and when, is in the request's
// log line (its userId, see middlewares/requestLog.ts).

export const NOT_YOURS_TO_PAUSE = "Only the site's owner can pause a family.";
export const NO_FAMILY_TO_PAUSE = "No family to pause was found.";

// The paused families this teacher may unpause, oldest family first
const pausedFamiliesFor = async (adminId: string | undefined) => {
  const paused = await Class.find({ paused: true }, { _id: 1 }).sort({ _id: 1 }).lean();
  const mine = await familiesMayPause(adminId, paused.map((family) => family._id));
  const families = paused.filter((family) => mine.has(String(family._id)));
  return Promise.all(
    families.map(async (family) => {
      const kids = await Profile.find({ classId: family._id, role: "kid" }, { firstName: 1 }).sort({ dateJoined: 1, _id: 1 }).lean();
      const counts = await waitingCounts({ approved: false, toRedo: false, author: { $in: kids.map((kid) => kid._id) } });
      return {
        _id: family._id,
        tag: familyTag(family._id),
        kids: kids.map((kid) => kid.firstName ?? ""),
        hidden: counts.waiting,
        checkIn: counts.checkIn,
      };
    })
  );
};

const answerBoth = async (res: Response, adminId: string | undefined) =>
  answer(res, 200, PauseAnswer, { queue: await reviewQueueFor(adminId), paused: await pausedFamiliesFor(adminId) });

export const getPausedFamilies = async (req: Request, res: Response) => {
  try {
    answer(res, 200, PausedFamilies, await pausedFamiliesFor(req.userId));
  } catch (error) {
    failed(res, error);
  }
};

// Every device entry of the family's kids that still lasts gets the
// pause's one old date (so no tap works, yet the device can be told why),
// and every session they have ends. Each kid in one update. Safe to run
// again: a second run finds no entry that still lasts. A kid made before
// the device list existed gets an empty one first: the update below would
// stop at a kid with no list, and sign nobody out.
const signKidsOut = async (familyId: Types.ObjectId) => {
  const kids = { classId: familyId, role: "kid" as const };
  await Profile.updateMany({ ...kids, devices: { $not: { $type: "array" } } }, { $set: { devices: [] } });
  await Profile.updateMany(
    kids,
    { $set: { "devices.$[live].until": PAUSED_DEVICE_DATE }, $inc: { tokenVersion: 1 } },
    { arrayFilters: [{ "live.until": { $gt: new Date() } }] }
  );
};

export const pauseFamily = async (req: Request, res: Response) => {
  try {
    if (!(await mayPauseAtAll(req.userId))) return res.status(403).json({ message: NOT_YOURS_TO_PAUSE });
    const body = PauseBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });

    // A sentence waiting in this teacher's own queue (the test teacher's
    // holds only test accounts' sentences), written by a family's kid
    const sentence = await Sentence.findOne(
      {
        _id: { $eq: new Types.ObjectId(body.data.sentence) },
        approved: false,
        toRedo: false,
        GID: isTestAccount(req.userId) ? TEST_SENTENCES : { $not: TEST_SENTENCES },
      },
      { author: 1 }
    ).lean<{ author?: Types.ObjectId }>();
    const kid = sentence?.author ? await Profile.findOne({ _id: sentence.author, role: "kid" }, { classId: 1 }).lean() : null;
    const family = kid?.classId ? await Class.findById(kid.classId, { _id: 1 }).lean() : null;
    if (!family) return res.status(404).json({ message: NO_FAMILY_TO_PAUSE });
    if (!(await familiesMayPause(req.userId, [family._id])).has(String(family._id))) {
      return res.status(403).json({ message: NOT_YOURS_TO_PAUSE });
    }

    // The mark first: from here every way in refuses, after reading the
    // kid (controllers/kidLogin.ts). Then the start codes, then the kids.
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    await endStartCodes(family._id);
    await signKidsOut(family._id);
    await answerBoth(res, req.userId);
  } catch (error) {
    failed(res, error);
  }
};

export const unpauseFamily = async (req: Request, res: Response) => {
  try {
    if (!(await mayPauseAtAll(req.userId))) return res.status(403).json({ message: NOT_YOURS_TO_PAUSE });
    const body = UnpauseBody.safeParse(req.body ?? {});
    if (!body.success) return res.status(400).json({ message: firstProblem(body.error) });
    const family = await Class.findOne({ _id: { $eq: new Types.ObjectId(body.data.family) } }, { paused: 1 }).lean();
    if (!family) return res.status(404).json({ message: NO_FAMILY_TO_PAUSE });
    if (!(await familiesMayPause(req.userId, [family._id])).has(String(family._id))) {
      return res.status(403).json({ message: NOT_YOURS_TO_PAUSE });
    }
    // A family that isn't paused is left alone: its kids stay signed in
    if (!family.paused) return await answerBoth(res, req.userId);

    // The kids first, then the mark: a pause that failed halfway can't
    // leave a device that taps in once the mark is gone. Then the entries
    // the pause dated come off, so a later pause shows no name on a device
    // from long ago. Kids come back with a badge or a start code.
    await signKidsOut(family._id);
    await Profile.updateMany({ classId: family._id, role: "kid" }, { $pull: { devices: { until: PAUSED_DEVICE_DATE } } });
    await Class.updateOne({ _id: family._id }, { $set: { paused: false } });
    await answerBoth(res, req.userId);
  } catch (error) {
    failed(res, error);
  }
};
