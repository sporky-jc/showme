import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../app.js";
import Class, { NUMBER_MINUTES, NUMBER_TRIES } from "../models/class.js";
import Profile from "../models/profile.js";
import { DEVICE_COOKIE, MAX_DEVICE_KIDS, PAUSED_DEVICE_DATE, jwtSecret } from "../config/session.js";
import { NUMBER_REFUSED, PAUSED } from "../controllers/kidLogin.js";
import { createUser, sessionCookie } from "./helpers.js";
import { sameHash } from "../utils/familyNumber.js";

// The compare is watched (and still does its work), so a test can count how
// many tries a number was actually looked at for
vi.mock("../utils/familyNumber.js", async (original) => {
  const real = await original<typeof import("../utils/familyNumber.js")>();
  return { ...real, sameHash: vi.fn(real.sameHash) };
});

// A number from the grown-up (spec/SPEC-family-sign-up.md, task 16): the
// grown-up gets a 6-digit number on My kids, and a kid types it on their
// device to get in with no secret words. "Just this once" leaves nothing on
// the device; "This is our device" makes the device know the ticked kids.

const OTTER = "kid-11111111-1111-1111-1111-111111111111";
const FOX = "kid-22222222-2222-2222-2222-222222222222";
const OWL = "kid-33333333-3333-3333-3333-333333333333";
const CODE = "BCDF2345";
const OTHER_CODE = "GHJK6789";

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const START = new Date("2026-12-07T18:00:00Z");
const at = (ms: number) => vi.setSystemTime(new Date(START.getTime() + ms));

const setUp = async () => {
  const parent = await createUser({ id: "google-parent-1", email: "parent1@example.com", role: "grownUp" });
  const family = await Class.create({ code: CODE, owner: parent._id, main: true, kidCount: 2 });
  await Profile.create({ id: OTTER, firstName: "Brave Otter", role: "kid", classId: family._id, secret: "frog map tent" });
  await Profile.create({ id: FOX, firstName: "Atlas Fox", role: "kid", classId: family._id, secret: "sun jet pond" });
  return { parent, family };
};
// Another grown-up's family, with one kid
const setUpOther = async () => {
  const other = await createUser({ id: "google-parent-2", email: "parent2@example.com", role: "grownUp" });
  const family = await Class.create({ code: OTHER_CODE, owner: other._id, main: true, kidCount: 1 });
  await Profile.create({ id: OWL, firstName: "Quiet Owl", role: "kid", classId: family._id, secret: "ant box cup" });
  return { other, family };
};

const getNumber = (parent: { id: string }, familyId: unknown, body: object) =>
  request(app).post(`/Family/${String(familyId)}/number`).set("Cookie", sessionCookie(parent)).send(body);
const numberFor = async (parent: { id: string }, familyId: unknown, kind: "once" | "ours", kidIds: string[]) => {
  const res = await getNumber(parent, familyId, { kind, kidIds });
  expect(res.status).toBe(201);
  return res.body.number as string;
};
const useNumber = (body: object, cookie = "") => request(app).post("/auth/number").set("Cookie", cookie).send(body);
const myFamily = async (parent: { id: string }) =>
  (await request(app).get("/Family").set("Cookie", sessionCookie(parent))).body[0];
const stored = async (id = OTTER) => (await Profile.findOne({ id }).lean())!;
const storedFamily = async (code = CODE) => (await Class.findOne({ code }).lean())!;

const cookieOf = (res: request.Response, name: string) => res.get("Set-Cookie")?.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
const entriesIn = (device: string) => (jwt.verify(device.split("=")[1], jwtSecret()) as { kids: { id: string; key: string }[] }).kids;
const names = (device: string) => request(app).get("/auth/device").set("Cookie", device);
// A device that already knows these kids (as a kid's "Yes, it's ours"
// would have left it), built straight in the database
const knownBy = async (ids: string[]) => {
  const entries = ids.map((id) => ({ id, key: randomBytes(32).toString("base64url") }));
  for (const entry of entries) {
    const keyHash = createHash("sha256").update(entry.key).digest("hex");
    await Profile.updateOne({ id: entry.id }, { $push: { devices: { keyHash, until: new Date(Date.now() + 30 * DAY), by: "kid" } } });
  }
  return `${DEVICE_COOKIE}=${jwt.sign({ use: "device", kids: entries }, jwtSecret())}`;
};

