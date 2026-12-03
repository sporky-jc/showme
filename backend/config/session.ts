// Everything about the login session lives here, so the token and the cookie
// can never disagree about how long a login lasts.
import type { CookieOptions } from "express";

// How long a login lasts before the user must sign in again.
export const SESSION_SECONDS = 60 * 60; // 1 hour

export const SESSION_COOKIE = "session";

export const sessionCookieOptions: CookieOptions = {
  httpOnly: true, // JavaScript in the page can't read it (protects against XSS)
  secure: true, // only sent over https (browsers also allow http://localhost)
  sameSite: "lax", // not sent on requests other websites trigger (protects against CSRF)
  path: "/", // sent with every request to our site
};

// A second cookie, for kids who sign in with a class code
// (controllers/kidLogin.ts): which kids have signed in on this device
// before. It holds only their app-made ids, signed like a login token, and
// is used for one thing: wrong tries sent from other devices don't slow a
// kid down on a device they have used. It is not a login: it starts no
// session, and logging out leaves it.
export const KNOWN_KIDS_COOKIE = "known_kids";
export const KNOWN_KIDS_SECONDS = 365 * 24 * 60 * 60; // 1 year
// A shared school device may be used by a few classes
export const MAX_KNOWN_KIDS = 120;

// The secret that signs and checks login tokens (JWT_SECRET, from .env).
// Read each time, not once at startup, so tests can set their own. Without
// one, signing or checking a token fails (as the library itself would).
export const jwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return secret;
};
