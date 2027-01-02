import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { logger } from "firebase-functions/logger";
import app from "../app.js";
import Profile from "../models/profile.js";
import SignUpDay from "../models/signUpDay.js";
import DeletedAccount, { hashOfAccount } from "../models/deletedAccount.js";
import { saveOwnerSettings } from "../models/ownerSettings.js";
import { LoginBody } from "../contract/api.js";
import { DELETED_NOT_LONG_AGO, NO_ACCOUNT, TICK_THE_BOX } from "../controllers/auth.js";
import { CHECK_FAILED, CHECK_LATER, SIGN_UP_SHUT, checkSiteKey } from "../controllers/turnstile.js";
import { CHECK_SECRET_KEY, CHECK_SITE_KEY, createUser, logLineFor, stubTheCheck } from "./helpers.js";

// The check that a new grown-up is a person (task 10b of the family plan):
// Cloudflare Turnstile, on the new-account path of POST /auth only.

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return verifyIdToken(...args);
    }
  },
}));

const NEW = { sub: "google-new-1", email: "new.parent@example.com" };
const signUp = (body: object = { check: "the-token" }) =>
  request(app).post("/auth").send({ token: "t", signUp: true, saidYes: "2026-12-26", ...body });
const says = (body: object, status = 200) => () => Response.json(body, { status });
const pass = says({ success: true, action: "sign-up" });

let cloudflare: ReturnType<typeof stubTheCheck>;
let errors: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubEnv("FEATURES", "classCodes");
  cloudflare = stubTheCheck(pass);
  errors = vi.spyOn(logger, "error").mockImplementation(() => {});
  verifyIdToken.mockReset();
  verifyIdToken.mockResolvedValue({ getPayload: () => NEW });
});
afterEach(() => vi.unstubAllEnvs());

const nothingMade = async () => {
  expect(await Profile.countDocuments()).toBe(0);
  expect(await SignUpDay.countDocuments()).toBe(0);
};

describe("a new grown-up's check", () => {
  it("lets a passed check sign up", async () => {
    const res = await signUp();
    expect(res.status).toBe(200);
    expect(await Profile.countDocuments({ id: NEW.sub })).toBe(1);
  });

  it("sends Cloudflare the token and the secret key, and nothing else", async () => {
    await signUp().set("X-Forwarded-For", "203.0.113.9");
    expect(cloudflare).toHaveBeenCalledTimes(1);
    const [url, init] = cloudflare.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init.method).toBe("POST");
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({ secret: CHECK_SECRET_KEY, response: "the-token" });
    expect(init.headers).toBeUndefined();
    expect(JSON.stringify([url, String(init.body)])).not.toMatch(/203\.0\.113|example\.com|google-new/);
  });

  it.each([
    ["no token (a page from before the check)", { check: undefined }, pass],
    ["a check Cloudflare says failed", {}, says({ success: false, "error-codes": ["invalid-input-response"] })],
    ["a token that was used before", {}, says({ success: false, "error-codes": ["timeout-or-duplicate"] })],
    ["a check made for something else", {}, says({ success: true, action: "login" })],
    ["a pass with no action", {}, says({ success: true })],
    ["a pass that isn't a plain yes", {}, says({ success: "true", action: "sign-up" })],
    ["an answer that makes no sense", {}, says({ hello: 1 })],
  ])("refuses %s with the check's words, and makes nothing", async (_name, body, said) => {
    cloudflare.mockImplementation(async () => said());
    const res = await signUp({ check: "the-token", ...body });
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: CHECK_FAILED });
    await nothingMade();
  });

  it("asks Cloudflare nothing when there is no token", async () => {
    await signUp({ check: undefined });
    expect(cloudflare).not.toHaveBeenCalled();
  });

  it.each([
    ["Cloudflare can't be reached", () => Promise.reject(new Error("offline"))],
    ["Cloudflare answers with a fault", says({}, 500)],
    ["Cloudflare says the fault is its own", says({ success: false, "error-codes": ["internal-error"] })],
    ["Cloudflare answers something that isn't JSON", () => new Response("<html>", { status: 200 })],
    ["Cloudflare answers JSON that isn't an answer", () => new Response("null", { status: 200 })],
  ])("says try again in a minute when %s", async (_name, said) => {
    cloudflare.mockImplementation(async () => said());
    const res = await signUp();
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: CHECK_LATER });
    await nothingMade();
  });

  it.each([
    ["no keys", {}],
    ["only the site key", { TURNSTILE_SITE_KEY: CHECK_SITE_KEY }],
    ["only the secret key", { TURNSTILE_SECRET_KEY: CHECK_SECRET_KEY }],
    ["a key in the wrong shape", { TURNSTILE_SITE_KEY: CHECK_SITE_KEY, TURNSTILE_SECRET_KEY: "oops" }],
  ])("is shut with %s: no Cloudflare, no account, and an error line", async (_name, env) => {
    vi.stubEnv("TURNSTILE_SITE_KEY", "");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const res = await signUp();
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: SIGN_UP_SHUT });
    expect(cloudflare).not.toHaveBeenCalled();
    expect(errors).toHaveBeenCalledWith(expect.any(String), { signUpCheck: "no-keys" });
    await nothingMade();
  });

  it("logs Cloudflare's reason for a failed check, and no token", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    cloudflare.mockImplementation(async () => says({ success: false, "error-codes": ["invalid-input-response"] })());
    await signUp({ check: "the-secret-token-value" });
    expect(warn).toHaveBeenCalledWith(expect.any(String), { signUpCheck: "failed", codes: ["invalid-input-response"] });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("the-secret-token-value");
  });

  it.each(["invalid-input-secret", "missing-input-secret"])("is shut, with an error line, when Cloudflare says %s", async (code) => {
    cloudflare.mockImplementation(async () => says({ success: false, "error-codes": [code] })());
    const res = await signUp();
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ message: SIGN_UP_SHUT });
    expect(errors).toHaveBeenCalledWith(expect.any(String), { signUpCheck: "bad-secret" });
    expect(JSON.stringify(errors.mock.calls)).not.toContain(CHECK_SECRET_KEY);
    await nothingMade();
  });

  it("comes before the ceiling: a failed check takes no place and isn't told the day is full", async () => {
    await saveOwnerSettings({ signUpCeiling: 0 });
    cloudflare.mockImplementation(async () => says({ success: false })());
    const res = await signUp();
    expect(res.body).toEqual({ message: CHECK_FAILED });
    expect(await SignUpDay.countDocuments()).toBe(0);
  });

  it("puts no token, key or email in the request's log line", async () => {
    for (const said of [pass, says({ success: false })]) {
      cloudflare.mockImplementation(async () => said());
      vi.mocked(logger.write).mockClear();
      await signUp({ check: "the-secret-token-value" });
      const line = await logLineFor("/auth");
      expect(JSON.stringify(line)).not.toMatch(/the-secret-token-value|example\.com|1x0000/);
    }
  });
});

