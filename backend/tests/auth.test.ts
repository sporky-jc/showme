import { beforeEach, describe, expect, it, vi } from "vitest";
import request, { type Response } from "supertest";
import jwt from "jsonwebtoken";
import { logger } from "firebase-functions/logger";
import app from "../app.js";
import { jwtSecret } from "../config/session.js";
import { GalleryAuthor } from "../contract/api.js";
import Profile from "../models/profile.js";
import {
  createSentence,
  createUser,
  logLineFor,
  sessionCookie,
  tokenFor,
  tokenFromLogin,
} from "./helpers.js";

// We never call Google in tests. vi.mock swaps the real google-auth-library
// for a fake whose verifyIdToken we control. vi.hoisted makes the fake
// function exist before vi.mock runs (vi.mock is moved to the top of the file).
const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return verifyIdToken(...args);
    }
  },
}));

// What a verified Google ID token's payload looks like.
const googlePayload = {
  sub: "google-new-user",
  given_name: "linus",
  family_name: "torvalds",
  email: "linus@example.com",
};

// What's inside one of our login tokens. jsonwebtoken can't know; ours always
// hold the Google id and when they were signed (iat) and expire (exp).
interface TokenContents {
  id: string;
  v?: number;
  iat: number;
  exp: number;
}
const decode = (token: string) =>
  jwt.verify(token, jwtSecret()) as TokenContents;

beforeEach(() => {
  verifyIdToken.mockReset();
  verifyIdToken.mockResolvedValue({ getPayload: () => googlePayload });
});

