import type { NextFunction, Request, Response } from "express";
import Profile from "../models/profile.js";
import { failed } from "../utils/errors.js";

const admin = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await Profile.findOne({ id: req.userId });

    if (!user || !user.isAdmin) {
      return res.status(403).json({ message: "Access denied. Admins only." });
    }

    next();
  } catch (error) {
    failed(res, error);
  }
};

export default admin;
