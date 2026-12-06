import type { NextFunction, Request, Response } from "express";
import Profile from "../models/profile.js";
import { messageOf } from "../utils/errors.js";

export const GROWN_UPS_DONT_WRITE = "This is for kids' writing. Grown-ups can't save a sentence.";

// After auth, on the routes that save a sentence: a grown-up who signed up
// (spec/SPEC-family-sign-up.md) doesn't write. They have no name, and the
// Teacher page and the gallery show every writer's first name. Teachers and
// the owner (admins) write as before.
const writer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await Profile.findOne({ id: req.userId }, { role: 1, isAdmin: 1 }).lean();
    if (user?.role === "grownUp" && !user.isAdmin) {
      return res.status(403).json({ message: GROWN_UPS_DONT_WRITE });
    }
    next();
  } catch (error) {
    res.locals.error = error;
    res.status(500).json({ message: messageOf(error) });
  }
};

export default writer;
