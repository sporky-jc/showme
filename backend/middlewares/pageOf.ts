import type { NextFunction, Request, Response } from "express";
import { WRONG_WRITER } from "../controllers/routes.js";

// The page says whose it is (X-Page-Of, a header, so it stays out of the
// address and the logs). Two tabs of one browser share one login, so the
// person on the page may not be the one signed in: then nobody's sentences
// are sent, and nothing is changed. An older page doesn't say, and is
// answered as before. Used after auth.
const pageOf = (req: Request, res: Response, next: NextFunction) => {
  const page = req.get("X-Page-Of");
  if (page && page !== req.userId) return res.status(403).json({ message: WRONG_WRITER, wrongWriter: true });
  next();
};

export default pageOf;