describe("POST /auth (exchange a Google ID token for our JWT)", () => {
  it("verifies the Google token against our client id", async () => {
    await request(app).post("/auth").send({ token: "google-id-token" });

    expect(verifyIdToken).toHaveBeenCalledWith({
      idToken: "google-id-token",
      audience: "test-google-client-id",
    });
  });

  it("creates a profile on first login, capitalising the names", async () => {
    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.status).toBe(200);
    const saved = await Profile.findOne({ id: "google-new-user" }).orFail();
    expect(saved.firstName).toBe("Linus");
    expect(saved.lastName).toBe("Torvalds");
    expect(saved.email).toBe("linus@example.com");
    expect(res.body.user.id).toBe("google-new-user");
  });

  // Exactly the contract's fields: no login details (tokenVersion), no
  // database bookkeeping (_id, __v), no lists of sentences
  it("sends back the profile as the contract lists it, and nothing else", async () => {
    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.body).toStrictEqual({
      user: {
        id: "google-new-user",
        firstName: "Linus",
        lastName: "Torvalds",
        email: "linus@example.com",
        isAdmin: false,
        role: "googleStudent",
        seenRefreshers: [],
        startSet: null,
        canDelete: true,
      },
    });
  });

  // Google doesn't always send a first name (given_name is optional in its
  // tokens). Such a student must still be able to log in. The stand-in is
  // "Student", never part of their email, because the name shows on
  // Collections, which anyone can see.
  it.each([
    ["no first name", {}],
    ["an empty first name", { given_name: "" }],
  ])("lets an account with %s log in, as \"Student\"", async (_, names) => {
    const { given_name, ...rest } = googlePayload;
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ ...rest, ...names }) });

    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.status).toBe(200);
    const saved = await Profile.findOne({ id: "google-new-user" }).orFail();
    expect(saved.firstName).toBe("Student");
    expect(saved.lastName).toBe("Torvalds");
  });

  // Some accounts hold the whole name in the first name. The gallery, which
  // anyone can see, shows the first name as it is saved.
  it.each([
    ["the whole name, and no last name", { given_name: "maya torres lopez", family_name: undefined }, "Maya", "Torres lopez", "Maya T."],
    ["part of the last name", { given_name: "Maya  Torres ", family_name: "Lopez" }, "Maya", "Torres Lopez", "Maya T."],
    ["two first names", { given_name: "Mary Ann", family_name: "Smith" }, "Mary", "Ann Smith", "Mary A."],
    ["a first name with a mark in it", { given_name: "Mary-Ann", family_name: "Smith" }, "Mary-Ann", "Smith", "Mary-Ann S."],
    ["the last name first", { given_name: "Torres, Maya", family_name: undefined }, "Maya", "Torres", "Maya T."],
    ["a dot between them", { given_name: "maya.torres", family_name: undefined }, "Maya", "Torres", "Maya T."],
    ["an email address", { given_name: "maya.torres@school.example", family_name: undefined }, "Maya", "Torres", "Maya T."],
    ["the last name in both", { given_name: "Maya Torres", family_name: "Torres" }, "Maya", "Torres", "Maya T."],
    ["only spaces", { given_name: "  ", family_name: "Smith" }, "Student", "Smith", "Student S."],
  ])("keeps one word as the first name when Google's has %s", async (_, names, firstName, lastName, shown) => {
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ ...googlePayload, ...names }) });

    await request(app).post("/auth").send({ token: "t" });

    const saved = await Profile.findOne({ id: "google-new-user" }).orFail();
    expect([saved.firstName, saved.lastName]).toEqual([firstName, lastName]);
    const inGallery = GalleryAuthor.parse({ firstName: saved.firstName, lastName: saved.lastName });
    expect(`${inGallery.firstName} ${inGallery.lastName}.`).toBe(shown);
  });

  it("reuses the existing profile on later logins", async () => {
    await request(app).post("/auth").send({ token: "t" });
    await request(app).post("/auth").send({ token: "t" });

    expect(await Profile.countDocuments({ id: "google-new-user" })).toBe(1);
  });

  it("returns a JWT holding the Google id that expires after 1 hour", async () => {
    const res = await request(app).post("/auth").send({ token: "t" });

    const decoded = decode(tokenFromLogin(res));
    expect(decoded.id).toBe("google-new-user");
    expect(decoded.exp - decoded.iat).toBe(60 * 60);
  });

  it("keeps the token out of the response body, where page scripts could read it", async () => {
    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain(tokenFromLogin(res));
    expect(res.body.user.id).toBe("google-new-user");
  });

  it("sets the token in an httpOnly, Secure, SameSite=Lax session cookie", async () => {
    const res = await request(app).post("/auth").send({ token: "t" });

    const cookie = res.get("Set-Cookie")?.find((c) => c.startsWith("session="));
    expect(cookie).toBeDefined();
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
  });

  it("makes the cookie last exactly as long as the token inside it", async () => {
    const res = await request(app).post("/auth").send({ token: "t" });

    const cookie = res.get("Set-Cookie")?.find((c) => c.startsWith("session="));
    const { iat, exp } = decode(tokenFromLogin(res));
    expect(cookie).toContain(`Max-Age=${exp - iat}`);
  });

  it("doesn't set a cookie when the Google token is rejected", async () => {
    verifyIdToken.mockRejectedValue(new Error("Invalid token signature"));

    const res = await request(app).post("/auth").send({ token: "forged" });

    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("rejects a login request with no body with 401, without asking Google", async () => {
    const res = await request(app).post("/auth");

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid Google token");
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  // Another site's page can post a form to us, which would sign the visitor in
  // to that site's own Google account (login CSRF); it can't post JSON
  it.each([
    ["a form", "application/x-www-form-urlencoded", "token=attackers-token"],
    ["plain text", "text/plain", '{"token":"attackers-token"}'],
  ])("refuses a token sent as %s (415), without asking Google or setting a cookie", async (_kind, type, body) => {
    verifyIdToken.mockResolvedValue({ getPayload: () => googlePayload });

    const res = await request(app).post("/auth").set("Content-Type", type).send(body);

    expect(res.status).toBe(415);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(verifyIdToken).not.toHaveBeenCalled();
  });

  // A token is text (see contract/api.ts); anything else isn't sent to Google
  it.each([[{ token: 12345 }], [{ token: { forged: true } }], [{ token: "" }]])(
    "rejects a token that isn't text (%j) with 401, without asking Google",
    async (body) => {
      const res = await request(app).post("/auth").send(body);

      expect(res.status).toBe(401);
      expect(res.body.message).toBe("Invalid Google token");
      expect(verifyIdToken).not.toHaveBeenCalled();
    }
  );

  it("rejects a Google token that fails verification with 401", async () => {
    verifyIdToken.mockRejectedValue(new Error("Invalid token signature"));

    const res = await request(app).post("/auth").send({ token: "forged" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid Google token");
    expect(await Profile.countDocuments()).toBe(0);
  });

  // Google's tokens always say which account (sub) and its email, but its
  // types don't promise them, so the server checks rather than crash
  it.each([
    ["no payload", undefined],
    ["no account id", { ...googlePayload, sub: undefined }],
    ["no email", { ...googlePayload, email: undefined }],
  ])("rejects a verified token with %s (401)", async (_, payload) => {
    verifyIdToken.mockResolvedValue({ getPayload: () => payload });

    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid Google token");
    expect(await Profile.countDocuments()).toBe(0);
  });

  it("logs a rejected Google token as a normal 401, without Google's message", async () => {
    // Google's error messages can contain the whole token
    verifyIdToken.mockRejectedValue(
      new Error("Wrong number of segments in token: forged-token-text")
    );
    vi.mocked(logger.write).mockClear();

    await request(app).post("/auth").send({ token: "forged-token-text" });

    const line = await logLineFor("/auth");
    expect(line).toMatchObject({ severity: "INFO", status: 401 });
    expect(JSON.stringify(line)).not.toContain("forged-token-text");
  });

  it("still returns 500 when something on our side breaks", async () => {
    // The Google token is fine, but saving the new profile fails.
    vi.spyOn(Profile.prototype, "save").mockRejectedValueOnce(new Error("DB down"));

    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Google authentication failed");
    // The database's own words stay in the log, never in the answer
    expect(res.body.error).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain("DB down");
  });

  // Two first sign-ins at once (a double tap, two tabs): both looked and found
  // no profile, the other one saved it first, so this save meets the unique
  // email. This one signs in with the profile the other made.
  it("signs in with the profile another sign-in just made, when both arrive at once", async () => {
    await Profile.init(); // the unique email index is built
    await createUser({ id: googlePayload.sub, email: googlePayload.email, firstName: "Lin" });
    // This request looked before the other one saved
    const looked = vi.spyOn(Profile, "findOne").mockResolvedValueOnce(null as never);

    const res = await request(app).post("/auth").send({ token: "t" });
    looked.mockRestore();

    expect(res.status).toBe(200);
    expect(decode(tokenFromLogin(res)).id).toBe(googlePayload.sub);
    expect(await Profile.countDocuments({ id: googlePayload.sub })).toBe(1);
    expect((await Profile.findOne({ id: googlePayload.sub }).orFail()).firstName).toBe("Lin");
  });

  // A different Google account whose email a profile already holds (a school
  // email given to someone new). It must never sign in to that profile.
  it("signs nobody in when another account already holds the email", async () => {
    await Profile.init();
    await createUser({ id: "someone-else", email: googlePayload.email, firstName: "Other" });

    const res = await request(app).post("/auth").send({ token: "t" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Google authentication failed" });
    expect(res.get("Set-Cookie") ?? []).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/^session=[^;]/)])
    );
    expect(await Profile.countDocuments({})).toBe(1);
    expect((await Profile.findOne({ id: "someone-else" }).orFail()).firstName).toBe("Other");
  });
});

// The auth middleware guards every private route. GET /Login is the simplest
// one, so we use it to exercise the middleware.
describe("auth middleware (via GET /Login)", () => {
  it("rejects a request with no session cookie", async () => {
    const res = await request(app).get("/Login");
    expect(res.status).toBe(401);
  });

  it("rejects a session cookie that isn't a JWT", async () => {
    const res = await request(app).get("/Login").set("Cookie", "session=not-a-jwt");
    expect(res.status).toBe(401);
  });

  it("rejects an expired session cookie", async () => {
    const user = await createUser();
    const expired = tokenFor(user, { expiresIn: -10 });
    const res = await request(app).get("/Login").set("Cookie", `session=${expired}`);
    expect(res.status).toBe(401);
  });

  it("no longer accepts a valid token in an Authorization header", async () => {
    const user = await createUser();
    const res = await request(app)
      .get("/Login")
      .set("Authorization", `Bearer ${tokenFor(user)}`);
    expect(res.status).toBe(401);
  });

  // The profile only, as the contract lists it: the student's sentences come
  // from GET /MyPage, and login details (tokenVersion) never leave the server
  it("accepts a valid token and returns the user, as the contract lists it", async () => {
    const user = await createUser();
    const sentence = await createSentence(user);
    await Profile.updateOne(
      { _id: user._id },
      { $push: { ownSentences: sentence._id } }
    );

    const res = await request(app).get("/Login").set("Cookie", sessionCookie(user));

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      id: "google-user-1",
      firstName: "Ada",
      lastName: "Lovelace",
      email: "ada@example.com",
      isAdmin: false,
      role: "googleStudent",
      seenRefreshers: [],
      startSet: null,
      canDelete: true,
      loginAge: expect.any(Number),
    });
  });

  // A student's page asks "Are you ...?" unless the login is brand new. The
  // age comes by the server's clock, so a wrong clock on the laptop can't
  // make an old login look new.
  it("says how many seconds ago the login started", async () => {
    const user = await createUser();
    const now = Math.floor(Date.now() / 1000);
    const signedAgo = (seconds: number) =>
      `session=${jwt.sign(
        { id: user.id, v: 0, iat: now - seconds },
        jwtSecret(),
        { expiresIn: "1h" }
      )}`;

    const fresh = await request(app).get("/Login").set("Cookie", signedAgo(0));
    const old = await request(app).get("/Login").set("Cookie", signedAgo(600));

    expect(fresh.body.loginAge).toBeGreaterThanOrEqual(0);
    expect(fresh.body.loginAge).toBeLessThan(5);
    expect(old.body.loginAge).toBeGreaterThanOrEqual(600);
    expect(old.body.loginAge).toBeLessThan(605);
  });

  it("sends no login age for a token signed in the future (a clock that was off)", async () => {
    const user = await createUser();
    const future = jwt.sign({ id: user.id, v: 0, iat: Math.floor(Date.now() / 1000) + 300 }, jwtSecret(), {
      expiresIn: "1h",
    });

    const res = await request(app).get("/Login").set("Cookie", `session=${future}`);

    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty("loginAge");
  });

  it("accepts a valid session cookie", async () => {
    const user = await createUser();

    const res = await request(app).get("/Login").set("Cookie", sessionCookie(user));

    expect(res.status).toBe(200);
    expect(res.body.email).toBe("ada@example.com");
  });

  it("rejects a forged session cookie", async () => {
    const forged = jwt.sign({ id: "google-user-1" }, "attacker-secret");

    const res = await request(app).get("/Login").set("Cookie", `session=${forged}`);

    expect(res.status).toBe(401);
  });

  it("rejects a valid token whose user no longer exists (401)", async () => {
    const user = await createUser();
    const cookie = sessionCookie(user);
    await Profile.deleteOne({ _id: user._id });

    const res = await request(app).get("/Login").set("Cookie", cookie);
    expect(res.status).toBe(401);
  });
});

