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

// The secret that signs and checks login tokens (JWT_SECRET, from .env).
// Read each time, not once at startup, so tests can set their own. Without
// one, signing or checking a token fails (as the library itself would).
export const jwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET is not set");
  return secret;
};

// The device cookie (controllers/kidLogin.ts): the kids this device knows.
// Each entry is a kid's id and a long random key made for this device, and
// nothing else. It is no login: the server checks the key against the
// kid's own list of devices each time a name is tapped, and that list says
// how long the entry lasts. The cookie itself is kept as long as browsers
// allow, and sent again each time it changes.
export const DEVICE_COOKIE = "device";
export const DEVICE_COOKIE_SECONDS = 400 * 24 * 60 * 60;
// A device knows this many kids at most; a kid is known by this many devices
export const MAX_DEVICE_KIDS = 8;
export const MAX_KID_DEVICES = 10;
// How long a device keeps knowing a kid after its last use: a year if a
// grown-up set it up, 30 days if the kid said "Yes, it's ours"
export const DEVICE_DAYS = { grownUp: 365, kid: 30 } as const;
// Pausing a family sets each device entry that still lasts to this one old
// date: no tap works, yet the device can still be told why
export const PAUSED_DEVICE_DATE = new Date("2000-01-01T00:00:00Z");