beforeEach(() => {
  vi.stubEnv("FEATURES", "classCodes");
  vi.useFakeTimers({ toFake: ["Date"], now: START });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("a grown-up gets a number", () => {
  it("gets 6 digits that last 30 minutes, kept scrambled; My kids says one is live but never shows it", async () => {
    const { parent, family } = await setUp();

    const res = await getNumber(parent, family._id, { kind: "once", kidIds: [OTTER] });

    expect(res.status).toBe(201);
    expect(res.body.number).toMatch(/^\d{6}$/);
    expect(new Date(res.body.until).getTime()).toBe(START.getTime() + NUMBER_MINUTES * MINUTE);
    const saved = JSON.stringify(await storedFamily());
    expect(saved).not.toContain(res.body.number);
    expect(saved).not.toContain(createHash("sha256").update(res.body.number).digest("hex"));
    const mine = await myFamily(parent);
    expect(mine.number).toEqual({ live: true, until: res.body.until, died: false });
    expect(JSON.stringify(mine)).not.toContain(res.body.number);
  });

  it("is one live number a family: a new one ends the old", async () => {
    const { parent, family } = await setUp();
    const first = await numberFor(parent, family._id, "once", [OTTER]);
    const second = await numberFor(parent, family._id, "once", [OTTER]);

    if (first !== second) expect((await useNumber({ number: first, code: CODE })).status).toBe(401);
    expect((await useNumber({ number: second, code: CODE })).status).toBe(200);
  });

  it.each([
    ["Just this once for two kids", { kind: "once", kidIds: [OTTER, FOX] }, 400],
    ["no kid ticked", { kind: "ours", kidIds: [] }, 400],
    ["the same kid twice", { kind: "ours", kidIds: [OTTER, OTTER] }, 400],
    ["a kind that isn't one", { kind: "always", kidIds: [OTTER] }, 400],
    ["a kid id that isn't one", { kind: "once", kidIds: [{ $ne: "" }] }, 400],
    ["another family's kid", { kind: "once", kidIds: [OWL] }, 404],
  ])("is refused for %s", async (_what, body, status) => {
    const { parent, family } = await setUp();
    await setUpOther();

    const res = await getNumber(parent, family._id, body);

    expect(res.status).toBe(status);
    expect((await storedFamily()).number).toBeUndefined();
  });

  it("is for the grown-up's own family only, and for grown-ups only", async () => {
    const { parent } = await setUp();
    const { other, family: theirs } = await setUpOther();

    expect((await getNumber(parent, theirs._id, { kind: "once", kidIds: [OWL] })).status).toBe(404);
    expect((await getNumber(parent, "not-an-id", { kind: "once", kidIds: [OWL] })).status).toBe(400);
    const kid = (await Profile.findOne({ id: OTTER }))!;
    expect((await getNumber(kid, theirs._id, { kind: "once", kidIds: [OWL] })).status).toBe(403);
    expect((await request(app).post(`/Family/${theirs._id}/number`).send({ kind: "once", kidIds: [OWL] })).status).toBe(401);
    expect((await storedFamily(OTHER_CODE)).number).toBeUndefined();
    expect(other.role).toBe("grownUp");
  });

  it("isn't given while the family is paused", async () => {
    const { parent, family } = await setUp();
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    const res = await getNumber(parent, family._id, { kind: "once", kidIds: [OTTER] });

    expect(res.status).toBe(409);
    // No period at its end: the page adds it
    expect(res.body).toEqual({ message: "Writing is paused for now, so there are no numbers" });
  });

  it("isn't saved when the pause lands just after the family was read", async () => {
    const { parent, family } = await setUp();
    const notPausedYet = await Class.findById(family._id).lean();
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    const spy = vi.spyOn(Class, "findOne").mockImplementationOnce(() => ({ lean: () => Promise.resolve(notPausedYet) }) as never);

    const res = await getNumber(parent, family._id, { kind: "once", kidIds: [OTTER] });
    spy.mockRestore();

    expect(res.status).toBe(409);
    expect(res.body.number).toBeUndefined();
    expect((await storedFamily()).number).toBeUndefined();
  });

  it.each([
    ["New secret", (parent: { id: string }) => request(app).post(`/Family/kids/${OTTER}/secret`).set("Cookie", sessionCookie(parent))],
    ["New code", async (parent: { id: string }) => request(app).post(`/Family/${(await myFamily(parent))._id}/code`).set("Cookie", sessionCookie(parent))],
  ])("ends with %s", async (_what, press) => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [FOX]);

    expect((await press(parent)).status).toBe(200);

    const code = (await Class.findById(family._id).lean())!.code;
    expect((await useNumber({ number, code })).status).toBe(401);
    expect((await myFamily(parent)).number).toEqual({ live: false, died: false });
  });

  it("ends with Sign out on every device, so a lost tablet's number can't add it back", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "ours", [OTTER]);

    expect((await request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(parent))).status).toBe(200);

    expect((await useNumber({ number, code: CODE })).status).toBe(401);
    expect((await myFamily(parent)).number).toEqual({ live: false, died: false });
  });
});

