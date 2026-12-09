import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import jwt from "jsonwebtoken";
import type { Types } from "mongoose";
import { DEVICE_COOKIE, MAX_DEVICE_KIDS, MAX_KID_DEVICES, PAUSED_DEVICE_DATE, jwtSecret } from "../config/session.js";
import { Sentence } from "../models/sentences.js";
import {
  LONGEST_KNOWN_WAIT_SECONDS,
  LONGEST_WAIT_SECONDS,
  NOT_KNOWN,
  NO_FAMILY,
  PAUSED,
  TOO_SOON,
  WRONG_WORDS,
  waitSecondsAfter,
} from "../controllers/kidLogin.js";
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
    expect(fieldsOf(res.body.user)).toEqual(["firstName", "id", "isAdmin", "role", "seenRefreshers"]);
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

// --- The device cookie: a device that knows a kid ---

const DAY = 24 * 60 * 60 * 1000;
const START = new Date("2026-12-02T18:00:00Z");
const afterDays = (days: number) => vi.setSystemTime(new Date(START.getTime() + days * DAY));
const cookieOf = (res: request.Response, name: string) => res.get("Set-Cookie")?.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
const sessionOf = (res: request.Response) => cookieOf(res, "session")!;
// The kid signs in with their slip and says "Yes, it's ours": the device
// cookie a browser would now hold (with whatever it held before)
const knownDevice = async (kidId = OTTER, secret = "frog map tent", before = "", code = CODE) => {
  const session = sessionOf(await signIn(secret, kidId, code));
  const res = await request(app).post("/auth/device").set("Cookie", [session, before].filter(Boolean).join("; ")).send({});
  expect(res.status).toBe(200);
  return cookieOf(res, DEVICE_COOKIE)!;
};
const names = (device: string) => request(app).get("/auth/device").set("Cookie", device);
const tap = (device: string, kidId: unknown = OTTER, secret?: string) =>
  request(app).post("/auth/tap").set("Cookie", device).send({ kidId, secret } as object);
const entriesIn = (device: string) => (jwt.verify(device.split("=")[1], jwtSecret()) as { kids: object[] }).kids;

