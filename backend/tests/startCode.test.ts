import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import app from "../app.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { DEVICE_COOKIE, MAX_DEVICE_KIDS, PAUSED_DEVICE_DATE, SESSION_COOKIE, jwtSecret } from "../config/session.js";
import { PAUSED } from "../controllers/kidLogin.js";
import { START_REFUSED } from "../controllers/startCode.js";
import { CODE_CHARACTERS, CODE_LENGTH } from "../utils/kidWords.js";
import { createUser, sessionCookie } from "./helpers.js";

// A start code (tasks/claude-simple-sign-in-plan.md): a grown-up gets one on
// My kids, and the kid's device uses it, scanned or typed, to get in with no
// family code, name or secret words. "Right here" does the same on the
// grown-up's own device with no code.

const OTTER = "kid-11111111-1111-1111-1111-111111111111";
const FOX = "kid-22222222-2222-2222-2222-222222222222";
const OWL = "kid-33333333-3333-3333-3333-333333333333";
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const START = new Date("2026-12-27T18:00:00Z");
const at = (ms: number) => vi.setSystemTime(new Date(START.getTime() + ms));

const setUp = async () => {
  const parent = await createUser({ id: "google-parent-1", email: "parent1@example.com", role: "grownUp" });
  const family = await Class.create({ code: "BCDF2345", owner: parent._id, main: true, kidCount: 2 });
  await Profile.create({ id: OTTER, firstName: "Brave Otter", role: "kid", classId: family._id, secret: "frog map tent" });
  await Profile.create({ id: FOX, firstName: "Atlas Fox", role: "kid", classId: family._id, secret: "sun jet pond" });
  return { parent, family };
};
const setUpOther = async () => {
  const other = await createUser({ id: "google-parent-2", email: "parent2@example.com", role: "grownUp" });
  const family = await Class.create({ code: "GHJK6789", owner: other._id, main: true, kidCount: 1 });
  await Profile.create({ id: OWL, firstName: "Quiet Owl", role: "kid", classId: family._id, secret: "ant box cup" });
  return { other, family };
};

const as = (who: { id: string }) => ({
  post: (path: string, body: object = {}) => request(app).post(path).set("Cookie", sessionCookie(who)).send(body),
});
const make = (parent: { id: string }, familyId: unknown, body: object) => as(parent).post(`/Family/${String(familyId)}/start`, body);
const codeFor = async (parent: { id: string }, familyId: unknown, kind: "once" | "ours", kidIds: string[]) => {
  const res = await make(parent, familyId, { kind, kidIds });
  expect(res.status).toBe(201);
  return res.body.code as string;
};
const look = (code: unknown) => request(app).post("/auth/start/look").send({ code });
const use = (code: unknown, cookie = "") => request(app).post("/auth/start").set("Cookie", cookie).send({ code });
const here = (who: { id: string }, kidId = OTTER, cookie = "") =>
  request(app).post(`/Family/kids/${kidId}/start`).set("Cookie", `${sessionCookie(who)}; ${cookie}`).send({});
const cookieOf = (res: request.Response, name: string) => res.get("Set-Cookie")?.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
const names = async (device: string) => (await request(app).get("/auth/device").set("Cookie", device)).body.kids.map((kid: { name: string }) => kid.name);
const stored = async (id = OTTER) => (await Profile.findOne({ id }).lean())!;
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

