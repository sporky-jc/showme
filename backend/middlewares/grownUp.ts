import type { NextFunction, Request, Response } from "express";
import { features } from "../config/features.js";
import Profile from "../models/profile.js";
import { messageOf } from "../utils/errors.js";

// Lets through only a grown-up (a parent, or the site's owner), for the
// family routes (controllers/classes.ts). Used after auth. With the
// classCodes feature off (config/features.ts) the routes answer as if they
// weren't there, for everyone.
const grownUp = async (req: Request, res: Response, next: NextFunction) => {
  if (!features().classCodes) return res.status(404).json({ message: "Not found" });
  try {
    const user = await Profile.findOne({ id: req.userId }, { role: 1 }).lean();
    if (user?.role !== "grownUp") {
      return res.status(403).json({ message: "Only grown-ups can use My kids." });
    }
    next();
  } catch (error) {
    res.locals.error = error;
    res.status(500).json({ message: messageOf(error) });
  }
};

export default grownUp;