describe("a device that knows a kid", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: START }));

  it("holds the kid's id and a key in its cookie, and nothing else; the kid's list holds no key", async () => {
    await setUp();

    const device = await knownDevice();

    const entries = entriesIn(device) as { id: string; key: string }[];
    expect(entries).toHaveLength(1);
    expect(fieldsOf(entries[0])).toEqual(["id", "key"]);
    expect(entries[0].id).toBe(OTTER);
    const kid = await stored();
    expect(kid.devices).toHaveLength(1);
    expect(kid.devices[0]).toMatchObject({ by: "kid", until: new Date(START.getTime() + 30 * DAY) });
    expect(JSON.stringify(kid.devices)).not.toContain(entries[0].key);
    expect(device).not.toMatch(/frog|BCDF/);
  });

  it("is no login by itself", async () => {
    await setUp();
    const device = await knownDevice();

    expect((await request(app).get("/Login").set("Cookie", device)).status).toBe(401);
    expect((await request(app).get("/Login").set("Cookie", `session=${device.split("=")[1]}`)).status).toBe(401);
  });

  it("lists its kids by name, and a tap starts a one-hour session", async () => {
    await setUp();
    const device = await knownDevice(FOX, "sun jet pond", await knownDevice());

    const list = await names(device);
    expect(list.body).toEqual({
      kids: [
        { id: FOX, name: "Atlas Fox", private: false },
        { id: OTTER, name: "Brave Otter", private: false },
      ],
      oneFamily: true,
    });
    expect(JSON.stringify(list.body)).not.toMatch(/frog|pond|BCDF|key/i);

    const res = await tap(device);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: OTTER, firstName: "Brave Otter" });
    expect(res.get("Set-Cookie")!.find((c) => c.startsWith("session="))).toMatch(/Max-Age=3600;/);
    expect((await request(app).get("/Login").set("Cookie", sessionOf(res))).body.firstName).toBe("Brave Otter");
  });

  it("knows nobody with no cookie, and taps for nobody else", async () => {
    await setUp();
    const device = await knownDevice();

    expect((await names("")).body).toEqual({ kids: [] });
    for (const res of [await tap(""), await tap(device, FOX), await tap(device, { $ne: "" }), await tap(device, "google-parent-1")]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ message: NOT_KNOWN });
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  });

  it("lasts 30 days from its last use when the kid added it", async () => {
    await setUp();
    const device = await knownDevice();

    afterDays(7);
    expect((await tap(device)).status).toBe(200);
    afterDays(36); // 29 days after that tap
    expect((await tap(device)).status).toBe(200);
    afterDays(67); // 31 days after the last one
    expect((await tap(device)).status).toBe(401);
    expect((await names(device)).body).toEqual({ kids: [] });
  });

  it("lasts a year from its last use when a grown-up set it up", async () => {
    await setUp();
    const device = await knownDevice();
    await Profile.updateOne({ id: OTTER }, { $set: { "devices.0.by": "grownUp", "devices.0.until": new Date(START.getTime() + 365 * DAY) } });

    afterDays(100);
    const used = await tap(device);
    expect(used.status).toBe(200);
    expect((await stored()).devices[0].until).toEqual(new Date(START.getTime() + 465 * DAY));
    // Each tap sends the cookie again, so a device in use keeps working
    // past the longest a browser keeps one cookie
    const fresh = cookieOf(used, DEVICE_COOKIE)!;
    afterDays(464);
    expect((await tap(fresh)).status).toBe(200);
    afterDays(464 + 366);
    expect((await tap(fresh)).status).toBe(401);
  });

  it("starts nothing with a forged cookie", async () => {
    await setUp();
    const device = await knownDevice();
    const [real] = entriesIn(device) as { id: string; key: string }[];
    const sign = (payload: object, secret = jwtSecret()) => `${DEVICE_COOKIE}=${jwt.sign(payload, secret)}`;

    for (const forged of [
      sign({ use: "device", kids: [{ id: OTTER, key: "guess" }] }),
      sign({ use: "device", kids: [real] }, "another-secret"),
      sign({ kids: [real] }), // not marked as a device cookie
      sign({ id: OTTER, v: 0 }), // a login token
      `${DEVICE_COOKIE}=nonsense`,
    ]) {
      expect((await tap(forged)).status).toBe(401);
      expect((await names(forged)).body).toEqual({ kids: [] });
    }
  });

  it("lets two taps at once both in", async () => {
    await setUp();
    const device = await knownDevice();

    const answers = await Promise.all([tap(device), tap(device)]);

    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    expect((await stored()).devices).toHaveLength(1);
  });

  it("stops working everywhere, copies too, once the grown-up signs the kid out on every device", async () => {
    const { parent } = await setUp();
    const device = await knownDevice();
    const copy = device;
    const session = sessionOf(await tap(copy));
    expect((await tap(copy)).status).toBe(200);

    const res = await request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(parent));

    expect(res.status).toBe(200);
    expect((await stored()).devices).toEqual([]);
    expect((await tap(device)).status).toBe(401);
    expect((await tap(copy)).status).toBe(401);
    expect((await request(app).get("/Login").set("Cookie", session)).status).toBe(401);
    // Their secret words still work
    expect((await signIn("frog map tent")).status).toBe(200);
  });

  it("is only signed out everywhere by the kid's own grown-up", async () => {
    await setUp();
    await knownDevice();
    const other = await createUser({ id: "google-parent-2", email: "parent2@example.com", role: "grownUp" });

    expect((await request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(other))).status).toBe(404);
    expect((await request(app).delete(`/Family/kids/${OTTER}/devices`)).status).toBe(401);
    expect((await stored()).devices).toHaveLength(1);
  });

  it("stops working after New secret", async () => {
    const { parent } = await setUp();
    const device = await knownDevice();

    await request(app).post(`/Family/kids/${OTTER}/secret`).set("Cookie", sessionCookie(parent)).send({});

    expect((await tap(device)).status).toBe(401);
  });

  it("doesn't get a kid of a family paused a moment ago in, while its entry still lasts", async () => {
    const { family } = await setUp();
    const device = await knownDevice();
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    expect((await tap(device)).status).toBe(401);
    expect((await names(device)).body).toEqual({ kids: [] });
  });

  it("asks a kid whose notebook is kept private for their secret words too", async () => {
    await setUp();
    const device = await knownDevice();
    await Profile.updateOne({ id: OTTER }, { $set: { keepPrivate: true } });

    expect((await names(device)).body.kids).toEqual([{ id: OTTER, name: "Brave Otter", private: true }]);
    expect((await tap(device)).status).toBe(401);
    expect((await tap(device, OTTER, "sun jet pond")).body).toEqual({ message: WRONG_WORDS });
    expect((await tap(device, OTTER, " Frog MAP tent")).status).toBe(200);
  });

  it("has a wrong-try count of its own, 5 minutes at most, that tries from elsewhere don't touch", async () => {
    await setUp();
    const device = await knownDevice();
    const here = (secret: string) => request(app).post("/auth/kid").set("Cookie", device).send({ code: CODE, kidId: OTTER, secret });

    // Wrong tries from a device that doesn't know the kid
    for (let i = 0; i < 6; i++) {
      vi.setSystemTime((await stored()).tryAgainAt ?? new Date());
      await signIn("no no no");
    }
    expect((await signIn("frog map tent")).status).toBe(429);
    // The kid's own device isn't held up
    expect((await here("frog map tent")).status).toBe(200);
    expect((await stored()).wrongTries).toBe(6);

    // Its own count: never more than 5 minutes
    for (let i = 0; i < 20; i++) {
      vi.setSystemTime((await stored()).knownTryAgainAt ?? new Date());
      expect((await here("no no no")).status).toBe(401);
    }
    expect((await stored()).knownTryAgainAt!.getTime() - Date.now()).toBe(LONGEST_KNOWN_WAIT_SECONDS * 1000);
    expect(LONGEST_KNOWN_WAIT_SECONDS).toBe(300);
  });

  // A kid's own "Yes, it's ours" pushes nobody out: a grown-up may have set
  // the device up for those kids. (A grown-up's number still drops the
  // oldest: grownUpNumber.test.ts.)
  const moreKids = async (family: { _id: Types.ObjectId }, count: number, device: string) => {
    for (let n = 0; n < count; n++) {
      const id = `kid-0000000${n}-0000-0000-0000-000000000000`;
      await Profile.create({ id, firstName: `Kid ${n}`, role: "kid", classId: family._id, secret: "red fox den" });
      device = await knownDevice(id, "red fox den", device);
    }
    return device;
  };
  const NINTH = "kid-99999999-0000-0000-0000-000000000000";
  const ninthSaysYes = async (family: { _id: Types.ObjectId }, device: string) => {
    await Profile.create({ id: NINTH, firstName: "Kid 9", role: "kid", classId: family._id, secret: "red fox den" });
    const session = sessionOf(await signIn("red fox den", NINTH));
    return request(app).post("/auth/device").set("Cookie", `${session}; ${device}`).send({});
  };

  it(`knows ${MAX_DEVICE_KIDS} kids at most: one more kid's yes is refused, and all ${MAX_DEVICE_KIDS} stay`, async () => {
    const { family } = await setUp();
    const device = await moreKids(family, MAX_DEVICE_KIDS - 1, await knownDevice());

    const res = await ninthSaysYes(family, device);

    expect(res.status).toBe(401);
    expect(cookieOf(res, DEVICE_COOKIE)).toBeUndefined();
    expect((await Profile.findOne({ id: NINTH }).lean())?.devices).toEqual([]);
    const known = (await names(device)).body.kids.map((kid: { name: string }) => kid.name);
    expect(known).toHaveLength(MAX_DEVICE_KIDS);
    expect(known).toContain("Brave Otter");
    expect((await tap(device)).status).toBe(200);
  });

  it("lets a kid the full device already knows say yes again, for one fresh key", async () => {
    const { family } = await setUp();
    const device = await moreKids(family, MAX_DEVICE_KIDS - 1, await knownDevice());

    const again = await knownDevice(OTTER, "frog map tent", device);

    expect(entriesIn(again)).toHaveLength(MAX_DEVICE_KIDS);
    expect((await stored()).devices).toHaveLength(1);
    expect((await tap(device)).status).toBe(401);
    expect((await tap(again)).status).toBe(200);
  });

  it("doesn't count a name a tap no longer works for, and takes it out of the cookie", async () => {
    const { family } = await setUp();
    const device = await moreKids(family, MAX_DEVICE_KIDS - 1, await knownDevice());
    // "Sign out on every device" for the first kid
    await Profile.updateOne({ id: OTTER }, { $set: { devices: [] }, $inc: { tokenVersion: 1 } });

    const res = await ninthSaysYes(family, device);

    expect(res.status).toBe(200);
    const after = cookieOf(res, DEVICE_COOKIE)!;
    expect(entriesIn(after)).toHaveLength(MAX_DEVICE_KIDS);
    expect(JSON.stringify(entriesIn(after))).not.toContain(OTTER);
    expect((await tap(after, NINTH)).status).toBe(200);
  });

  it(`is one of ${MAX_KID_DEVICES} at most for a kid: the oldest one a kid made goes`, async () => {
    await setUp();
    const first = await knownDevice();
    for (let n = 0; n < MAX_KID_DEVICES; n++) await knownDevice();

    expect((await stored()).devices).toHaveLength(MAX_KID_DEVICES);
    expect((await tap(first)).status).toBe(401);
  });

  // A grown-up's "Yes, it's ours" lasts a year; a kid's lasts 30 days
  const madeByGrownUp = (filter: object = {}) =>
    Profile.updateOne({ id: OTTER }, { $set: { "devices.$[each].by": "grownUp" } }, { arrayFilters: [{ "each.keyHash": { $exists: true }, ...filter }] });

  it("never pushes off a device a grown-up set up, however many the kid adds", async () => {
    await setUp();
    const grownUps = await knownDevice();
    await madeByGrownUp();
    const kids = await knownDevice();
    for (let n = 0; n < MAX_KID_DEVICES; n++) await knownDevice();

    const { devices } = await stored();
    expect(devices).toHaveLength(MAX_KID_DEVICES);
    expect(devices.filter((device) => device.by === "grownUp")).toHaveLength(1);
    expect((await tap(grownUps)).status).toBe(200);
    expect((await tap(kids)).status).toBe(401);
  });

  it("takes the oldest kid-made one from the middle of the list, and keeps the order of the rest", async () => {
    await setUp();
    for (let n = 0; n < MAX_KID_DEVICES; n++) await knownDevice();
    // A grown-up's, a grown-up's, a kid's, a grown-up's, then kids'
    const before = (await stored()).devices;
    const grownUps = [0, 1, 3].map((at) => before[at].keyHash);
    await madeByGrownUp({ "each.keyHash": { $in: grownUps } });

    await knownDevice();

    const after = (await stored()).devices.map((device) => device.keyHash);
    expect(after.slice(0, MAX_KID_DEVICES - 1)).toEqual(before.map((device) => device.keyHash).filter((_, at) => at !== 2));
    expect(after).toHaveLength(MAX_KID_DEVICES);
  });

  it("adds nothing, and leaves the cookie alone, when every place is a grown-up's", async () => {
    await setUp();
    for (let n = 0; n < MAX_KID_DEVICES; n++) await knownDevice();
    await madeByGrownUp();
    const before = (await stored()).devices;

    const session = sessionOf(await signIn("frog map tent"));
    const res = await request(app).post("/auth/device").set("Cookie", session).send({});

    expect(res.status).toBe(401);
    expect(cookieOf(res, DEVICE_COOKIE)).toBeUndefined();
    expect((await stored()).devices).toEqual(before);
  });

  it("changes nothing on a device a grown-up set up for this kid", async () => {
    await setUp();
    const device = await knownDevice();
    await madeByGrownUp();
    const before = (await stored()).devices;

    const session = sessionOf(await signIn("frog map tent"));
    const res = await request(app).post("/auth/device").set("Cookie", `${session}; ${device}`).send({});

    expect(res.status).toBe(200);
    expect(cookieOf(res, DEVICE_COOKIE)).toBeUndefined();
    expect((await stored()).devices).toEqual(before);
    expect((await tap(device)).status).toBe(200);
  });

  it("keeps to the most, and keeps a grown-up's device, when yeses come at once", async () => {
    await setUp();
    const grownUps = await knownDevice();
    await madeByGrownUp();
    for (let n = 0; n < MAX_KID_DEVICES - 2; n++) await knownDevice();
    const session = sessionOf(await signIn("frog map tent"));

    const sent = await Promise.all([1, 2, 3, 4].map(() => request(app).post("/auth/device").set("Cookie", session).send({})));

    expect(sent.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    const { devices } = await stored();
    expect(devices).toHaveLength(MAX_KID_DEVICES);
    expect((await tap(grownUps)).status).toBe(200);
  });

  it("gets one fresh key when the kid says yes again, not a second entry", async () => {
    await setUp();
    const device = await knownDevice();

    const again = await knownDevice(OTTER, "frog map tent", device);

    expect(entriesIn(again)).toHaveLength(1);
    expect((await stored()).devices).toHaveLength(1);
    expect((await tap(device)).status).toBe(401);
    expect((await tap(again)).status).toBe(200);
  });
});