describe("a grown-up gets a start code", () => {
  it("gets 8 easy letters and digits for 30 minutes, kept scrambled and in no other answer", async () => {
    const { parent, family } = await setUp();
    const res = await make(parent, family._id, { kind: "ours", kidIds: [OTTER] });

    expect(res.status).toBe(201);
    expect(res.body.code).toHaveLength(CODE_LENGTH);
    expect([...res.body.code].every((each: string) => CODE_CHARACTERS.includes(each))).toBe(true);
    expect(res.body.until).toBe(new Date(START.getTime() + 30 * MINUTE).toISOString());
    const saved = (await Class.findById(family._id).lean())!;
    const text = JSON.stringify(saved);
    expect(text).not.toContain(res.body.code);
    expect(text).not.toContain(createHash("sha256").update(res.body.code).digest("hex"));
    const mine = JSON.stringify((await request(app).get("/Family").set("Cookie", sessionCookie(parent))).body);
    expect(mine).not.toContain("startCodes");
    expect(mine).not.toContain(saved.startCodes![0].hash);
  });

  it("ends the kid's old code with a new one, whatever kind, and leaves another kid's alone", async () => {
    const { parent, family } = await setUp();
    const first = await codeFor(parent, family._id, "ours", [OTTER]);
    const fox = await codeFor(parent, family._id, "ours", [FOX]);
    const school = await codeFor(parent, family._id, "once", [OTTER]);

    expect((await use(first)).status).toBe(401);
    expect((await look(fox)).status).toBe(200);
    expect((await look(school)).status).toBe(200);
    // A brother or sister added: every code with one of them in it ends
    const both = await codeFor(parent, family._id, "ours", [OTTER, FOX]);
    expect((await use(fox)).status).toBe(401);
    expect((await use(school)).status).toBe(401);
    expect((await look(both)).status).toBe(200);
  });

  it("keeps no code that ran out", async () => {
    const { parent, family } = await setUp();
    await codeFor(parent, family._id, "ours", [OTTER]);
    at(31 * MINUTE);
    await codeFor(parent, family._id, "ours", [FOX]);
    expect((await Class.findById(family._id).lean())!.startCodes).toHaveLength(1);
  });

  it.each([
    ["a school device for two kids", { kind: "once", kidIds: [OTTER, FOX] }, 400],
    ["no kid", { kind: "ours", kidIds: [] }, 400],
    ["the same kid twice", { kind: "ours", kidIds: [OTTER, OTTER] }, 400],
    ["a kind that isn't one", { kind: "always", kidIds: [OTTER] }, 400],
    ["a kid id that isn't one", { kind: "once", kidIds: [{ $ne: "" }] }, 400],
    ["another family's kid", { kind: "once", kidIds: [OWL] }, 404],
    [
      "more kids than a device knows",
      { kind: "ours", kidIds: Array.from({ length: MAX_DEVICE_KIDS + 1 }, (_, i) => `kid-${String(i).padStart(8, "0")}-1111-1111-1111-111111111111`) },
      400,
    ],
  ])("is refused for %s", async (_what, body, status) => {
    const { parent, family } = await setUp();
    await setUpOther();
    expect((await make(parent, family._id, body)).status).toBe(status);
    expect((await Class.findById(family._id).lean())!.startCodes ?? []).toEqual([]);
  });

  it("is for the grown-up's own family only, and for grown-ups only", async () => {
    const { parent } = await setUp();
    const { family: theirs } = await setUpOther();
    const body = { kind: "once", kidIds: [OWL] };
    expect((await make(parent, theirs._id, body)).status).toBe(404);
    expect((await make({ id: OTTER }, theirs._id, body)).status).toBe(403);
    expect((await request(app).post(`/Family/${theirs._id}/start`).send(body)).status).toBe(401);
  });

  it("isn't given while the family is paused, nor when the pause lands just after the family was read", async () => {
    const { parent, family } = await setUp();
    const notPausedYet = await Class.findById(family._id).lean();
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    expect((await make(parent, family._id, { kind: "once", kidIds: [OTTER] })).status).toBe(409);

    const spy = vi.spyOn(Class, "findOne").mockImplementationOnce(() => ({ lean: () => Promise.resolve(notPausedYet) }) as never);
    const res = await make(parent, family._id, { kind: "once", kidIds: [OTTER] });
    spy.mockRestore();
    expect(res.status).toBe(409);
    expect(res.body.code).toBeUndefined();
  });

  it("isn't given for a kid being removed", async () => {
    const { parent, family } = await setUp();
    await Profile.updateOne({ id: OTTER }, { $set: { removingSince: new Date() } });
    expect((await make(parent, family._id, { kind: "ours", kidIds: [OTTER] })).status).toBe(404);
  });
});

