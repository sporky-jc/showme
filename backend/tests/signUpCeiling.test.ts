import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { logger } from "firebase-functions/logger";
import app from "../app.js";
import Class from "../models/class.js";
import DeletedAccount, { hashOfAccount } from "../models/deletedAccount.js";
import Profile from "../models/profile.js";
import SignUpDay, { SIGN_UP_FULL, givePlaceBack, signUpsToday, takePlace } from "../models/signUpDay.js";
import { readOwnerSettings, saveOwnerSettings } from "../models/ownerSettings.js";
import { pacificDay } from "../models/writingBudget.js";
import { DELETED_NOT_LONG_AGO } from "../controllers/auth.js";
import { familiesOf } from "../controllers/classes.js";
import { createAdmin, createUser, logLineFor, sessionCookie, stubTheCheck } from "./helpers.js";

// The daily ceiling on new sign-ups (spec/SPEC-family-sign-up.md, task 10a
// of tasks/family-sign-up-plan.md): counted in the database by Pacific day.
// Past it, POST /auth refuses a new grown-up until the next day.

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return verifyIdToken(...args);
    }
  },
}));

const OWNER = "owner@example.com";
const person = (n: number | string) => ({ sub: `google-new-${n}`, email: `new${n}@example.com`, given_name: "Grace", family_name: "Hopper" });
const as = (who: object) => verifyIdToken.mockResolvedValue({ getPayload: () => who });
const signUp = () => request(app).post("/auth").send({ token: "t", check: "ok", signUp: true, saidYes: "2026-12-26" });
const today = () => SignUpDay.findById(pacificDay()).lean<{ signUps?: number; toldAt?: Date }>();
// What logger.warn was given: [message, fields]
let warn: ReturnType<typeof vi.spyOn>;
const fullLines = () =>
  (warn.mock.calls as unknown[][]).filter((call) => (call[1] as { signUpCeiling?: string } | undefined)?.signUpCeiling === "reached");

beforeEach(() => {
  vi.stubEnv("FEATURES", "classCodes");
  vi.stubEnv("OWNER_EMAIL", OWNER);
  stubTheCheck();
  verifyIdToken.mockReset();
  as(person(1));
  warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the day's count", () => {
  it("counts each new sign-up, in a record that holds counts only", async () => {
    expect((await signUp()).status).toBe(200);
    as(person(2));
    expect((await signUp()).status).toBe(200);

    expect(await signUpsToday()).toBe(2);
    const all = await SignUpDay.find().lean();
    expect(all).toHaveLength(1);
    expect(Object.keys(all[0]).sort()).toEqual(["__v", "_id", "at", "signUps"].sort());
    expect(all[0]._id).toBe(pacificDay());
    expect(JSON.stringify(all)).not.toMatch(/google-new|example\.com|grace|hopper/i);
  });

  it("doesn't count someone who already has an account signing in, however they ask", async () => {
    await signUp();
    expect((await signUp()).status).toBe(200);
    expect((await request(app).post("/auth").send({ token: "t" })).status).toBe(200);
    expect(await signUpsToday()).toBe(1);
  });

  it("writes nothing while family sign-up is off, and a new Google account is made as before", async () => {
    vi.stubEnv("FEATURES", "");
    await saveOwnerSettings({ signUpCeiling: 0 });
    expect((await signUp()).status).toBe(200);
    expect(await Profile.countDocuments({ role: "googleStudent" })).toBe(1);
    expect(await SignUpDay.countDocuments()).toBe(0);
  });

  it("doesn't count a refused try: no box, or no sign-up asked", async () => {
    expect((await request(app).post("/auth").send({ token: "t", signUp: true })).status).toBe(400);
    expect((await request(app).post("/auth").send({ token: "t" })).status).toBe(404);
    expect(await SignUpDay.countDocuments()).toBe(0);
  });

  it("starts again on the next Pacific day", async () => {
    // 11:30pm on December 9 in Los Angeles
    vi.useFakeTimers({ now: new Date("2026-12-10T07:30:00Z"), toFake: ["Date"] });
    await saveOwnerSettings({ signUpCeiling: 1 });
    expect((await signUp()).status).toBe(200);
    as(person(2));
    expect((await signUp()).status).toBe(429);
    // Half past midnight
    vi.setSystemTime(new Date("2026-12-10T08:30:00Z"));
    expect((await signUp()).status).toBe(200);
    expect((await SignUpDay.find().lean()).map((day) => [day._id, day.signUps])).toEqual([
      ["2026-12-09", 1],
      ["2026-12-10", 1],
    ]);
  });
});