describe("Just this once", () => {
  it("gets the kid in for an hour with no secret words, and leaves nothing on the device", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    const res = await useNumber({ number, code: "bcdf-2345" });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: OTTER, firstName: "Brave Otter" });
    expect(cookieOf(res, "session")).toBeDefined();
    expect(res.get("Set-Cookie")!.find((c) => c.startsWith("session="))).toMatch(/Max-Age=3600;/);
    expect(cookieOf(res, DEVICE_COOKIE)).toBeUndefined();
    const kid = await stored();
    expect(kid.devices).toHaveLength(0);
    expect(kid.tokenVersion ?? 0).toBe(0);
    // Their grown-up can no longer pick another name
    expect(kid.signedIn).toBe(true);
    expect((await request(app).get("/Login").set("Cookie", cookieOf(res, "session")!)).body.firstName).toBe("Brave Otter");
  });

  it("works once: a used number gets nobody in", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    expect((await useNumber({ number, code: CODE })).status).toBe(200);
    const again = await useNumber({ number, code: CODE });

    expect(again.status).toBe(401);
    expect(again.body).toEqual({ message: NUMBER_REFUSED });
    expect(again.headers["set-cookie"]).toBeUndefined();
  });

  it("lasts 30 minutes", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    at((NUMBER_MINUTES + 1) * MINUTE);

    expect((await useNumber({ number, code: CODE })).status).toBe(401);
    expect((await myFamily(parent)).number.live).toBe(false);
  });

  it("can't be used by two devices at once", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    const answers = await Promise.all([useNumber({ number, code: CODE }), useNumber({ number, code: CODE })]);

    expect(answers.map((res) => res.status).sort()).toEqual([200, 401]);
  });

  it("works whatever the waits on secret words are, and leaves them as they were", async () => {
    const { parent, family } = await setUp();
    const later = new Date(START.getTime() + DAY);
    await Profile.updateOne({ id: OTTER }, { $set: { wrongTries: 12, tryAgainAt: later, knownWrongTries: 7, knownTryAgainAt: later } });
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    expect((await useNumber({ number, code: CODE })).status).toBe(200);

    const kid = await stored();
    expect(kid).toMatchObject({ wrongTries: 12, knownWrongTries: 7, tryAgainAt: later, knownTryAgainAt: later });
  });

  it("never touches the waits on secret words when it is wrong either", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    const wrong = number === "000000" ? "111111" : "000000";

    for (let i = 0; i < NUMBER_TRIES; i++) await useNumber({ number: wrong, code: CODE });

    const kid = await stored();
    expect(kid.wrongTries ?? 0).toBe(0);
    expect(kid.knownWrongTries ?? 0).toBe(0);
    expect(kid.tryAgainAt).toBeUndefined();
  });

  it("gets nobody in once the kid is gone, and is used up", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    await Profile.deleteOne({ id: OTTER });

    expect((await useNumber({ number, code: CODE })).status).toBe(401);
    expect((await myFamily(parent)).number.live).toBe(false);
  });
});