describe("Yes, it's ours", () => {
  it("is only for a signed-in kid", async () => {
    const { parent } = await setUp();

    expect((await request(app).post("/auth/device").send({})).status).toBe(401);
    const res = await request(app).post("/auth/device").set("Cookie", sessionCookie(parent)).send({});
    expect(res.status).toBe(403);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});

describe("Yes, it's ours, sent as the grown-up signs the kid out everywhere", () => {
  it.each([
    ["Sign out on every device", (id: string) => request(app).delete(`/Family/kids/${id}/devices`)],
    ["New secret", (id: string) => request(app).post(`/Family/kids/${id}/secret`).send({})],
  ])("adds no device once %s has landed, even if the session was checked just before", async (_what, signOut) => {
    const { parent } = await setUp();
    const session = sessionOf(await signIn("frog map tent"));
    // The sign-out lands after the session check and before the device is
    // added: the kid's profile is looked up once more in between (kidOnly)
    const exists = Profile.exists.bind(Profile);
    const spy = vi.spyOn(Profile, "exists").mockImplementationOnce((...args: Parameters<typeof Profile.exists>) => {
      const found = exists(...args);
      return {
        then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
          signOut(OTTER)
            .set("Cookie", sessionCookie(parent))
            .then(() => found)
            .then(resolve, reject),
      } as ReturnType<typeof Profile.exists>;
    });

    const res = await request(app).post("/auth/device").set("Cookie", session).send({});
    spy.mockRestore();

    expect(res.status).toBe(401);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect((await stored()).devices).toEqual([]);
  });
});

describe("Forget me on this computer", () => {
  it("forgets the signed-in kid on this device only, and ends its session's cookie", async () => {
    await setUp();
    const elsewhere = await knownDevice();
    const device = await knownDevice(FOX, "sun jet pond", await knownDevice());
    const session = sessionOf(await tap(device));

    const res = await request(app).post("/auth/device/forget").set("Cookie", `${session}; ${device}`).send({});

    expect(res.status).toBe(200);
    expect(res.get("Set-Cookie")!.some((c) => c.startsWith("session=;"))).toBe(true);
    const after = cookieOf(res, DEVICE_COOKIE)!;
    expect((await names(after)).body.kids).toEqual([{ id: FOX, name: "Atlas Fox", private: false }]);
    // A copy of the old cookie no longer works for the kid here...
    expect((await tap(device)).status).toBe(401);
    // ...the other kid is still known here, and this kid is still known elsewhere
    expect((await tap(device, FOX)).status).toBe(200);
    expect((await tap(elsewhere)).status).toBe(200);
  });

  it("clears the cookie when nobody is left, and nobody can forget someone else", async () => {
    const { parent } = await setUp();
    const device = await knownDevice();
    const fox = sessionOf(await signIn("sun jet pond", FOX));

    // Another kid, a grown-up and nobody at all: the kid stays known
    await request(app).post("/auth/device/forget").set("Cookie", `${fox}; ${device}`).send({});
    expect((await request(app).post("/auth/device/forget").set("Cookie", `${sessionCookie(parent)}; ${device}`).send({})).status).toBe(403);
    expect((await request(app).post("/auth/device/forget").set("Cookie", device).send({})).status).toBe(401);
    expect((await tap(device)).status).toBe(200);

    const res = await request(app).post("/auth/device/forget").set("Cookie", `${sessionOf(await tap(device))}; ${device}`).send({});
    expect(res.get("Set-Cookie")!.some((c) => c.startsWith(`${DEVICE_COOKIE}=;`))).toBe(true);
    expect((await stored()).devices).toEqual([]);
  });
});

// "Forget me" takes the device off the kid's list. A session from before it
// (a copy of its cookie, say) must not be able to put a device back.
describe("Yes, it's ours, after Forget me on this computer", () => {
  const yes = (session: string, device = "") => request(app).post("/auth/device").set("Cookie", [session, device].filter(Boolean).join("; ")).send({});
  const forget = (session: string, device: string) => request(app).post("/auth/device/forget").set("Cookie", `${session}; ${device}`).send({});

  it("is refused for a session from before it, and adds nothing", async () => {
    await setUp();
    const device = await knownDevice();
    const session = sessionOf(await tap(device));

    await forget(session, device);
    const res = await yes(session);

    expect(res.status).toBe(401);
    expect(cookieOf(res, DEVICE_COOKIE)).toBeUndefined();
    expect((await stored()).devices).toEqual([]);
    // The old session still reads and writes for its hour, as a kid's log-out leaves it
    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(200);
  });

  it("works for a sign-in after it, even in the same second", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
    await setUp();
    const device = await knownDevice();
    await forget(sessionOf(await tap(device)), device);

    const res = await yes(sessionOf(await signIn("frog map tent")));

    expect(res.status).toBe(200);
    // A tap carries the new count too: its session can say yes on another device
    const tapped = await tap(cookieOf(res, DEVICE_COOKIE)!);
    expect(tapped.status).toBe(200);
    expect((await yes(sessionOf(tapped))).status).toBe(200);
  });

  it("holds the kid's other signed-in devices back only until their next sign-in", async () => {
    await setUp();
    const device = await knownDevice();
    const elsewhere = sessionOf(await signIn("frog map tent"));

    await forget(sessionOf(await tap(device)), device);

    expect((await yes(elsewhere)).status).toBe(401);
    expect((await yes(sessionOf(await signIn("frog map tent")))).status).toBe(200);
  });

  it("changes nothing when this device never knew the kid", async () => {
    await setUp();
    const elsewhere = sessionOf(await signIn("frog map tent"));
    const here = sessionOf(await signIn("frog map tent"));

    const res = await request(app).post("/auth/device/forget").set("Cookie", here).send({});

    expect(res.status).toBe(200);
    expect((await yes(elsewhere)).status).toBe(200);
  });

  it("changes nothing when this device's key is on no list", async () => {
    await setUp();
    const device = await knownDevice();
    const elsewhere = sessionOf(await signIn("frog map tent"));
    const here = sessionOf(await tap(device));
    await Profile.collection.updateOne({ id: OTTER }, { $set: { devices: [] } });

    const res = await forget(here, device);

    expect(res.status).toBe(200);
    expect((await stored()).forgets).toBeUndefined();
    expect((await yes(elsewhere)).status).toBe(200);
  });

  it("counts a session and a profile from before this count as 0", async () => {
    await setUp();
    await Profile.collection.updateOne({ id: OTTER }, { $unset: { forgets: "" } });
    const old = `session=${jwt.sign({ id: OTTER, v: 0 }, jwtSecret(), { expiresIn: 3600 })}`;

    expect((await yes(old)).status).toBe(200);
  });
});

describe("device requests that aren't the site's own", () => {
  it("are refused, and change nothing", async () => {
    await setUp();
    const device = await knownDevice();
    const session = sessionOf(await tap(device));
    const both = `${session}; ${device}`;

    const answers = [
      await request(app).get("/auth/device").set("Cookie", device).set("Sec-Fetch-Site", "cross-site"),
      await request(app).post("/auth/tap").set("Cookie", device).set("Sec-Fetch-Site", "cross-site").send({ kidId: OTTER }),
      await request(app).post("/auth/tap").set("Cookie", device).type("form").send({ kidId: OTTER }),
      await request(app).post("/auth/device").set("Cookie", both).set("Sec-Fetch-Site", "cross-site").send({}),
      await request(app).post("/auth/device").set("Cookie", both).type("form").send({}),
      await request(app).post("/auth/device/forget").set("Cookie", both).set("Sec-Fetch-Site", "cross-site").send({}),
      await request(app).post("/auth/device/forget").set("Cookie", both).type("form").send({}),
    ];

    for (const res of answers) {
      expect(res.status).toBe(403);
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
    expect((await stored()).devices).toHaveLength(1);
    expect((await request(app).get("/auth/device").set("Cookie", device).set("Sec-Fetch-Site", "same-origin")).status).toBe(200);
  });

  it("answer Not found with the feature off", async () => {
    await setUp();
    const device = await knownDevice();
    vi.stubEnv("FEATURES", "senseCoach");

    for (const res of [await names(device), await tap(device), await request(app).post("/auth/device").send({}), await request(app).post("/auth/device/forget").send({})]) {
      expect(res.status).toBe(404);
    }
  });
});

// Task 17: the owner pauses a family. The whole of it, as the pause does it
// (17c): the mark, then each kid's entries that still last get the pause's
// date and their sessions end.
const pause = async (familyId: Types.ObjectId) => {
  await Class.updateOne({ _id: familyId }, { $set: { paused: true }, $unset: { number: 1 } });
  await Profile.updateMany(
    { classId: familyId },
    { $set: { "devices.$[live].until": PAUSED_DEVICE_DATE }, $inc: { tokenVersion: 1 } },
    { arrayFilters: [{ "live.until": { $gt: new Date() } }] }
  );
};
const refusedAsPaused = (res: request.Response) => {
  expect(res.status).toBe(403);
  expect(res.body).toEqual({ message: PAUSED, paused: true });
  expect(res.headers["set-cookie"]).toBeUndefined();
};

describe("a paused family: the slip", () => {
  it("lists no names and checks no words, and says why", async () => {
    const { family } = await setUp();
    await pause(family._id);

    refusedAsPaused(await findFamily(CODE));
    refusedAsPaused(await signIn("frog map tent"));
    refusedAsPaused(await signIn("not the words"));
    refusedAsPaused(await signIn("frog map tent", "kid-nobody"));
    expect((await stored()).wrongTries ?? 0).toBe(0);
    expect((await stored()).signedIn).not.toBe(true);
  });

  it("gets nobody in when the pause lands after the family was read", async () => {
    const { family } = await setUp();
    // The kid's profile is read after the family: the pause lands then
    const findOne = Profile.findOne.bind(Profile);
    const spy = vi.spyOn(Profile, "findOne").mockImplementationOnce((...args: Parameters<typeof Profile.findOne>) => {
      const found = findOne(...args).select("+secret").lean();
      const then = (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
        Class.updateOne({ _id: family._id }, { $set: { paused: true } }).then(() => found).then(resolve, reject);
      return { select: () => ({ lean: () => ({ then }) }) } as never;
    });

    const res = await signIn("frog map tent");
    spy.mockRestore();

    refusedAsPaused(res);
  });

  it("works as before for a family that isn't paused", async () => {
    await setUp();
    const other = await createUser({ id: "google-parent-2", email: "parent2@example.com", role: "grownUp" });
    const theirs = await Class.create({ code: "GHJK6789", owner: other._id, main: true });
    await pause(theirs._id);

    expect((await findFamily(CODE)).status).toBe(200);
    expect((await signIn("frog map tent")).status).toBe(200);
  });
});

describe("a paused family: a device that knew the kid", () => {
  it("still shows the name, marked paused, and a tap says why and keeps the name", async () => {
    const { family } = await setUp();
    const device = await knownDevice();
    await pause(family._id);

    expect((await names(device)).body).toEqual({ kids: [{ id: OTTER, name: "Brave Otter", private: false, paused: true }] });
    refusedAsPaused(await tap(device));
    // ...and nothing about the device's entry changed
    expect((await stored()).devices?.[0].until).toEqual(PAUSED_DEVICE_DATE);
  });

  it("says why before it asks a kid with a private notebook for their words", async () => {
    const { family } = await setUp();
    const device = await knownDevice();
    await Profile.updateOne({ id: OTTER }, { $set: { keepPrivate: true } });
    await pause(family._id);

    refusedAsPaused(await tap(device, OTTER, "not the words"));
    expect((await stored()).knownWrongTries ?? 0).toBe(0);
  });

  it("tells a bare id, or a device with another key, nothing", async () => {
    const { family } = await setUp();
    const device = await knownDevice();
    await pause(family._id);
    const otherKey = `${DEVICE_COOKIE}=${jwt.sign({ use: "device", kids: [{ id: OTTER, key: "not-the-key" }] }, jwtSecret())}`;

    for (const res of [await tap("", OTTER), await tap(otherKey)]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ message: NOT_KNOWN });
    }
    expect((await names(otherKey)).body).toEqual({ kids: [] });
  });

  it("keeps a device the grown-up signed out on purpose forgotten: no name, no reason", async () => {
    const { parent, family } = await setUp();
    const device = await knownDevice();
    await pause(family._id);

    const res = await request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(parent));
    expect(res.status).toBe(200);

    expect((await names(device)).body).toEqual({ kids: [] });
    expect((await tap(device)).status).toBe(401);
  });

  it("shows no name on a device whose entry had run out by itself before the pause", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: START });
    const { family } = await setUp();
    const device = await knownDevice();
    afterDays(31);
    await pause(family._id);

    expect((await names(device)).body).toEqual({ kids: [] });
    expect((await tap(device)).status).toBe(401);
  });

  it("doesn't count a paused name when it works out whether the device is one family's", async () => {
    const { family } = await setUp();
    const other = await createUser({ id: "google-parent-2", email: "parent2@example.com", role: "grownUp" });
    const theirs = await Class.create({ code: "GHJK6789", owner: other._id, main: true, kidCount: 1 });
    const OWL = "kid-33333333-3333-3333-3333-333333333333";
    await Profile.create({ id: OWL, firstName: "Quiet Owl", role: "kid", classId: theirs._id, secret: "ant box cup" });
    const device = await knownDevice(OWL, "ant box cup", await knownDevice(), "GHJK6789");

    expect((await names(device)).body.oneFamily).toBeUndefined();
    await pause(theirs._id);

    const res = await names(device);
    expect(res.body.kids.map((kid: { name: string; paused?: true }) => [kid.name, kid.paused])).toEqual([["Brave Otter", undefined], ["Quiet Owl", true]]);
    expect(res.body.oneFamily).toBe(true);

    await pause(family._id);
    expect((await names(device)).body.oneFamily).toBeUndefined();
  });

  it("gets no kid in by a tap after the unpause, until a badge is used", async () => {
    const { family } = await setUp();
    const device = await knownDevice();
    await pause(family._id);
    await Class.updateOne({ _id: family._id }, { $set: { paused: false } });

    expect((await names(device)).body).toEqual({ kids: [] });
    const res = await tap(device);
    expect(res.status).toBe(401);
    expect(res.headers["set-cookie"]).toBeUndefined();

    expect((await signIn("frog map tent")).status).toBe(200);
  });
});