describe("past the ceiling", () => {
  it("lets in 50 a day until the owner changes it", async () => {
    expect((await readOwnerSettings()).signUpCeiling).toBe(50);
    await SignUpDay.create({ _id: pacificDay(), signUps: 49 });
    expect((await signUp()).status).toBe(200);
    as(person(2));
    const res = await signUp();
    expect(res.status).toBe(429);
    expect(res.body).toEqual({ message: SIGN_UP_FULL });
    expect(await Profile.exists({ id: "google-new-2" })).toBeNull();
    expect(await Class.countDocuments()).toBe(1);
    expect(await signUpsToday()).toBe(50);
  });

  it("lets nobody in at 0, also on a day with no record yet", async () => {
    await saveOwnerSettings({ signUpCeiling: 0 });
    expect((await signUp()).status).toBe(429);
    expect(await Profile.countDocuments()).toBe(0);
    expect(await signUpsToday()).toBe(0);
  });

  it("opens again as soon as the owner makes the number bigger", async () => {
    await saveOwnerSettings({ signUpCeiling: 1 });
    await signUp();
    as(person(2));
    expect((await signUp()).status).toBe(429);
    await saveOwnerSettings({ signUpCeiling: 2 });
    expect((await signUp()).status).toBe(200);
  });

  it("can't be passed by sign-ups that arrive together", async () => {
    await saveOwnerSettings({ signUpCeiling: 3 });
    const answers = await Promise.all(
      Array.from({ length: 8 }, (_, n) => {
        // Each request is its own Google account
        verifyIdToken.mockResolvedValueOnce({ getPayload: () => person(`race-${n}`) });
        return signUp();
      })
    );
    expect(answers.filter((res) => res.status === 200)).toHaveLength(3);
    expect(answers.filter((res) => res.status === 429)).toHaveLength(5);
    expect(await Profile.countDocuments({ role: "grownUp" })).toBe(3);
    expect(await signUpsToday()).toBe(3);
  });

  it("still signs in someone who already has an account", async () => {
    await signUp();
    await saveOwnerSettings({ signUpCeiling: 0 });
    expect((await signUp()).status).toBe(200);
  });

  it("writes one warn line at the day's first refusal, with counts only", async () => {
    await saveOwnerSettings({ signUpCeiling: 1 });
    await signUp();
    expect(fullLines()).toHaveLength(0);
    as(person(2));
    await signUp();
    await signUp();
    // The owner raises it, and it fills again: still one line that day
    await saveOwnerSettings({ signUpCeiling: 2 });
    await signUp();
    as(person(3));
    await signUp();

    const lines = fullLines();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toEqual(["Sign-up is full for today", { signUpCeiling: "reached", signUps: 1, ceiling: 1 }]);
    expect(JSON.stringify(lines)).not.toMatch(/google-new|example\.com/);
    expect((await today())?.toldAt).toBeInstanceOf(Date);
  });

  it("puts no email or token in the request's log line", async () => {
    await saveOwnerSettings({ signUpCeiling: 0 });
    vi.mocked(logger.write).mockClear();
    await signUp();
    const line = await logLineFor("/auth");
    expect(line.status).toBe(429);
    expect(JSON.stringify(line)).not.toMatch(/example\.com|google-new/);
  });

  it("puts none in the log line of a sign-up that works, either", async () => {
    vi.mocked(logger.write).mockClear();
    await signUp();
    const line = await logLineFor("/auth");
    expect(line.status).toBe(200);
    expect(JSON.stringify(line)).not.toMatch(/example\.com|google-new/);
  });
});

