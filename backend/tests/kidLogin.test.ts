import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { LONGEST_WAIT_SECONDS, NO_FAMILY, TOO_SOON, WRONG_WORDS, waitSecondsAfter } from "../controllers/kidLogin.js";
import { createUser, fieldsOf, sessionCookie, tokenFromLogin } from "./helpers.js";

// A kid signs in with their slip: the family's code, their picked name and
// their secret words. POST /auth/class, then POST /auth/kid. Only while the
// classCodes feature is on.

const OTTER = "kid-11111111-1111-1111-1111-111111111111";
const FOX = "kid-22222222-2222-2222-2222-222222222222";

const CODE = "BCDF2345";
const setUp = async () => {
  const parent = await createUser({ id: "google-parent-1", email: "parent1@example.com", role: "grownUp" });
  const family = await Class.create({ code: CODE, owner: parent._id, main: true, kidCount: 2 });
  const otter = await Profile.create({ id: OTTER, firstName: "Brave Otter", role: "kid", classId: family._id, secret: "frog map tent" });
  await Profile.create({ id: FOX, firstName: "Atlas Fox", role: "kid", classId: family._id, secret: "sun jet pond" });
  return { parent, family, otter };
};
const findFamily = (code: unknown) => request(app).post("/auth/class").send({ code } as object);
const signIn = (secret: unknown, kidId: unknown = OTTER, code: unknown = CODE) =>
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

    for (const res of [await findFamily(CODE), await signIn("frog map tent")]) {
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Not found" });
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  });
});

describe("POST /auth/class", () => {
  it("sends the kids' names, by name, for the right code, and nothing else about the family", async () => {
    await setUp();

    const res = await findFamily(CODE);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ kids: [{ id: FOX, name: "Atlas Fox" }, { id: OTTER, name: "Brave Otter" }] });
    expect(JSON.stringify(res.body)).not.toMatch(/frog|pond|owner|parent|example\.com|code/i);
  });

  it("takes the code in small letters, with spaces or a dash", async () => {
    await setUp();

    expect((await findFamily(" bcdf-2345 ")).status).toBe(200);
    expect((await findFamily("bcdf 2345")).status).toBe(200);
  });

  it.each([["BCDF2346"], [""], ["   "], [undefined], [234], [{ $gt: "" }], [[CODE]], ["B".repeat(41)]])(
    "sends no names for the code %j",
    async (code) => {
      await setUp();

      const res = await findFamily(code);

      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: NO_FAMILY });
    }
  );

  it("has no request limit that everyone shares, so nobody can shut the kids out", async () => {
    await setUp();
    await Promise.all(Array.from({ length: 700 }, () => findFamily("XXXXXXXX")));

    expect((await findFamily(CODE)).status).toBe(200);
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
    ["wrong words", "frog map tend", OTTER, CODE],
    ["the words in another order", "map frog tent", OTTER, CODE],
    ["another kid's words", "sun jet pond", OTTER, CODE],
    ["no words", "", OTTER, CODE],
    ["a kid who isn't there", "frog map tent", "kid-33333333-3333-3333-3333-333333333333", CODE],
    ["the wrong code", "frog map tent", OTTER, "BCDF2346"],
    ["no code", "frog map tent", OTTER, ""],
    ["a query instead of words", { $ne: "" }, OTTER, CODE],
    ["a query instead of a kid", "frog map tent", { $ne: "" }, CODE],
  ])("refuses %s, saying the same thing each time", async (_what, secret, kidId, code) => {
    await setUp();

    const res = await signIn(secret, kidId, code);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: WRONG_WORDS });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("remembers nothing on the device: the only cookie is the one-hour session", async () => {
    await setUp();

    const cookies = (await signIn("frog map tent")).get("Set-Cookie")!;

    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toMatch(/^session=.*Max-Age=3600;/);
  });

  it("never signs in a Google student or a teacher, whatever is sent", async () => {
    const { family } = await setUp();
    await createUser({ id: "google-user-9", email: "nine@example.com" });
    await Profile.updateOne({ id: "google-user-9" }, { $set: { classId: family._id, secret: "frog map tent" } });

    expect((await signIn("frog map tent", "google-user-9")).status).toBe(401);
  });
});

describe("wrong secret words", () => {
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

describe("a grown-up's New secret", () => {
  it("clears the wait, and only the new words work", async () => {
    const { parent } = await setUp();
    for (let i = 0; i < 3; i++) await signIn("no no no");
    expect((await signIn("frog map tent")).status).toBe(429);

    const renewed = await request(app).post(`/Family/kids/${OTTER}/secret`).set("Cookie", sessionCookie(parent)).send({});

    expect(renewed.status).toBe(200);
    expect((await signIn(renewed.body.secret)).status).toBe(200);
  });
});

describe("requests that aren't the site's own", () => {
  const kid = { code: CODE, kidId: OTTER, secret: "frog map tent" };

  it.each([["/auth/class"], ["/auth/kid"]])("%s refuses a form, as another website could send", async (path) => {
    await setUp();

    const res = await request(app).post(path).type("form").send(kid);

    expect(res.status).toBe(403);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it.each([["cross-site"], ["same-site"], ["none"]])("refuse JSON the browser says came from %s", async (site) => {
    await setUp();

    for (const path of ["/auth/class", "/auth/kid"]) {
      const res = await request(app).post(path).set("Sec-Fetch-Site", site).send(kid);
      expect(res.status).toBe(403);
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
    expect((await stored()).wrongTries).toBe(0);
  });

  it("takes the site's own JSON", async () => {
    await setUp();

    expect((await request(app).post("/auth/kid").set("Sec-Fetch-Site", "same-origin").send(kid)).status).toBe(200);
  });
});

describe("a kid's log-out", () => {
  it("ends only that device's session: the kid stays signed in elsewhere", async () => {
    await setUp();
    const here = `session=${tokenFromLogin(await signIn("frog map tent"))}`;
    const there = `session=${tokenFromLogin(await signIn("frog map tent"))}`;

    const res = await request(app).post("/Logout").set("Cookie", here);

    expect(res.status).toBe(200);
    expect(res.get("Set-Cookie")![0]).toMatch(/^session=;/);
    expect((await stored()).tokenVersion).toBe(0);
    expect((await request(app).get("/Login").set("Cookie", there)).status).toBe(200);
  });
});