describe("a paused family: Yes, it's ours and writing", () => {
  it("remembers no device for a kid whose family was paused after they signed in", async () => {
    const { family } = await setUp();
    const session = sessionOf(await signIn("frog map tent"));
    // Only the mark so far: the pause hasn't reached the kid's sessions
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    refusedAsPaused(await request(app).post("/auth/device").set("Cookie", session).send({}));
    expect((await stored()).devices ?? []).toEqual([]);
  });

  it("leaves no device that still lasts when the whole pause lands as Yes, it's ours is checked", async () => {
    const { family } = await setUp();
    const session = sessionOf(await signIn("frog map tent"));
    // The pause lands after the session check, as the kid is looked up (kidOnly)
    const exists = Profile.exists.bind(Profile);
    const spy = vi.spyOn(Profile, "exists").mockImplementationOnce((...args: Parameters<typeof Profile.exists>) => {
      const found = exists(...args);
      const then = (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
        pause(family._id).then(() => found).then(resolve, reject);
      return { then } as ReturnType<typeof Profile.exists>;
    });

    const res = await request(app).post("/auth/device").set("Cookie", session).send({});
    spy.mockRestore();

    refusedAsPaused(res);
    expect((await stored()).devices ?? []).toEqual([]);
  });

  it("saves and edits nothing for a kid of a paused family, and says why", async () => {
    const { family } = await setUp();
    const session = sessionOf(await signIn("frog map tent"));
    const saved = await request(app).post("/MyPage").set("Cookie", session).send({ from: OTTER, title: "day1", show: "Frost bit my fingers." });
    expect(saved.status).toBeLessThan(300);
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    const more = await request(app).post("/MyPage").set("Cookie", session).send({ from: OTTER, title: "day2", show: "Rain drummed." });
    const edited = await request(app).patch("/MyPage").set("Cookie", session).send({ from: OTTER, title: "day1", show: "Frost bit my nose." });

    for (const res of [more, edited]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: PAUSED, paused: true });
    }
    expect((await Sentence.find({ GID: OTTER }).lean()).map((each) => each.show)).toEqual(["Frost bit my fingers."]);
  });

  it("ends a signed-in kid's session when the whole pause has run", async () => {
    const { family } = await setUp();
    const session = sessionOf(await signIn("frog map tent"));
    await pause(family._id);

    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(401);
  });
});