describe("wrong numbers", () => {
  it("gets one answer for wrong, no family and no number, and nothing about which", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    const wrong = number === "000000" ? "111111" : "000000";

    const answers = [
      await useNumber({ number: wrong, code: CODE }),
      await useNumber({ number, code: "XXXXXXXX" }),
      await useNumber({ number }),
      await useNumber({ number: { $ne: "" }, code: CODE }),
      await useNumber({ number: "12", code: CODE }),
    ];

    for (const res of answers) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({ message: NUMBER_REFUSED });
      expect(res.headers["set-cookie"]).toBeUndefined();
    }
  });

  it(`kill the number after ${NUMBER_TRIES}, and My kids says so until the next number`, async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    const wrong = number === "000000" ? "111111" : "000000";

    for (let i = 0; i < NUMBER_TRIES; i++) expect((await useNumber({ number: wrong, code: CODE })).status).toBe(401);

    expect((await useNumber({ number, code: CODE })).status).toBe(401);
    expect((await myFamily(parent)).number).toEqual({ live: false, died: true });
    const next = await numberFor(parent, family._id, "once", [OTTER]);
    expect((await myFamily(parent)).number.died).toBe(false);
    expect((await useNumber({ number: next, code: CODE })).status).toBe(200);
  });

  it(`can't get more than ${NUMBER_TRIES} looks, even with tries sent all at once`, async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    const wrong = number === "000000" ? "111111" : "000000";

    vi.mocked(sameHash).mockClear();

    await Promise.all(Array.from({ length: 20 }, () => useNumber({ number: wrong, code: CODE })));

    expect(vi.mocked(sameHash).mock.calls.length).toBeLessThanOrEqual(NUMBER_TRIES);
    expect((await useNumber({ number, code: CODE })).status).toBe(401);
    expect((await myFamily(parent)).number.died).toBe(true);
  });

  it("New code clears the warning", async () => {
    const { parent, family } = await setUp();
    await Class.updateOne({ _id: family._id }, { $set: { numberDied: true } });

    await request(app).post(`/Family/${family._id}/code`).set("Cookie", sessionCookie(parent));

    expect((await myFamily(parent)).number.died).toBe(false);
  });
});

