import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { KNOWN_KIDS_COOKIE, MAX_KNOWN_KIDS } from "../config/session.js";
import {
  LONGEST_KNOWN_WAIT_SECONDS,
  LONGEST_WAIT_SECONDS,
  NO_CLASS,
  TOO_SOON,
  WRONG_WORDS,
  waitSecondsAfter,
} from "../controllers/kidLogin.js";
import jwt from "jsonwebtoken";
import { jwtSecret } from "../config/session.js";
import { createAdmin, createUser, fieldsOf, tokenFor, tokenFromLogin } from "./helpers.js";

// Kids sign in with a class code, their picked name and their secret words:
// POST /auth/class, then POST /auth/kid. Only while the classCodes feature
// is on.

const OTTER = "kid-11111111-1111-1111-1111-111111111111";
const FOX = "kid-22222222-2222-2222-2222-222222222222";

const setUp = async () => {
  const owner = await createAdmin();
  const room = await Class.create({ code: "BCD234", owner: owner._id, name: "Room 12", grade: "5" });
  const otter = await Profile.create({ id: OTTER, firstName: "Brave Otter", role: "kid", classId: room._id, secret: "frog map tent" });
  await Profile.create({ id: FOX, firstName: "Atlas Fox", role: "kid", classId: room._id, secret: "sun jet pond" });
  return { owner, room, otter };
};
const findClass = (code: unknown) => request(app).post("/auth/class").send({ code } as object);
const signIn = (secret: unknown, kidId: unknown = OTTER, code: unknown = "BCD234", cookie = "") =>
  request(app).post("/auth/kid").set("Cookie", cookie).send({ code, kidId, secret } as object);
// The known_kids cookie a response set, as a browser would send it back
const knownCookie = (res: request.Response) => {
  const cookie = res.get("Set-Cookie")?.find((c) => c.startsWith(`${KNOWN_KIDS_COOKIE}=`));
  if (!cookie) throw new Error("The response didn't set a known_kids cookie");
  return cookie.split(";")[0];
};
// On a device the kid has signed in on before
const onKnownDevice = async (kidId = OTTER, secret = "frog map tent") => knownCookie(await signIn(secret, kidId));
const stored = async (id = OTTER) => (await Profile.findOne({ id }).lean())!;

beforeEach(() => vi.stubEnv("FEATURES", "classCodes"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("with the classCodes feature off", () => {
  it("answers as if the routes weren't there", async () => {
    await setUp();
    vi.stubEnv("FEATURES", "senseCoach");

    for (const res of [await findClass("BCD234"), await signIn("frog map tent")]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Not found" });
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  });
});

describe("POST /auth/class", () => {
  it("sends the class's name and its kids' names, by name, for the right code", async () => {
    await setUp();

    const res = await findClass("BCD234");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: "Room 12", kids: [{ id: FOX, name: "Atlas Fox" }, { id: OTTER, name: "Brave Otter" }] });
    expect(JSON.stringify(res.body)).not.toMatch(/frog|pond|grade|owner/i);
  });

  it("takes the code in small letters and with spaces", async () => {
    await setUp();

    expect((await findClass(" bcd 234 ")).status).toBe(200);
  });

  it.each([["BCD235"], [""], ["   "], [undefined], [234], [{ $gt: "" }], [["BCD234"]], ["B".repeat(41)]])(
    "sends no names for the code %j",
    async (code) => {
      await setUp();

      const res = await findClass(code);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: NO_CLASS });
    }
  );

  it("has no request limit that everyone shares, so nobody can shut the kids out", async () => {
    await setUp();
    await Promise.all(Array.from({ length: 700 }, () => findClass("XXXXXX")));

    expect((await findClass("BCD234")).status).toBe(200);
  }, 30_000);
});

