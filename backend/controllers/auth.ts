import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { OAuth2Client, type LoginTicket } from "google-auth-library";
import { LoginAnswer, LoginBody } from "../contract/api.js";
import { features } from "../config/features.js";
import { isTestAccount } from "../config/testAccounts.js";
import { logger } from "firebase-functions/logger";
import DeletedAccount, { hashOfAccount } from "../models/deletedAccount.js";
import { readOwnerSettings } from "../models/ownerSettings.js";
import { SIGN_UP_FULL, firstRefusalToday, givePlaceBack, signUpsToday, takePlace } from "../models/signUpDay.js";
import { familiesOf } from "./classes.js";
import { CHECK_FAILED, CHECK_LATER, SIGN_UP_SHUT, checkPerson } from "./turnstile.js";
import Profile from "../models/profile.js";
import { BEING_DELETED } from "../middlewares/grownUp.js";
import { isOwnerEmail } from "../middlewares/owner.js";
import {
  SESSION_COOKIE,
  SESSION_SECONDS,
  jwtSecret,
  sessionCookieOptions,
} from "../config/session.js";
import { answer } from "../utils/answer.js";

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Log `user` in: sign our login token, put it in the session cookie and send
// the profile back. Shared by the Google login and the staging test login, so
// both produce exactly the same kind of session.
export const startSession = (
  res: Response,
  user: { id: string; tokenVersion: number; forgets?: number | null }
) => {
  // v = the user's current token version; logging out changes it.
  // f = a kid's "Forget me" count as this session starts (models/profile.ts).
  const customToken = jwt.sign(
    { id: user.id, v: user.tokenVersion, f: user.forgets ?? 0 },
    jwtSecret(),
    { expiresIn: SESSION_SECONDS }
  );

  // The browser stores this cookie and sends it back on every request.
  // Express wants maxAge in milliseconds.
  res.cookie(SESSION_COOKIE, customToken, {
    ...sessionCookieOptions,
    maxAge: SESSION_SECONDS * 1000,
  });

  // The token travels only in the httpOnly cookie, never in the body, where
  // scripts in the page could read it. The profile is sent as the contract
  // lists it, without its login details.
  answer(res, 200, LoginAnswer, { user: forSelf(user) });
};

// Whether this could be a student's own "Delete my account"
// (controllers/deleteStudent.ts, which also checks that they own no family):
// a student who signs in with Google, not a teacher or the site's owner
export const looksDeletable = (who: { id?: string; role?: string | null; email?: string | null; isAdmin?: boolean | null }) =>
  who.role === "googleStudent" && who.isAdmin !== true && (isTestAccount(who.id) || !isOwnerEmail(who.email ?? undefined));

// What a new Google account's login tokens start from: the time, not 0. The
// same person may have had an account that was deleted within the hour, and
// a token from then must not match the new one.
const firstTokenVersion = () => Math.floor(Date.now() / 1000);

// A profile as its own user may be sent it: a grown-up's email is in no
// answer at all. It is kept only so the owner can reach a parent. When the
// account is to be deleted goes only to a student it is for (a grown-up
// reads theirs on My kids).
export const forSelf = <T extends object>(user: T): T => {
  const plain = "toObject" in user && typeof user.toObject === "function" ? (user.toObject() as T) : user;
  // (null: nobody has chosen a set for this student yet)
  const startSet = (plain as { startSet?: unknown }).startSet ?? null;
  if (looksDeletable(plain as Parameters<typeof looksDeletable>[0])) return { ...plain, startSet, canDelete: true };
  const { deleteAt: _deleteAt, ...rest } = plain as T & { deleteAt?: unknown };
  if ((plain as { role?: string }).role !== "grownUp") return { ...rest, startSet } as T;
  const { email: _email, ...noEmail } = rest as { email?: unknown };
  return noEmail as T;
};

export const NO_ACCOUNT = "No account yet. Grown-ups can sign up. Kids: tap 'I'm a kid', then type your code.";
// Only a page from before the box had its words sends no yes: reloading gets
// the new one
export const TICK_THE_BOX = "We need your yes first. Reload this page, then tick the box.";
export const WRITES_HERE = "This Google account is for writing here, so it can't sign up kids. Use another Google account.";
export const DELETED_NOT_LONG_AGO = "This account was deleted. You can sign up again 30 days after that.";

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

