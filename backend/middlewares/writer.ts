import type { NextFunction, Request, Response } from "express";
import { PAUSED_ANSWER, isPaused } from "../controllers/kidLogin.js";
import Profile from "../models/profile.js";
import { failed } from "../utils/errors.js";

export const GROWN_UPS_DONT_WRITE = "This is for kids' writing. Grown-ups can't save a sentence.";

// After auth, on the routes that save a sentence: a grown-up who signed up
// (spec/SPEC-family-sign-up.md) doesn't write. They have no name, and the
// Teacher page and the gallery show every writer's first name. Teachers and
// the owner (admins) write as before, if they have a name: one sentence
// under a profile with no name would fail those pages for everyone, so a
// teacher who signed up as a grown-up can't write either. Nor does a kid
// whose family is paused (task 17).
// These are about who is signed in. If the sentence is from someone else's
// page (`from`; two tabs of one browser share one login), the refusal says so
// too (`otherWriter`), so that page asks its own student to sign in again.
const writer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const from: unknown = req.body?.from;
    const whose = typeof from === "string" && from !== req.userId ? { otherWriter: true } : {};
    const user = await Profile.findOne({ id: req.userId }, { role: 1, isAdmin: 1, firstName: 1, classId: 1 }).lean();
    if (user && ((user.role === "grownUp" && !user.isAdmin) || !user.firstName?.trim())) {
      return res.status(403).json({ message: GROWN_UPS_DONT_WRITE, ...whose });
    }
    // No writing while the kid's family is paused
    if (user?.role === "kid" && (await isPaused(user.classId))) return res.status(403).json({ ...PAUSED_ANSWER, ...whose });
    next();
  } catch (error) {
    failed(res, error);
  }
};

export default writer;
