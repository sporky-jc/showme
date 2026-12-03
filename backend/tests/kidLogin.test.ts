import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { CLASS_CODE_REQUESTS_PER_MINUTE } from "../middlewares/rateLimit.js";
import { LONGEST_WAIT_SECONDS, NO_CLASS, TOO_SOON, WRONG_WORDS, waitSecondsAfter } from "../controllers/kidLogin.js";
import { createAdmin, createUser, fieldsOf, tokenFromLogin } from "./helpers.js";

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
const signIn = (secret: unknown, kidId: unknown = OTTER, code: unknown = "BCD234") =>
  request(app).post("/auth/kid").send({ code, kidId, secret } as object);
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

  it("takes only so many requests a minute from everyone together", async () => {
    await setUp();
    for (let i = 0; i < CLASS_CODE_REQUESTS_PER_MINUTE; i++) await findClass("XXXXXX");

    const res = await findClass("BCD234");

    expect(res.status).toBe(429);
    expect(res.body).toEqual({ message: "Too many sign-ins right now. Wait a minute, then try again." });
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

describe("wrong secret words", () => {
  it("waits 5 seconds after the third, then longer, and never more than a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 50].map(waitSecondsAfter)).toEqual([0, 0, 5, 10, 20, 40, 60, 60, 60]);
    expect(LONGEST_WAIT_SECONDS).toBe(60);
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