describe("what ends a live start code", () => {
  it.each([
    ["New secret", (parent: { id: string }) => as(parent).post(`/Family/kids/${OTTER}/secret`)],
    ["Sign out on every device", (parent: { id: string }) => request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(parent))],
    ["New badge code", (parent: { id: string }, familyId: unknown) => as(parent).post(`/Family/${String(familyId)}/code`)],
  ])("%s", async (_what, press) => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    expect((await press(parent, family._id)).status).toBe(200);
    expect((await use(code)).status).toBe(401);
    expect((await stored()).devices ?? []).toEqual([]);
  });

  it("a pause, which also says why while it lands", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    for (const res of [await look(code), await use(code)]) {
      expect(res.status).toBe(403);
      expect(res.body.message).toBe(PAUSED);
      expect(res.get("Set-Cookie")).toBeUndefined();
    }
  });

  it("30 minutes", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    at(30 * MINUTE - 1);
    expect((await look(code)).status).toBe(200);
    at(30 * MINUTE);
    expect((await look(code)).status).toBe(401);
    expect((await use(code)).status).toBe(401);
  });
});

describe("looking at a start code", () => {
  it("says who it is for and whether the device will remember, signs nobody in and uses nothing up", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER, FOX]);
    // As a kid may type it
    const typed = `${code.slice(0, 4).toLowerCase()} ${code.slice(4)}`;
    for (let i = 0; i < 3; i++) {
      const res = await look(typed);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ kids: [{ id: FOX, name: "Atlas Fox" }, { id: OTTER, name: "Brave Otter" }], remembers: true });
      expect(res.get("Set-Cookie")).toBeUndefined();
    }
    const once = await codeFor(parent, family._id, "once", [OTTER]);
    expect((await look(once)).body).toEqual({ kids: [{ id: OTTER, name: "Brave Otter" }], remembers: false });
    expect((await stored()).signedIn).not.toBe(true);
  });

  it("gives one answer for every code that doesn't work, a family's own code too", async () => {
    await setUp();
    for (const code of ["KMTR4827", "BCDF2345", "", "a", { $ne: "" }, undefined]) {
      for (const res of [await look(code), await use(code)]) {
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: START_REFUSED });
      }
    }
  });
});