describe("This is our device", () => {
  it("with one kid ticked: gets them in, and the device knows them for a year from last use", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "ours", [OTTER]);

    const res = await useNumber({ number, code: CODE });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: OTTER });
    const device = cookieOf(res, DEVICE_COOKIE)!;
    expect(entriesIn(device).map((entry) => entry.id)).toEqual([OTTER]);
    const kid = await stored();
    expect(kid.devices).toHaveLength(1);
    expect(kid.devices[0]).toMatchObject({ by: "grownUp", until: new Date(START.getTime() + 365 * DAY) });
    expect(kid.signedIn).toBe(true);
    expect((await names(device)).body.kids).toEqual([{ id: OTTER, name: "Brave Otter", private: false }]);
  });

  it("with two kids ticked: the device knows both, each once, and no one is signed in yet", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "ours", [OTTER, FOX]);
    const before = `session=${jwt.sign({ id: "someone-else", v: 0 }, jwtSecret())}`;

    const res = await useNumber({ number, code: CODE }, before);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ whoIsWriting: true });
    // Any session already on the device ends: the kids tap their names next
    expect(res.get("Set-Cookie")!.find((c) => c.startsWith("session="))).toMatch(/Expires=Thu, 01 Jan 1970/);
    const device = cookieOf(res, DEVICE_COOKIE)!;
    expect((await names(device)).body.kids.map((kid: { id: string }) => kid.id)).toEqual([FOX, OTTER]);
    for (const id of [OTTER, FOX]) {
      const kid = await stored(id);
      expect(kid.devices).toHaveLength(1);
      expect(kid.devices[0].by).toBe("grownUp");
    }
    // They have not got in yet, so their names can still change
    expect((await stored()).signedIn).not.toBe(true);
  });

  it("keeps the kids the device already knew", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([FOX]);
    const number = await numberFor(parent, family._id, "ours", [OTTER]);

    const res = await useNumber({ number, code: CODE }, device);

    expect(entriesIn(cookieOf(res, DEVICE_COOKIE)!).map((entry) => entry.id).sort()).toEqual([OTTER, FOX].sort());
  });

  it(`holds ${MAX_DEVICE_KIDS} kids at most, newest first, and the kids it drops lose this device's key`, async () => {
    const { parent, family } = await setUp();
    // Four more kids in the family, six in all, and eight of another family the device knows
    const extra = Array.from({ length: 4 }, (_, n) => `kid-4444444${n}-4444-4444-4444-444444444444`);
    for (const id of extra) await Profile.create({ id, firstName: `Kid ${id.slice(10, 11)}`, role: "kid", classId: family._id, secret: "a b c" });
    const { family: theirs } = await setUpOther();
    const others = Array.from({ length: 8 }, (_, n) => `kid-5555555${n}-5555-5555-5555-555555555555`);
    for (const id of others) await Profile.create({ id, firstName: `Other ${id.slice(10, 11)}`, role: "kid", classId: theirs._id, secret: "a b c" });
    const device = await knownBy(others);
    const ticked = [OTTER, FOX, ...extra];
    const number = await numberFor(parent, family._id, "ours", ticked);

    const res = await useNumber({ number, code: CODE }, device);

    const ids = entriesIn(cookieOf(res, DEVICE_COOKIE)!).map((entry) => entry.id);
    expect(ids).toHaveLength(MAX_DEVICE_KIDS);
    expect(ids.slice(0, 6).sort()).toEqual([...ticked].sort());
    const dropped = others.filter((id) => !ids.includes(id));
    expect(dropped).toHaveLength(6);
    for (const id of dropped) expect((await stored(id)).devices).toHaveLength(0);
    for (const id of ids.filter((id) => others.includes(id))) expect((await stored(id)).devices).toHaveLength(1);
  });

  it(`isn't given for more than ${MAX_DEVICE_KIDS} kids, the most a device knows`, async () => {
    const { parent, family } = await setUp();
    const many = Array.from({ length: MAX_DEVICE_KIDS + 1 }, (_, n) => `kid-6666666${n}-6666-6666-6666-666666666666`);
    for (const id of many) await Profile.create({ id, firstName: `Kid ${id.slice(10, 11)}`, role: "kid", classId: family._id, secret: "a b c" });

    expect((await getNumber(parent, family._id, { kind: "ours", kidIds: many })).status).toBe(400);
    expect((await getNumber(parent, family._id, { kind: "ours", kidIds: many.slice(0, MAX_DEVICE_KIDS) })).status).toBe(201);
  });

  it("is still undone by Sign out on every device", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "ours", [OTTER]);
    const device = cookieOf(await useNumber({ number, code: CODE }), DEVICE_COOKIE)!;

    await request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(parent));

    expect((await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: OTTER })).status).toBe(401);
  });
});