export const googleAuth = async (req: Request, res: Response) => {
  // JSON only. A page on another site can post a form here, but not JSON
  // (the browser would ask us first, and we don't allow it with cookies), so
  // it can't sign a visitor in to its own Google account (login CSRF).
  // A request with no type has no body we'd read; it gets the 401 below.
  if (req.headers["content-type"] !== undefined && !req.is("application/json")) {
    return res.status(415).json({ message: "Send the Google token as JSON" });
  }

  // Express 5 leaves req.body undefined when a request has no body.
  const body = LoginBody.safeParse(req.body ?? {});
  if (!body.success) {
    return res.status(401).json({ message: "Invalid Google token" });
  }
  const { token, signUp, saidYes, check } = body.data;

  // Check the Google token on its own, so a bad token gets 401 ("show valid
  // ID") instead of 500 ("our server broke").
  let ticket: LoginTicket;
  try {
    ticket = await client.verifyIdToken({
      idToken: token,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
  } catch (error) {
    // Not saved for the log line (unlike other errors): Google's message can
    // hold the whole token, and a bad token is the visitor's problem, not a
    // fault on our side. The 401 itself still shows up in the log.
    return res.status(401).json({ message: "Invalid Google token" });
  }

  // A token Google verified always names the account (sub) and its email.
  // Without them there's no one to log in.
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) {
    return res.status(401).json({ message: "Invalid Google token" });
  }
  const { sub, given_name, family_name, email } = payload;

  try {

    let user = await Profile.findOne({ id: sub });

    // An account whose deletion is under way (controllers/deleteAccount.ts)
    // can't get back in: it has minutes left
    if (user?.deletingSince) {
      return res.status(403).json({ message: BEING_DELETED });
    }

    // A student's account can't sign up kids, and never turns into a
    // grown-up's by itself. Say so: signed in, they would land on a
    // student's page with no word of why.
    if (signUp && features().classCodes && user && user.role !== "grownUp" && !user.isAdmin) {
      return res.status(409).json({ message: WRITES_HERE });
    }

    // With the classCodes feature on (spec/SPEC-family-sign-up.md), a Google
    // account the site doesn't know is only ever made a grown-up, and only
    // through the sign-up page with the box ticked. A known account is just
    // signed in: nothing here changes what an existing profile is.
    if (!user && features().classCodes) {
      if (!signUp) return res.status(404).json({ message: NO_ACCOUNT });
      if (!saidYes) return res.status(400).json({ message: TICK_THE_BOX });
      if (await DeletedAccount.exists({ idHash: hashOfAccount(sub) })) {
        return res.status(403).json({ message: DELETED_NOT_LONG_AGO });
      }
      // A person, not a program (controllers/turnstile.ts). Before the
      // ceiling, so a program can't use the day's places up.
      const checked = await checkPerson(check);
      if (checked === "failed") return res.status(403).json({ message: CHECK_FAILED });
      if (checked === "later") return res.status(503).json({ message: CHECK_LATER });
      if (checked === "shut") return res.status(503).json({ message: SIGN_UP_SHUT });
      // The daily ceiling on new sign-ups (models/signUpDay.ts): every
      // other check has passed, so this account takes one of today's
      // places, if one is left
      const { signUpCeiling } = await readOwnerSettings();
      // One clock reading, so a try at midnight stays on one day
      const now = new Date();
      const day = await takePlace(signUpCeiling, now);
      if (!day) {
        // One line a day, with counts only, that an alert can be set on.
        // None while the owner has closed sign-up (0): that isn't news.
        if (signUpCeiling > 0 && (await firstRefusalToday(now))) {
          logger.warn("Sign-up is full for today", {
            signUpCeiling: "reached",
            signUps: await signUpsToday(now),
            ceiling: signUpCeiling,
          });
        }
        return res.status(429).json({ message: SIGN_UP_FULL });
      }
      // Their Google account id and email, and no name. Their yes is saved
      // in the same step, so there is never an account without one.
      try {
        user = await Profile.create({
          id: sub,
          email,
          role: "grownUp",
          saidYes: { at: now, words: saidYes },
          tokenVersion: firstTokenVersion(),
        });
      } catch (error) {
        // The account wasn't made here: its place goes back
        // (if that fails, the place stays taken until midnight, and the
        // fault below is still the one that's told)
        await givePlaceBack(day).catch(() => {});
        // Two sign-ups at once: the other one made the profile
        if (!isDuplicate(error)) throw error;
        user = await Profile.findOne({ id: sub }).orFail();
      }
      // Their one family, with its code (made once, however often asked)
      await familiesOf(user._id);
    }

    if (!user) {
      // Google doesn't always send a first name, and a profile needs one.
      // "Student" stands in, never part of the email: the name shows on
      // Collections, which anyone can see.
      // Nor is the first name always only that: some accounts hold the whole
      // name there. Only its first word is the first name here. The rest goes
      // with the last name, which the gallery cuts to one letter. "Torres,
      // Maya" is turned around, and an email or "maya.torres" is cut too.
      // (A name written as one word, or last name first, can't be told apart.)
      const [before, after = ""] = (given_name ?? "").replace(/@\S*/g, "").split(",", 2);
      const [first = "", ...rest] = `${after} ${before}`.split(/[\s._]+/).filter(Boolean);
      const restOfName = rest.join(" ");
      const last = !family_name || restOfName.endsWith(family_name) ? restOfName : `${restOfName} ${family_name}`.trim();
      const capital = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
      const fName = capital(first) || "Student";
      const lName = capital(last);

      try {
        user = await new Profile({
          id: sub,
          firstName: fName,
          lastName: lName,
          email,
          tokenVersion: firstTokenVersion(),
        }).save();
      } catch (error) {
        // Two first sign-ins at once: the other one saved the profile, and
        // this save met the unique id or email. Find that profile by the Google
        // id only, never by email: a different account whose email another
        // profile holds finds none here, and fails below, signed in to
        // nobody.
        if (!isDuplicate(error)) throw error;
        user = await Profile.findOne({ id: sub }).orFail();
      }
    }

    startSession(res, user);
  } catch (error) {
    // Saved for this request's log line (see middlewares/requestLog.ts)
    res.locals.error = error;
    // The database's own words go to the log only: they can name the
    // collection, the index and an email.
    res.status(500).json({ message: "Google authentication failed" });
  }
};
