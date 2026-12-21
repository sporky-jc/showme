import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { SESSION_COOKIE, jwtSecret } from "../config/session.js";
import Profile from "../models/profile.js";
import { failed } from "../utils/errors.js";

// What our login token holds: the user's Google account id, and their token
// version (v) when it was signed (see controllers/auth.ts)
export interface Session {
  id: string;
  v?: number;
  // A kid's "Forget me" count when the session started; none in older tokens
  f?: number;
  // When the token was signed (seconds since 1970), set by jsonwebtoken
  iat?: number;
}

// The contents ({ id, v, f, iat }) of the login token in the session cookie, if it's
// present, correctly signed and not expired; otherwise null.
export const readSession = (req: Request): Session | null => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, jwtSecret());
    // We sign every token with an id inside; anything else isn't ours
    if (typeof payload !== "object" || typeof payload.id !== "string") {
      return null;
    }
    return {
      id: payload.id,
      v: payload.v,
      f: typeof payload.f === "number" ? payload.f : undefined,
      iat: typeof payload.iat === "number" ? payload.iat : undefined,
    };
  } catch (error) {
    return null;
  }
};

const auth = async (req: Request, res: Response, next: NextFunction) => {
  const session = readSession(req);
  if (!session) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    // Tokens issued before versions existed have no v; treat them as 0.
    const user = await Profile.findOne({ id: session.id }, "tokenVersion");
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    if (user.tokenVersion !== (session.v ?? 0)) {
      // A login that hasn't run out, but was ended on purpose (a log-out,
      // "New secret", "Sign out on every device"). `ended` says so, only to
      // whoever holds that login: a kid's page then says to ask their
      // grown-up instead of asking for their secret words (SaveRefused).
      return res.status(401).json({ message: "Unauthorized", ended: true });
    }

    req.userId = session.id; // the Google id from our custom JWT
    req.loginIat = session.iat; // when this login started
    next();
  } catch (error) {
    failed(res, error);
  }
};

export default auth;