describe("who is never checked", () => {
  it("signs in someone who has an account, with no check and no token", async () => {
    await createUser({ id: NEW.sub, email: NEW.email, role: "grownUp" });
    const res = await request(app).post("/auth").send({ token: "t" });
    expect(res.status).toBe(200);
    expect(cloudflare).not.toHaveBeenCalled();
    expect(await SignUpDay.countDocuments()).toBe(0);
  });

  it("makes a Google account as before while family sign-up is off, with no check", async () => {
    vi.stubEnv("FEATURES", "");
    const res = await request(app).post("/auth").send({ token: "t" });
    expect(res.status).toBe(200);
    expect(cloudflare).not.toHaveBeenCalled();
    expect(await SignUpDay.countDocuments()).toBe(0);
  });

  it.each([
    ["an unknown account that didn't ask to sign up", { signUp: undefined }, 404, NO_ACCOUNT],
    ["a box that isn't ticked", { saidYes: undefined }, 400, TICK_THE_BOX],
  ])("keeps the older words first for %s", async (_name, body, status, message) => {
    const res = await signUp({ check: undefined, ...body });
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ message });
    expect(cloudflare).not.toHaveBeenCalled();
  });

  it("tells a just-deleted account the 30-day words before any check", async () => {
    await DeletedAccount.create({ idHash: hashOfAccount(NEW.sub) });
    const res = await signUp({ check: undefined });
    expect(res.body).toEqual({ message: DELETED_NOT_LONG_AGO });
    expect(cloudflare).not.toHaveBeenCalled();
  });
});

describe("the sign-in request", () => {
  it("still parses with no check token", () => {
    expect(LoginBody.safeParse({ token: "t", signUp: true, saidYes: "2026-12-26" }).success).toBe(true);
  });

  it("refuses a check token that is far too long or not text", () => {
    expect(LoginBody.safeParse({ token: "t", check: "x".repeat(2049) }).success).toBe(false);
    expect(LoginBody.safeParse({ token: "t", check: 5 }).success).toBe(false);
  });
});

describe("GET /features and the check's site key", () => {
  const get = () => request(app).get("/features");

  it("holds the site key while family sign-up is on and both keys are set", async () => {
    const res = await get();
    expect(res.body.signUpCheckKey).toBe(CHECK_SITE_KEY);
    expect(JSON.stringify(res.body)).not.toContain(CHECK_SECRET_KEY);
  });

  it("holds none while family sign-up is off", async () => {
    vi.stubEnv("FEATURES", "senseCoach");
    expect((await get()).body).not.toHaveProperty("signUpCheckKey");
  });

  it("holds none when either key is missing or in the wrong shape", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    expect((await get()).body).not.toHaveProperty("signUpCheckKey");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "has spaces in it");
    expect((await get()).body).not.toHaveProperty("signUpCheckKey");
    expect(checkSiteKey({})).toBeNull();
  });

  it("keeps every on-or-off value as it was", async () => {
    const { signUpCheckKey: _key, ...flags } = (await get()).body;
    expect(flags).toEqual({ senseHighlights: false, senseCoach: false, classCodes: true, secondLook: false });
  });
});