describe("POST /Logout", () => {
  // A cookie is deleted by sending it again with an expiry date in the past.
  const clearsSessionCookie = (res: Response) =>
    res.get("Set-Cookie")?.some(
      (c) => c.startsWith("session=;") && c.includes("Expires=Thu, 01 Jan 1970")
    );

  it("tells the browser to delete the session cookie", async () => {
    const user = await createUser();

    const res = await request(app).post("/Logout").set("Cookie", sessionCookie(user));

    expect(res.status).toBe(200);
    expect(clearsSessionCookie(res)).toBe(true);
  });

  it("cancels the token, so a copied cookie stops working", async () => {
    const user = await createUser();
    const copiedCookie = sessionCookie(user);

    await request(app).post("/Logout").set("Cookie", copiedCookie);
    const res = await request(app).get("/Login").set("Cookie", copiedCookie);

    expect(res.status).toBe(401);
  });

  it("logs the user out on every device", async () => {
    const user = await createUser();
    const laptop = sessionCookie(user);
    const phone = sessionCookie(user);

    await request(app).post("/Logout").set("Cookie", phone);
    const res = await request(app).get("/Login").set("Cookie", laptop);

    expect(res.status).toBe(401);
  });

  it("lets the user log in again afterwards with a fresh token", async () => {
    const user = await createUser();
    await request(app).post("/Logout").set("Cookie", sessionCookie(user));

    const fresh = await Profile.findById(user._id).orFail(); // now on version 1
    const res = await request(app).get("/Login").set("Cookie", sessionCookie(fresh));

    expect(res.status).toBe(200);
  });

  // A copy of the cookie that a logout has already cancelled must not be
  // able to log the user out again, wherever they have signed in since
  it("does nothing more with a token that was already cancelled", async () => {
    const user = await createUser();
    const copied = sessionCookie(user);
    await request(app).post("/Logout").set("Cookie", copied);
    const fresh = await Profile.findById(user._id).orFail(); // signed in again: version 1
    const signedInAgain = sessionCookie(fresh);

    const res = await request(app).post("/Logout").set("Cookie", copied);

    expect(res.status).toBe(200);
    expect(clearsSessionCookie(res)).toBe(true);
    expect((await Profile.findById(user._id).orFail()).tokenVersion).toBe(1);
    expect((await request(app).get("/Login").set("Cookie", signedInAgain)).status).toBe(200);
  });

  // A profile saved before token versions existed has none stored
  it("cancels the token of a profile with no token version stored yet", async () => {
    const user = await createUser();
    await Profile.collection.updateOne({ _id: user._id }, { $unset: { tokenVersion: "" } });

    await request(app).post("/Logout").set("Cookie", sessionCookie(user));

    expect((await request(app).get("/Login").set("Cookie", sessionCookie(user))).status).toBe(401);
  });

  it("still tells the browser to delete the cookie when the database fails", async () => {
    const user = await createUser();
    const failing = vi.spyOn(Profile, "updateOne").mockImplementationOnce(() => {
      throw new Error("database down");
    });

    const res = await request(app).post("/Logout").set("Cookie", sessionCookie(user));
    failing.mockRestore();

    expect(res.status).toBe(500);
    expect(clearsSessionCookie(res)).toBe(true);
  });

  it("still succeeds and clears the cookie when the token has expired", async () => {
    const user = await createUser();
    const expired = `session=${tokenFor(user, { expiresIn: -10 })}`;

    const res = await request(app).post("/Logout").set("Cookie", expired);

    expect(res.status).toBe(200);
    expect(clearsSessionCookie(res)).toBe(true);
  });

  // A form on another website can post here, but the browser doesn't send
  // the session cookie with it (sameSite: "lax"). With no cookie, nothing is
  // cleared, so another site can't sign a visitor out.
  it("leaves the cookie alone when the request brings none", async () => {
    const res = await request(app).post("/Logout");

    expect(res.status).toBe(200);
    expect(clearsSessionCookie(res)).toBeFalsy();
  });

  it("leaves the cookie alone when the request's session cookie is empty", async () => {
    const res = await request(app).post("/Logout").set("Cookie", "session=");

    expect(res.status).toBe(200);
    expect(clearsSessionCookie(res)).toBeFalsy();
  });

  it("leaves the cookie alone when only other cookies come", async () => {
    const res = await request(app).post("/Logout").set("Cookie", "device=abc");

    expect(res.status).toBe(200);
    expect(clearsSessionCookie(res)).toBeFalsy();
  });
});

describe("token version", () => {
  it("puts the user's current token version in the token at login", async () => {
    await createUser({ id: "google-new-user", email: "x@example.com", tokenVersion: 3 });

    const res = await request(app).post("/auth").send({ token: "t" });

    const decoded = decode(tokenFromLogin(res));
    expect(decoded.v).toBe(3);
  });

  it("still accepts tokens issued before versions existed (no v), for users still on version 0", async () => {
    const user = await createUser();
    const legacy = jwt.sign({ id: user.id }, jwtSecret(), { expiresIn: "1h" });

    const res = await request(app).get("/Login").set("Cookie", `session=${legacy}`);

    expect(res.status).toBe(200);
  });
});