describe("the code is skipped on a device that knows the family", () => {
  it("takes the number with no code when every kid the device knows is of one family", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([FOX]);
    expect((await names(device)).body.oneFamily).toBe(true);
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    expect((await useNumber({ number }, device)).status).toBe(200);
  });

  it("needs the code when the device knows kids of two families", async () => {
    const { parent, family } = await setUp();
    await setUpOther();
    const device = await knownBy([FOX, OWL]);
    expect((await names(device)).body.oneFamily).toBeUndefined();
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    expect((await useNumber({ number }, device)).status).toBe(401);
    expect((await useNumber({ number, code: CODE }, device)).status).toBe(200);
  });

  it("leaves a paused family's kids out, as Who's writing? does", async () => {
    const { parent, family } = await setUp();
    const { family: theirs } = await setUpOther();
    await Class.updateOne({ _id: theirs._id }, { $set: { paused: true } });
    const device = await knownBy([FOX, OWL]);
    expect((await names(device)).body.oneFamily).toBe(true);
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    expect((await useNumber({ number, code: "" }, device)).status).toBe(200);
  });

  it("needs the code on a device signed out everywhere", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([FOX]);
    await request(app).delete(`/Family/kids/${FOX}/devices`).set("Cookie", sessionCookie(parent));
    expect((await names(device)).body).toEqual({ kids: [] });
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    expect((await useNumber({ number }, device)).status).toBe(401);
  });
});

describe("requests that aren't the site's own", () => {
  it("are refused and use nothing up", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);

    const form = await request(app).post("/auth/number").type("form").send({ number, code: CODE });
    const otherSite = await request(app).post("/auth/number").set("Sec-Fetch-Site", "cross-site").send({ number, code: CODE });

    expect([form.status, otherSite.status]).toEqual([403, 403]);
    expect((await useNumber({ number, code: CODE })).status).toBe(200);
  });

  it("answer as if the route weren't there with the classCodes feature off", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    vi.stubEnv("FEATURES", "senseCoach");

    const res = await useNumber({ number, code: CODE });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Not found" });
  });
});

// A kid's "Forget me" holds back only a kid's own "Yes, it's ours" from an
// older session. A grown-up's number is never held back by it.
describe("a grown-up's number, right after the kid's Forget me on this computer", () => {
  it("still makes the device known", async () => {
    const { parent, family } = await setUp();
    const cookie = (res: request.Response, name: string) => res.get("Set-Cookie")?.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
    const signedIn = await request(app).post("/auth/kid").send({ code: CODE, kidId: OTTER, secret: "frog map tent" });
    const session = cookie(signedIn, "session")!;
    const device = cookie(await request(app).post("/auth/device").set("Cookie", session).send({}), DEVICE_COOKIE)!;
    expect((await request(app).post("/auth/device/forget").set("Cookie", `${session}; ${device}`).send({})).status).toBe(200);

    const number = await numberFor(parent, family._id, "ours", [OTTER]);
    const res = await useNumber({ number, code: CODE });

    expect(res.status).toBe(200);
    const devices = (await Profile.findOne({ id: OTTER }).lean())?.devices ?? [];
    expect(devices.map((each) => each.by)).toEqual(["grownUp"]);
  });
});