describe("using a start code", () => {
  it("on our device: gets the kid in for an hour, and the device knows them for a year", async () => {
    const { parent, family } = await setUp();
    const res = await use(await codeFor(parent, family._id, "ours", [OTTER]));

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(OTTER);
    expect(JSON.stringify(res.body)).not.toContain("frog map tent");
    const kid = await stored();
    expect(kid.signedIn).toBe(true);
    expect(kid.devices).toHaveLength(1);
    expect(kid.devices![0]).toMatchObject({ by: "grownUp", until: new Date(START.getTime() + 365 * DAY) });
    expect(await names(cookieOf(res, DEVICE_COOKIE)!)).toEqual(["Brave Otter"]);
    expect((await request(app).get("/MyPage").set("Cookie", cookieOf(res, SESSION_COOKIE)!)).status).toBe(200);
  });

  it("at a school: gets the kid in, and leaves nothing on the device", async () => {
    const { parent, family } = await setUp();
    const res = await use(await codeFor(parent, family._id, "once", [OTTER]));
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(OTTER);
    expect(cookieOf(res, DEVICE_COOKIE)).toBeUndefined();
    expect((await stored()).devices ?? []).toEqual([]);
  });

  it("for brothers and sisters: the device knows them all, and nobody is signed in yet", async () => {
    const { parent, family } = await setUp();
    const res = await use(await codeFor(parent, family._id, "ours", [OTTER, FOX]), sessionCookie({ id: OTTER }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ whoIsWriting: true });
    expect(cookieOf(res, SESSION_COOKIE)).toBe(`${SESSION_COOKIE}=`);
    expect(await names(cookieOf(res, DEVICE_COOKIE)!)).toEqual(["Atlas Fox", "Brave Otter"]);
    // So their grown-up can still pick them another name
    expect([(await stored(OTTER)).signedIn, (await stored(FOX)).signedIn]).not.toContain(true);
  });

  it("keeps the kids the device already knew", async () => {
    const { parent, family } = await setUp();
    const res = await use(await codeFor(parent, family._id, "ours", [OTTER]), await knownBy([FOX]));
    expect(await names(cookieOf(res, DEVICE_COOKIE)!)).toEqual(["Atlas Fox", "Brave Otter"]);
  });

  it(`holds ${MAX_DEVICE_KIDS} kids at most, newest first, and the kids it drops lose this device's key`, async () => {
    const { parent, family } = await setUp();
    const { family: theirs } = await setUpOther();
    const others = Array.from({ length: MAX_DEVICE_KIDS }, (_, n) => `kid-5555555${n}-5555-5555-5555-555555555555`);
    for (const id of others) await Profile.create({ id, firstName: `Other ${id.slice(10, 11)}`, role: "kid", classId: theirs._id, secret: "a b c" });

    const res = await use(await codeFor(parent, family._id, "ours", [OTTER, FOX]), await knownBy(others));

    const known = (jwt.verify(cookieOf(res, DEVICE_COOKIE)!.split("=")[1], jwtSecret()) as { kids: { id: string }[] }).kids.map((kid) => kid.id);
    expect(known).toHaveLength(MAX_DEVICE_KIDS);
    expect(known.slice(0, 2).sort()).toEqual([OTTER, FOX].sort());
    for (const id of others) expect((await stored(id)).devices).toHaveLength(known.includes(id) ? 1 : 0);
  });

  it(`can be for ${MAX_DEVICE_KIDS} kids, the most a device knows`, async () => {
    const { parent, family } = await setUp();
    const many = Array.from({ length: MAX_DEVICE_KIDS }, (_, n) => `kid-6666666${n}-6666-6666-6666-666666666666`);
    for (const id of many) await Profile.create({ id, firstName: `Kid ${id.slice(10, 11)}`, role: "kid", classId: family._id, secret: "a b c" });
    expect(await names(cookieOf(await use(await codeFor(parent, family._id, "ours", many)), DEVICE_COOKIE)!)).toHaveLength(MAX_DEVICE_KIDS);
  });

  it("is still undone by Sign out on every device", async () => {
    const { parent, family } = await setUp();
    const device = cookieOf(await use(await codeFor(parent, family._id, "ours", [OTTER])), DEVICE_COOKIE)!;
    await request(app).delete(`/Family/kids/${OTTER}/devices`).set("Cookie", sessionCookie(parent));
    expect((await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: OTTER })).status).toBe(401);
  });

  // "Forget me" holds back only a kid's own "Yes, it's ours" from an older
  // session, never a grown-up's code
  it("still makes the device known right after the kid's Forget me on this computer", async () => {
    const { parent, family } = await setUp();
    const signedIn = await request(app).post("/auth/kid").send({ code: "BCDF2345", kidId: OTTER, secret: "frog map tent" });
    const session = cookieOf(signedIn, SESSION_COOKIE)!;
    const device = cookieOf(await request(app).post("/auth/device").set("Cookie", session).send({}), DEVICE_COOKIE)!;
    expect((await request(app).post("/auth/device/forget").set("Cookie", `${session}; ${device}`).send({})).status).toBe(200);

    expect((await use(await codeFor(parent, family._id, "ours", [OTTER]))).status).toBe(200);
    expect((await stored()).devices?.map((each) => each.by)).toEqual(["grownUp"]);
  });

  it.each([true, false])("leaves the kid's own device entries alone when a pause ends their sessions as the code is used (known on this device: %s)", async (known) => {
    const { parent, family } = await setUp();
    const device = await knownBy([OTTER]);
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    // A pause's step for the kid, and the unpause's mark, land right after
    // the kid was read
    const real = Class.findOneAndUpdate.bind(Class);
    const spy = vi.spyOn(Class, "findOneAndUpdate").mockImplementationOnce(((...args: Parameters<typeof real>) => ({
      lean: async () => {
        const used = await real(...args).lean();
        await Profile.updateOne({ id: OTTER }, { $set: { "devices.$[].until": PAUSED_DEVICE_DATE }, $inc: { tokenVersion: 1 } });
        return used;
      },
    })) as never);
    const res = await use(code, known ? device : "");
    spy.mockRestore();
    expect(res.status).toBe(401);
    expect(res.get("Set-Cookie")).toBeUndefined();
    expect((await stored()).devices?.map((each) => each.until)).toEqual([PAUSED_DEVICE_DATE]);
  });

  it("works once, even for two devices at the same moment", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    const both = await Promise.all([use(code), use(code)]);
    expect(both.map((res) => res.status).sort()).toEqual([200, 401]);
    expect((await stored()).devices).toHaveLength(1);
    expect((await use(code)).status).toBe(401);
  });

  it("gets in a kid whose secret words are in a wait, or whose notebook is private, and changes neither", async () => {
    const { parent, family } = await setUp();
    const tryAgainAt = new Date(START.getTime() + 60 * MINUTE);
    await Profile.updateOne({ id: OTTER }, { $set: { wrongTries: 9, tryAgainAt, keepPrivate: true } });
    expect((await use(await codeFor(parent, family._id, "ours", [OTTER]))).body.user.id).toBe(OTTER);
    expect(await stored()).toMatchObject({ wrongTries: 9, tryAgainAt, keepPrivate: true });
  });

  it("leaves out a kid gone or being removed since, and gets nobody in when none is left", async () => {
    const { parent, family } = await setUp();
    const both = await codeFor(parent, family._id, "ours", [OTTER, FOX]);
    await Profile.updateOne({ id: FOX }, { $set: { removingSince: new Date() } });
    expect((await use(both)).body.user.id).toBe(OTTER);

    const gone = await codeFor(parent, family._id, "ours", [OTTER]);
    await Profile.deleteOne({ id: OTTER });
    expect((await look(gone)).status).toBe(401);
    expect((await use(gone)).status).toBe(401);
  });

  it.each(["ours", "once"] as const)("gets nobody in when Sign out on every device lands as the code (%s) is used", async (kind) => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, kind, [OTTER]);
    // The press lands right after the kid was read
    const real = Class.findOneAndUpdate.bind(Class);
    const spy = vi.spyOn(Class, "findOneAndUpdate").mockImplementationOnce(((...args: Parameters<typeof real>) => ({
      lean: async () => {
        const used = await real(...args).lean();
        await Profile.updateOne({ id: OTTER }, { $set: { devices: [] }, $inc: { tokenVersion: 1 } });
        return used;
      },
    })) as never);
    const res = await use(code);
    spy.mockRestore();
    expect(res.status).toBe(401);
    expect(res.get("Set-Cookie")).toBeUndefined();
    expect((await stored()).devices ?? []).toEqual([]);
  });

  it.each(["our device", "right here"])("leaves no new cookie when Sign out on every device lands just after the device was added (%s)", async (way) => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    const real = Profile.updateOne.bind(Profile);
    const spy = vi.spyOn(Profile, "updateOne").mockImplementation((async (...args: Parameters<typeof real>) => {
      // The kid's last write before their session
      if ((args[1] as { $set?: { signedIn?: boolean } })?.$set?.signedIn) {
        await real({ id: OTTER }, { $set: { devices: [] }, $inc: { tokenVersion: 1 } });
      }
      return real(...args);
    }) as never);
    const res = way === "our device" ? await use(code) : await here(parent);
    spy.mockRestore();
    expect(res.status).toBe(way === "our device" ? 401 : 409);
    expect(res.get("Set-Cookie")).toBeUndefined();
  });

  it("gets in the brother or sister who is left when the other was signed out as the code was used", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER, FOX]);
    const real = Class.findOneAndUpdate.bind(Class);
    const spy = vi.spyOn(Class, "findOneAndUpdate").mockImplementationOnce(((...args: Parameters<typeof real>) => ({
      lean: async () => {
        const used = await real(...args).lean();
        await Profile.updateOne({ id: FOX }, { $inc: { tokenVersion: 1 } });
        return used;
      },
    })) as never);
    const res = await use(code);
    spy.mockRestore();
    expect(res.status).toBe(200);
    expect(res.body.whoIsWriting).toBeUndefined();
    const session = cookieOf(res, SESSION_COOKIE)!;
    expect((jwt.verify(session.split("=")[1], jwtSecret()) as { id: string }).id).toBe(OTTER);
    expect((await stored(FOX)).devices ?? []).toEqual([]);
  });

  it.each(["ours", "once"] as const)("gets nobody in and adds no device when a pause lands as the code (%s) is used", async (kind) => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, kind, [OTTER]);
    const real = Class.findOneAndUpdate.bind(Class);
    const spy = vi.spyOn(Class, "findOneAndUpdate").mockImplementationOnce(((...args: Parameters<typeof real>) => ({
      lean: async () => {
        const used = await real(...args).lean();
        await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
        return used;
      },
    })) as never);
    const res = await use(code);
    spy.mockRestore();
    expect(res.status).toBe(403);
    expect(res.get("Set-Cookie")).toBeUndefined();
    expect((await stored()).devices ?? []).toEqual([]);
  });
});