describe("POST /auth/kid", () => {
  it("starts the same session as any other login", async () => {
    await setUp();

    const res = await signIn("frog map tent");

    expect(res.status).toBe(200);
    expect(fieldsOf(res.body.user)).toEqual(["firstName", "id", "isAdmin", "seenRefreshers"]);
    expect(res.body.user).toMatchObject({ id: OTTER, firstName: "Brave Otter", isAdmin: false });
    expect(JSON.stringify(res.body)).not.toContain("frog");
    const me = await request(app).get("/Login").set("Cookie", `session=${tokenFromLogin(res)}`);
    expect(me.status).toBe(200);
    expect(me.body.firstName).toBe("Brave Otter");
  });

  it("takes the words in capitals and with extra spaces", async () => {
    await setUp();

    expect((await signIn("  Frog   MAP\ttent ")).status).toBe(200);
  });

  it.each([
    ["wrong words", "frog map tend", OTTER, "BCD234"],
    ["the words in another order", "map frog tent", OTTER, "BCD234"],
    ["another kid's words", "sun jet pond", OTTER, "BCD234"],
    ["no words", "", OTTER, "BCD234"],
    ["a kid who isn't there", "frog map tent", "kid-33333333-3333-3333-3333-333333333333", "BCD234"],
    ["the wrong class code", "frog map tent", OTTER, "BCD235"],
    ["no class code", "frog map tent", OTTER, ""],
    ["a query instead of words", { $ne: "" }, OTTER, "BCD234"],
    ["a query instead of a kid", "frog map tent", { $ne: "" }, "BCD234"],
  ])("refuses %s, saying the same thing each time", async (_what, secret, kidId, code) => {
    await setUp();

    const res = await signIn(secret, kidId, code);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: WRONG_WORDS });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("never signs in a Google student or a teacher, whatever is sent", async () => {
    const { room } = await setUp();
    await createUser({ id: "google-user-9", email: "nine@example.com" });
    await Profile.updateOne({ id: "google-user-9" }, { $set: { classId: room._id, secret: "frog map tent" } });

    expect((await signIn("frog map tent", "google-user-9")).status).toBe(401);
  });
});

describe("wrong secret words, on a device the kid hasn't used", () => {
  it("wait 5 seconds after the third, then longer, and never more than an hour", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((n) => waitSecondsAfter(n))).toEqual([0, 0, 5, 10, 20, 40, 80]);
    expect([12, 13, 50, 5000].map((n) => waitSecondsAfter(n))).toEqual([2560, 3600, 3600, 3600]);
    expect(LONGEST_WAIT_SECONDS).toBe(3600);
  });

  it("slow the kid's next try down, even a right one, and never lock them out", async () => {
    await setUp();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-02T18:00:00Z") });

    expect((await signIn("no no no")).body).toEqual({ message: WRONG_WORDS });
    expect((await signIn("no no no")).body).toEqual({ message: WRONG_WORDS });
    expect((await signIn("no no no")).body).toEqual({ message: WRONG_WORDS, waitSeconds: 5 });

    // Too soon: not checked, not counted, right words or wrong
    for (const words of ["frog map tent", "no no no"]) {
      const res = await signIn(words);
      expect(res.status).toBe(429);
      expect(res.body).toEqual({ message: TOO_SOON, waitSeconds: 5 });
    }
    expect((await stored()).wrongTries).toBe(3);

    vi.setSystemTime(new Date("2026-12-02T18:00:05Z"));
    expect((await signIn("no no no")).body).toEqual({ message: WRONG_WORDS, waitSeconds: 10 });

    // Many more wrong tries, each as soon as it may be made
    for (let i = 0; i < 20; i++) {
      vi.setSystemTime((await stored()).tryAgainAt!);
      expect((await signIn("no no no")).status).toBe(401);
    }
    const wait = (await stored()).tryAgainAt!.getTime() - Date.now();
    expect(wait).toBe(LONGEST_WAIT_SECONDS * 1000);

    // Still never locked: after the wait, the right words work
    vi.setSystemTime((await stored()).tryAgainAt!);
    expect((await signIn("frog map tent")).status).toBe(200);
  });

  it("start over after the right words", async () => {
    await setUp();
    await signIn("no no no");
    await signIn("no no no");

    expect((await signIn("frog map tent")).status).toBe(200);

    expect(await stored()).toMatchObject({ wrongTries: 0 });
    expect(await stored()).not.toHaveProperty("tryAgainAt");
    expect((await signIn("no no no")).body).toEqual({ message: WRONG_WORDS });
  });

  it("slow down only that kid", async () => {
    await setUp();
    for (let i = 0; i < 3; i++) await signIn("no no no");

    expect((await signIn("frog map tent")).status).toBe(429);
    expect((await signIn("sun jet pond", FOX)).status).toBe(200);
  });

  it("checks only as many tries sent at once as tries sent one by one", async () => {
    await setUp();

    const answers = await Promise.all(Array.from({ length: 25 }, () => signIn("no no no")));

    // Each checked try is counted, so at most 3 can be checked before the wait
    const checked = answers.filter((res) => res.status === 401).length;
    expect(checked).toBeLessThanOrEqual(3);
    expect(answers.filter((res) => res.status === 429)).toHaveLength(25 - checked);
    expect((await stored()).wrongTries).toBe(checked);
  });
});