// Task 17: the owner paused the family
describe("a number for a paused family", () => {
  const refusedAsPaused = (res: request.Response) => {
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: PAUSED, paused: true });
    expect(res.headers["set-cookie"]).toBeUndefined();
  };
  // The kids a number is for are read after the number is used: something
  // lands just then
  const asTheKidsAreRead = (lands: () => PromiseLike<unknown>) => {
    const find = Profile.find.bind(Profile);
    return vi.spyOn(Profile, "find").mockImplementationOnce((...args: Parameters<typeof Profile.find>) => {
      const then = (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
        find(...args).lean().exec().then((kids) => lands().then(() => kids)).then(resolve, reject);
      return { lean: () => ({ then }) } as never;
    });
  };

  it("says why with the family's code, right number or wrong, and uses no try", async () => {
    const { parent, family } = await setUp();
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    refusedAsPaused(await useNumber({ number, code: CODE }));
    refusedAsPaused(await useNumber({ number: number === "000000" ? "111111" : "000000", code: CODE }));
    expect((await storedFamily()).number?.tries).toBe(0);
    expect(sameHash).not.toHaveBeenCalled();
  });

  it("keeps the one answer with no code, on a device that knew only that family", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([FOX]);
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    await Profile.updateMany({ classId: family._id }, { $set: { "devices.$[].until": PAUSED_DEVICE_DATE }, $inc: { tokenVersion: 1 } });
    expect((await names(device)).body).toEqual({ kids: [{ id: FOX, name: "Atlas Fox", private: false, paused: true }] });

    const res = await useNumber({ number }, device);

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: NUMBER_REFUSED });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it.each([["once" as const], ["ours" as const]])(
    "gets nobody in and remembers no device when the pause lands after the number (%s) was used",
    async (kind) => {
      const { parent, family } = await setUp();
      const number = await numberFor(parent, family._id, kind, [OTTER]);
      const spy = asTheKidsAreRead(() => Class.updateOne({ _id: family._id }, { $set: { paused: true } }));

      const res = await useNumber({ number, code: CODE });
      spy.mockRestore();

      refusedAsPaused(res);
      expect((await stored()).devices ?? []).toEqual([]);
      expect((await stored()).signedIn).not.toBe(true);
    }
  );

  it("keeps the one answer for a pause that lands after a number with no code was used", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([FOX]);
    const number = await numberFor(parent, family._id, "ours", [OTTER]);
    // The device's kids are read first (which family?), then the number's
    const find = Profile.find.bind(Profile);
    const spy = vi
      .spyOn(Profile, "find")
      .mockImplementationOnce((...args: Parameters<typeof Profile.find>) => find(...args) as never)
      .mockImplementationOnce((...args: Parameters<typeof Profile.find>) => {
        const found = find(...args).lean();
        const then = (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
          Class.updateOne({ _id: family._id }, { $set: { paused: true } }).then(() => found).then(resolve, reject);
        return { lean: () => ({ then }) } as never;
      });

    const res = await useNumber({ number }, device);
    spy.mockRestore();

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: NUMBER_REFUSED });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect((await stored()).devices ?? []).toEqual([]);
  });

  it("keeps the one answer with no code when the pause lands as the device's family is worked out", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([FOX]);
    const number = await numberFor(parent, family._id, "once", [OTTER]);
    // The paused families are read, then the family: the mark lands between
    const find = Class.find.bind(Class);
    const spy = vi.spyOn(Class, "find").mockImplementationOnce((...args: Parameters<typeof Class.find>) => {
      const then = (resolve: (value: unknown) => void, reject: (reason: unknown) => void) =>
        find(...args).lean().exec().then((families) => Class.updateOne({ _id: family._id }, { $set: { paused: true } }).then(() => families)).then(resolve, reject);
      return { lean: () => ({ then }) } as never;
    });

    const res = await useNumber({ number }, device);
    spy.mockRestore();

    expect(res.status).toBe(401);
    expect(res.body).toEqual({ message: NUMBER_REFUSED });
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("keeps a device's own entry when the kid's sessions were ended after the number was used", async () => {
    const { parent, family } = await setUp();
    const device = await knownBy([OTTER]);
    const number = await numberFor(parent, family._id, "ours", [OTTER]);
    const spy = asTheKidsAreRead(() =>
      Profile.updateOne({ id: OTTER }, { $set: { "devices.$[].until": PAUSED_DEVICE_DATE }, $inc: { tokenVersion: 1 } })
    );

    const res = await useNumber({ number, code: CODE }, device);
    spy.mockRestore();

    expect(res.status).toBe(401);
    expect((await stored()).devices?.map((each) => each.until)).toEqual([PAUSED_DEVICE_DATE]);
  });

  it("takes no device off a kid's list when the kid's sessions were ended after the number was used", async () => {
    const { parent, family } = await setUp();
    await knownBy([OTTER]);
    const number = await numberFor(parent, family._id, "ours", [OTTER]);
    // A pause's step for the kid, and the unpause's mark, land in between
    const spy = asTheKidsAreRead(() =>
      Profile.updateOne({ id: OTTER }, { $set: { "devices.$[].until": PAUSED_DEVICE_DATE }, $inc: { tokenVersion: 1 } })
    );

    const res = await useNumber({ number, code: CODE });
    spy.mockRestore();

    expect(res.status).toBe(401);
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect((await stored()).devices?.map((device) => device.until)).toEqual([PAUSED_DEVICE_DATE]);
  });
});