describe("a place that wasn't used", () => {
  it("is one place for two requests from the same new account at once", async () => {
    const [a, b] = await Promise.all([signUp(), signUp()]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await Profile.countDocuments()).toBe(1);
    expect(await signUpsToday()).toBe(1);
  });

  it("is given back when the email belongs to another profile", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await createUser({ id: "someone-else", email: person(1).email });
    expect((await signUp()).status).toBe(500);
    expect(await signUpsToday()).toBe(0);
  });

  it("goes back to the day it was taken from, and never below nothing", async () => {
    // A fixed day that is never today
    const day = await takePlace(5, new Date("2030-01-10T07:30:00Z"));
    expect(day).toBe("2030-01-09");
    await givePlaceBack(day!);
    await givePlaceBack(day!);
    expect((await SignUpDay.findById("2030-01-09").lean<{ signUps: number }>())?.signUps).toBe(0);
    expect(await SignUpDay.countDocuments()).toBe(1);
  });
});

// Check 17 of the spec: sign up, delete, sign up again
describe("an account that was deleted not long ago", () => {
  it("is refused with the 30-day words and takes no place", async () => {
    await DeletedAccount.create({ idHash: hashOfAccount(person(1).sub) });
    const res = await signUp();
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: DELETED_NOT_LONG_AGO });
    expect(await SignUpDay.countDocuments()).toBe(0);
  });
});

describe("sign-up closed by the owner (0)", () => {
  it("refuses with no warn line: closed on purpose isn't news", async () => {
    await saveOwnerSettings({ signUpCeiling: 0 });
    expect((await signUp()).status).toBe(429);
    expect(fullLines()).toHaveLength(0);
  });
});

describe("who isn't counted", () => {
  it("makes a teacher's or a test parent's family with the ceiling at 0", async () => {
    await saveOwnerSettings({ signUpCeiling: 0 });
    const teacher = await createAdmin();
    expect(await familiesOf(teacher._id)).toHaveLength(1);
    expect(await SignUpDay.countDocuments()).toBe(0);
  });
});

describe("the owner's setting", () => {
  const owner = () => createAdmin({ email: OWNER });
  const get = (user: { id: string }) => request(app).get("/Admin/owner").set("Cookie", sessionCookie(user));
  const change = (user: { id: string }, body: unknown) =>
    request(app).patch("/Admin/owner").set("Cookie", sessionCookie(user)).send(body as object);

  it("shows today's count and the ceiling", async () => {
    await signUp();
    const res = await get(await owner());
    expect(res.status).toBe(200);
    expect(res.body.signUps).toEqual({ today: 1, ceiling: 50 });
  });

  it("changes the ceiling alone, and leaves the other settings as they were", async () => {
    const user = await owner();
    await change(user, { senseTagger: true });
    const res = await change(user, { signUpCeiling: 120 });
    expect(res.status).toBe(200);
    expect(res.body.signUps).toEqual({ today: 0, ceiling: 120 });
    expect(res.body.senseTagger.on).toBe(true);
    expect((await readOwnerSettings()).signUpCeiling).toBe(120);
  });

  it("keeps the ceiling when only another setting is changed", async () => {
    const user = await owner();
    await change(user, { signUpCeiling: 7 });
    const res = await change(user, { showAiHighlights: true });
    expect(res.body.signUps.ceiling).toBe(7);
  });

  it("takes whole numbers from 0 to 500 only", async () => {
    const user = await owner();
    for (const bad of [-1, 501, 2.5, "50", null, true]) {
      const res = await change(user, { signUpCeiling: bad });
      expect(res.status, String(bad)).toBe(400);
    }
    expect((await change(user, { signUpCeiling: 0 })).status).toBe(200);
    expect((await change(user, { signUpCeiling: 500 })).status).toBe(200);
  });

  it("can't be read or changed by a teacher who isn't the owner", async () => {
    const teacher = await createAdmin();
    expect((await change(teacher, { signUpCeiling: 0 })).status).toBe(403);
    expect((await get(teacher)).status).toBe(403);
    expect((await readOwnerSettings()).signUpCeiling).toBe(50);
  });

  it("reads a stored number that makes no sense as 50", async () => {
    const mongoose = (await import("mongoose")).default;
    await mongoose.connection.collection("ownersettings").updateOne({ _id: "owner" as never }, { $set: { signUpCeiling: "lots" } }, { upsert: true });
    expect((await readOwnerSettings()).signUpCeiling).toBe(50);
  });
});
