import type { NextFunction, Request, Response } from "express";
import { features } from "../config/features.js";
import Profile from "../models/profile.js";
import { failed } from "../utils/errors.js";

export const BEING_DELETED = "This account is being deleted.";

// Lets through only a grown-up (a parent, or the site's owner), for the
// family routes (controllers/classes.ts). Used after auth. With the
// classCodes feature off (config/features.ts) the routes answer as if they
// weren't there, for everyone.
const grownUp = async (req: Request, res: Response, next: NextFunction) => {
  if (!features().classCodes) return res.status(404).json({ message: "Not found" });
  try {
    const user = await Profile.findOne({ id: req.userId }, { role: 1, deletingSince: 1 }).lean();
    if (user?.role !== "grownUp") {
      return res.status(403).json({ message: "Only grown-ups can use My kids." });
    }
    // An account whose deletion is under way (controllers/deleteAccount.ts)
    // makes and changes nothing more
    if (user.deletingSince) {
      return res.status(403).json({ message: BEING_DELETED });
    }
    next();
  } catch (error) {
    failed(res, error);
  }
};

export default grownUp;