describe("a device the kid has signed in on before", () => {
  it("is remembered with a cookie that is no login", async () => {
    await setUp();

    const res = await signIn("frog map tent");

    const cookie = res.get("Set-Cookie")?.find((c) => c.startsWith(`${KNOWN_KIDS_COOKIE}=`));
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/Max-Age=31536000/);
    // It holds the kid's id and nothing else about them, and can't be used as a login
    const payload = JSON.parse(Buffer.from(knownCookie(res).split(".")[1], "base64url").toString());
    expect(payload).toMatchObject({ use: "known-kids", kids: [OTTER] });
    const asLogin = `session=${knownCookie(res).slice(KNOWN_KIDS_COOKIE.length + 1)}`;
    expect((await request(app).get("/Login").set("Cookie", asLogin)).status).toBe(401);
  });

  it("isn't slowed down by wrong tries sent from anywhere else", async () => {
    await setUp();
    const device = await onKnownDevice();
    for (let i = 0; i < 3; i++) await signIn("no no no");
    expect((await signIn("frog map tent")).status).toBe(429);

    const res = await signIn("frog map tent", OTTER, "BCD234", device);

    expect(res.status).toBe(200);
    // The wait other devices earned still stands for them
    expect((await signIn("frog map tent")).status).toBe(429);
  });

  it("has a count of its own, with a wait of 5 minutes at most", async () => {
    await setUp();
    const device = await onKnownDevice();
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-02T18:00:00Z") });

    for (let i = 0; i < 3; i++) await signIn("no no no", OTTER, "BCD234", device);
    expect((await signIn("frog map tent", OTTER, "BCD234", device)).body).toEqual({ message: TOO_SOON, waitSeconds: 5 });
    // Other devices aren't slowed by it either
    expect((await signIn("frog map tent")).status).toBe(200);

    for (let i = 0; i < 20; i++) {
      vi.setSystemTime((await stored()).knownTryAgainAt!);
      expect((await signIn("no no no", OTTER, "BCD234", device)).status).toBe(401);
    }
    expect((await stored()).knownTryAgainAt!.getTime() - Date.now()).toBe(LONGEST_KNOWN_WAIT_SECONDS * 1000);
    expect(LONGEST_KNOWN_WAIT_SECONDS).toBe(300);

    vi.setSystemTime((await stored()).knownTryAgainAt!);
    expect((await signIn("frog map tent", OTTER, "BCD234", device)).status).toBe(200);
  });

  it("knows each kid who signed in on it, and only them", async () => {
    await setUp();
    const afterOtter = await onKnownDevice();
    const both = knownCookie(await signIn("sun jet pond", FOX, "BCD234", afterOtter));
    for (let i = 0; i < 3; i++) {
      await signIn("no no no");
      await signIn("no no no", FOX);
    }

    expect((await signIn("frog map tent", OTTER, "BCD234", both)).status).toBe(200);
    expect((await signIn("sun jet pond", FOX, "BCD234", both)).status).toBe(200);
    // A device that only knows Otter is like any other device for Fox
    expect((await signIn("sun jet pond", FOX, "BCD234", afterOtter)).status).toBe(429);
  });

  it.each([
    ["a made-up cookie", `${KNOWN_KIDS_COOKIE}=${Buffer.from(JSON.stringify({ kids: [OTTER] })).toString("base64url")}`],
    ["a cookie signed with another secret", () => `${KNOWN_KIDS_COOKIE}=${jwt.sign({ kids: [OTTER] }, "not-our-secret")}`],
    ["a login token in its place", () => `${KNOWN_KIDS_COOKIE}=${tokenFor({ id: OTTER })}`],
  ])("doesn't take %s for one", async (_what, cookie) => {
    await setUp();
    for (let i = 0; i < 3; i++) await signIn("no no no");

    const res = await signIn("frog map tent", OTTER, "BCD234", typeof cookie === "string" ? cookie : cookie());

    expect(res.status).toBe(429);
  });

  it("keeps only so many kids, newest first", async () => {
    await setUp();
    const many = Array.from({ length: MAX_KNOWN_KIDS + 5 }, (_, i) => `kid-${String(i).padStart(8, "0")}-0000-0000-0000-000000000000`);
    const full = `${KNOWN_KIDS_COOKIE}=${jwt.sign({ use: "known-kids", kids: many }, jwtSecret())}`;

    const res = await signIn("frog map tent", OTTER, "BCD234", full);

    const payload = JSON.parse(Buffer.from(knownCookie(res).split(".")[1], "base64url").toString());
    expect(payload.kids).toHaveLength(MAX_KNOWN_KIDS);
    expect(payload.kids[0]).toBe(OTTER);
    expect(payload.kids[1]).toBe(many[0]);
  });
});