describe("Right here, on this device", () => {
  it("puts the kid's session where the grown-up's was, and the device knows the kid for a year", async () => {
    const { parent } = await setUp();
    const res = await here(parent);

    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(OTTER);
    const session = cookieOf(res, SESSION_COOKIE)!;
    expect((jwt.verify(session.split("=")[1], jwtSecret()) as { id: string }).id).toBe(OTTER);
    expect((await request(app).get("/Family").set("Cookie", session)).status).toBe(403);
    expect((await stored()).devices![0]).toMatchObject({ by: "grownUp", until: new Date(START.getTime() + 365 * DAY) });
    expect((await stored()).signedIn).toBe(true);
    // Their phone stays signed in
    expect((await request(app).get("/Family").set("Cookie", sessionCookie(parent))).status).toBe(200);
  });

  it("keeps the kids the device already knew", async () => {
    const { parent } = await setUp();
    const res = await here(parent, OTTER, await knownBy([FOX]));
    expect(await names(cookieOf(res, DEVICE_COOKIE)!)).toEqual(["Atlas Fox", "Brave Otter"]);
  });

  it("is for the grown-up's own kid only, never for a paused family or a kid being removed", async () => {
    const { parent, family } = await setUp();
    await setUpOther();
    expect((await here(parent, OWL)).status).toBe(404);
    expect((await here({ id: FOX })).status).toBe(403);
    expect((await request(app).post(`/Family/kids/${OTTER}/start`).send({})).status).toBe(401);
    await Profile.updateOne({ id: FOX }, { $set: { removingSince: new Date() } });
    expect((await here(parent, FOX)).status).toBe(409);
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    const res = await here(parent);
    expect(res.status).toBe(409);
    expect(res.get("Set-Cookie")).toBeUndefined();
    expect((await stored()).devices ?? []).toEqual([]);
  });
});

describe("requests that aren't the site's own", () => {
  const send = (path: string, body: object, cookie: string) => request(app).post(path).set("Cookie", cookie);
  it("are refused, and use nothing up", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    const cookie = sessionCookie(parent);
    for (const path of ["/auth/start", "/auth/start/look", `/Family/kids/${OTTER}/start`, `/Family/${family._id}/start`]) {
      const elsewhere = await send(path, {}, cookie).set("Sec-Fetch-Site", "cross-site").send({ code });
      const form = await send(path, {}, cookie).type("form").send({ code });
      expect([elsewhere.status, form.status]).toEqual([403, 403]);
      expect(elsewhere.get("Set-Cookie")).toBeUndefined();
    }
    expect((await use(code)).status).toBe(200);
  });

  it("answer as if the routes weren't there with the classCodes feature off", async () => {
    const { parent, family } = await setUp();
    const code = await codeFor(parent, family._id, "ours", [OTTER]);
    vi.stubEnv("FEATURES", "");
    expect((await look(code)).status).toBe(404);
    expect((await use(code)).status).toBe(404);
    expect((await here(parent)).status).toBe(404);
    expect((await make(parent, family._id, { kind: "ours", kidIds: [OTTER] })).status).toBe(404);
  });
});
