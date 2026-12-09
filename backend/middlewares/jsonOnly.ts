import type { NextFunction, Request, Response } from "express";

// JSON only. A page on another site can post a form or plain text with the
// visitor's browser, but not JSON: the browser would ask us first, and we
// don't say yes. The login cookie already stays home on such a post in
// today's browsers (SameSite=Lax, config/session.ts); this is the second
// layer, for older ones. A request with no type has no body we'd read, so
// it goes on to the usual checks. The same rule as /auth (controllers/auth.ts).
const jsonOnly = (req: Request, res: Response, next: NextFunction) => {
  if (req.headers["content-type"] !== undefined && !req.is("application/json")) {
    return res.status(415).json({ message: "Send it as JSON" });
  }
  next();
};

export default jsonOnly;
