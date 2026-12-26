import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { BEING_REMOVED, CANT_BE_DELETED, REMOVAL_WAIT_MS, TEST_WAIT_MS } from "../controllers/classes.js";
import { WRONG_WRITER } from "../controllers/routes.js";
import { STAGING_PROJECT } from "../controllers/testLogin.js";
import { BEING_DELETED } from "../middlewares/grownUp.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { createAdmin, createSentence, createUser, fieldsOf, sessionCookie } from "./helpers.js";

// Task 18d: "Remove" a kid, "Delete my account", and "Keep" for each
// (controllers/classes.ts). A press only sets a date; the timed step
// (tests/timedRemovals.test.ts) does the rest when it comes.

const OWNER = "owner@example.com";
const as = (user: { id: string }) => ({
  get: (path: string) => request(app).get(path).set("Cookie", sessionCookie(user)),
  post: (path: string, body: object = {}) => request(app).post(path).set("Cookie", sessionCookie(user)).send(body),
});
const setUp = async (n = 1, prefix = "") => {
  const parent = await createUser({ id: `${prefix}google-parent-${n}`, email: `parent${n}@example.com`, role: "grownUp" });
  const family = await Class.create({ code: `BCDF234${n + 1}`, owner: parent._id, main: true, kidCount: 1 });
  const kid = await Profile.create({ id: `${prefix}kid-${n}1111111-1111-1111-1111-111111111111`, firstName: "Brave Otter", role: "kid", classId: family._id, secret: "frog map tent" });
  return { parent, family, kid };
};
const stored = (who: { _id: unknown }) => Profile.findById(who._id).lean().orFail();
// About now plus `ms` (the test may take a few seconds)
const isIn = (date: Date | null | undefined, ms: number) => {
  const off = (date?.getTime() ?? 0) - Date.now() - ms;
  return off <= 0 && off > -10_000;
};

beforeEach(() => {
  vi.stubEnv("OWNER_EMAIL", OWNER);
  vi.stubEnv("FEATURES", "classCodes");
});
afterEach(() => vi.unstubAllEnvs());

const ROUTES = (kid: string) => [`/Family/kids/${kid}/remove`, `/Family/kids/${kid}/keep`, "/Family/delete", "/Family/keep"];

describe("who can press Remove, Delete and Keep", () => {
  it("only a signed-in grown-up, from the site's own pages, while the feature is on", async () => {
    const { parent, kid } = await setUp();
    const student = await createUser({ id: "google-student", email: "s@example.com" });
    for (const path of ROUTES(kid.id)) {
      expect((await request(app).post(path).send({})).status).toBe(401);
      expect((await as(student).post(path)).status).toBe(403);
      expect((await as(kid).post(path)).status).toBe(403);
      // Another website's request, and one that isn't JSON
      expect((await as(parent).post(path).set("Sec-Fetch-Site", "cross-site")).status).toBe(403);
      expect((await request(app).post(path).set("Cookie", sessionCookie(parent)).type("form").send("a=1")).status).toBe(403);
      expect((await request(app).post(path).set("Cookie", sessionCookie(parent))).status).toBe(403);
    }
    vi.stubEnv("FEATURES", "");
    for (const path of ROUTES(kid.id)) expect((await as(parent).post(path)).status).toBe(404);

    expect((await stored(kid)).removeAt).toBeUndefined();
    expect((await stored(parent)).deleteAt).toBeUndefined();
  });

  it("only reaches the grown-up's own kids", async () => {
    const mine = await setUp();
    const theirs = await setUp(2);
    await Profile.updateOne({ _id: theirs.kid._id }, { $set: { removeAt: new Date("2030-01-01") } });

    expect((await as(mine.parent).post(`/Family/kids/${theirs.kid.id}/remove`)).status).toBe(404);
    expect((await as(mine.parent).post(`/Family/kids/${theirs.kid.id}/keep`)).status).toBe(404);
    expect((await as(mine.parent).post(`/Family/kids/${mine.parent.id}/remove`)).status).toBe(400);

    expect((await stored(theirs.kid)).removeAt).toEqual(new Date("2030-01-01"));
    expect((await stored(mine.kid)).removeAt).toBeUndefined();
  });
});

describe("Remove a kid", () => {
  it("sets a date 7 days on, shows it on My kids, and changes nothing else", async () => {
    const { parent, kid, family } = await setUp();
    const before = await stored(kid);

    const res = await as(parent).post(`/Family/kids/${kid.id}/remove`);

    expect(res.status).toBe(200);
    const after = await stored(kid);
    expect(isIn(after.removeAt, REMOVAL_WAIT_MS)).toBe(true);
    expect({ ...after, removeAt: undefined, updatedAt: undefined }).toEqual({ ...before, removeAt: undefined, updatedAt: undefined });
    expect(after.removingSince).toBeUndefined();
    expect(res.body.kids[0].removeAt).toBe(after.removeAt?.toISOString());
    expect(fieldsOf(res.body.kids[0])).toEqual(["canRename", "devices", "id", "name", "private", "removeAt"]);
    expect((await as(parent).get("/Family")).body[0].kids[0].removeAt).toBe(after.removeAt?.toISOString());
    expect((await Class.findById(family._id))?.kidCount).toBe(1);
  });

  it("never moves a date that is already set", async () => {
    const { parent, kid } = await setUp();
    const set = new Date("2030-01-01T00:00:00Z");
    await Profile.updateOne({ _id: kid._id }, { $set: { removeAt: set } });

    expect((await as(parent).post(`/Family/kids/${kid.id}/remove`)).status).toBe(200);

    expect((await stored(kid)).removeAt).toEqual(set);
  });

  it("works for a paused family", async () => {
    const { parent, kid, family } = await setUp();
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    expect((await as(parent).post(`/Family/kids/${kid.id}/remove`)).status).toBe(200);
    expect((await stored(kid)).removeAt).toBeDefined();
  });

  it("Keep takes the date off again", async () => {
    const { parent, kid } = await setUp();
    await as(parent).post(`/Family/kids/${kid.id}/remove`);

    const res = await as(parent).post(`/Family/kids/${kid.id}/keep`);

    expect(res.status).toBe(200);
    expect((await stored(kid)).removeAt).toBeUndefined();
    expect(fieldsOf(res.body.kids[0])).toEqual(["canRename", "devices", "id", "name", "private"]);
  });

  it("neither press changes a removal that has been taken up", async () => {
    const { parent, kid } = await setUp();
    const marks = { removeAt: new Date("2026-01-01"), removingSince: new Date("2026-01-02") };
    await Profile.updateOne({ _id: kid._id }, { $set: marks });

    for (const press of ["remove", "keep"]) {
      const res = await as(parent).post(`/Family/kids/${kid.id}/${press}`);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(BEING_REMOVED);
    }
    expect(await stored(kid)).toMatchObject(marks);
  });

  it("Keep loses to a removal taken up just after it read the kid", async () => {
    const { parent, kid } = await setUp();
    await Profile.updateOne({ _id: kid._id }, { $set: { removeAt: new Date("2026-01-01") } });
    const updateOne = Profile.updateOne.bind(Profile);
    const spy = vi.spyOn(Profile, "updateOne").mockImplementationOnce((async (...args: Parameters<typeof updateOne>) => {
      await Profile.collection.updateOne({ _id: kid._id }, { $set: { removingSince: new Date("2026-01-02") } });
      return updateOne(...args);
    }) as never);

    const res = await as(parent).post(`/Family/kids/${kid.id}/keep`);
    spy.mockRestore();

    expect(res.status).toBe(409);
    expect((await stored(kid)).removeAt).toEqual(new Date("2026-01-01"));
  });
});

// Two tabs of one browser share one login: the page says whose it is
describe("a press from one grown-up's page while someone else is signed in", () => {
  const press = (login: { id: string }, path: string, pageOf: string) => as(login).post(path).set("X-Page-Of", pageOf);

  it("is refused, and changes nobody's date", async () => {
    const mine = await setUp();
    const theirs = await setUp(2);
    const student = await createUser({ id: "google-student", email: "s@example.com" });
    const date = new Date("2030-01-01");

    for (const login of [theirs.parent, student]) {
      const res = await press(login, "/Family/delete", mine.parent.id);
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: WRONG_WRITER, wrongWriter: true });
    }
    for (const who of [mine, theirs]) expect((await stored(who.parent)).deleteAt).toBeUndefined();

    await Profile.updateMany({ role: "grownUp" }, { $set: { deleteAt: date } });
    const res = await press(theirs.parent, "/Family/keep", mine.parent.id);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: WRONG_WRITER, wrongWriter: true });
    for (const who of [mine, theirs]) expect((await stored(who.parent)).deleteAt).toEqual(date);
  });

  it("says nothing about the other account, not even that it is being deleted", async () => {
    const mine = await setUp();
    const theirs = await setUp(2);
    await Profile.updateOne({ _id: theirs.parent._id }, { $set: { deleteAt: new Date("2026-01-01"), deletingSince: new Date("2026-01-02") } });

    for (const path of ["/Family/delete", "/Family/keep"]) {
      expect((await press(theirs.parent, path, mine.parent.id)).body.message).toBe(WRONG_WRITER);
    }
  });

  it("works when the page is the signed-in grown-up's own", async () => {
    const { parent } = await setUp();

    expect((await press(parent, "/Family/delete", parent.id)).status).toBe(200);
    expect((await stored(parent)).deleteAt).toBeDefined();
    expect((await press(parent, "/Family/keep", parent.id)).status).toBe(200);
    expect((await stored(parent)).deleteAt).toBeUndefined();
  });

  it("with the feature off, is answered as if the routes weren't there", async () => {
    const mine = await setUp();
    const theirs = await setUp(2);
    vi.stubEnv("FEATURES", "");

    for (const path of ["/Family/delete", "/Family/keep"]) {
      expect((await press(theirs.parent, path, mine.parent.id)).status).toBe(404);
      expect((await request(app).post(path).send({})).status).toBe(401);
    }
  });
});

describe("Delete my account", () => {
  it("sets a date 7 days on, shows it on each family, and changes nothing else", async () => {
    const { parent, kid } = await setUp();
    const before = await stored(parent);

    const res = await as(parent).post("/Family/delete");

    expect(res.status).toBe(200);
    const after = await stored(parent);
    expect(isIn(after.deleteAt, REMOVAL_WAIT_MS)).toBe(true);
    expect({ ...after, deleteAt: undefined, updatedAt: undefined }).toEqual({ ...before, deleteAt: undefined, updatedAt: undefined });
    expect(res.body[0].deleteAt).toBe(after.deleteAt?.toISOString());
    expect(fieldsOf(res.body[0])).toEqual(["_id", "code", "deleteAt", "kids", "number"]);
    expect((await stored(kid)).removeAt).toBeUndefined();
    // Everything still works during the wait
    expect((await as(parent).get("/Family")).body[0].deleteAt).toBe(after.deleteAt?.toISOString());
    expect((await as(parent).post(`/Family/${res.body[0]._id}/kids`)).status).toBe(201);
  });

  it("never moves a date that is already set", async () => {
    const { parent } = await setUp();
    const set = new Date("2030-01-01T00:00:00Z");
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: set } });

    expect((await as(parent).post("/Family/delete")).status).toBe(200);

    expect((await stored(parent)).deleteAt).toEqual(set);
  });

  it("is refused for a teacher, the site's owner, and a grown-up with sentences of their own", async () => {
    const teacher = await createAdmin({ id: "google-teacher", email: "t@example.com", role: "grownUp" });
    const owner = await createUser({ id: "google-owner", email: OWNER, role: "grownUp" });
    const writer = await createUser({ id: "google-writer", email: "w@example.com", role: "grownUp" });
    await createSentence(writer, { show: "a grown-up's own words", approved: true });

    for (const who of [teacher, owner, writer]) {
      const res = await as(who).post("/Family/delete");
      expect(res.status).toBe(403);
      expect(res.body.message).toBe(CANT_BE_DELETED);
      expect((await stored(who)).deleteAt).toBeUndefined();
    }
  });

  it("Keep takes the date off again", async () => {
    const { parent } = await setUp();
    await as(parent).post("/Family/delete");

    const res = await as(parent).post("/Family/keep");

    expect(res.status).toBe(200);
    expect((await stored(parent)).deleteAt).toBeUndefined();
    expect(fieldsOf(res.body[0])).toEqual(["_id", "code", "kids", "number"]);
  });

  it("neither press changes a deletion that has been taken up", async () => {
    const { parent } = await setUp();
    const marks = { deleteAt: new Date("2026-01-01"), deletingSince: new Date("2026-01-02") };
    await Profile.updateOne({ _id: parent._id }, { $set: marks });

    for (const press of ["delete", "keep"]) {
      const res = await as(parent).post(`/Family/${press}`);
      expect(res.status).toBe(403);
      expect(res.body.message).toBe(BEING_DELETED);
    }
    expect(await stored(parent)).toMatchObject(marks);
  });

  it("Keep loses to a deletion taken up just after the grown-up was let in", async () => {
    const { parent } = await setUp();
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: new Date("2026-01-01") } });
    const updateOne = Profile.updateOne.bind(Profile);
    const spy = vi.spyOn(Profile, "updateOne").mockImplementationOnce((async (...args: Parameters<typeof updateOne>) => {
      await Profile.collection.updateOne({ _id: parent._id }, { $set: { deletingSince: new Date("2026-01-02") } });
      return updateOne(...args);
    }) as never);

    const res = await as(parent).post("/Family/keep");
    spy.mockRestore();

    expect(res.status).toBe(403);
    expect((await stored(parent)).deleteAt).toEqual(new Date("2026-01-01"));
  });
});

describe("how long the wait is", () => {
  it("is a minute only for a test grown-up on the staging server, and 7 days anywhere else", async () => {
    const test = await setUp(1, "test-");
    const real = await setUp(2);
    const press = async (who: typeof test) => {
      await Profile.updateMany({ _id: { $in: [who.kid._id, who.parent._id] } }, { $unset: { removeAt: 1, deleteAt: 1 } });
      await as(who.parent).post(`/Family/kids/${who.kid.id}/remove`);
      await as(who.parent).post("/Family/delete");
      return [(await stored(who.kid)).removeAt, (await stored(who.parent)).deleteAt];
    };

    // A test account, but not on staging: production, or a server that can't tell
    for (const project of ["showme-production", ""]) {
      vi.stubEnv("GCLOUD_PROJECT", project);
      vi.stubEnv("FIREBASE_CONFIG", "");
      for (const date of await press(test)) expect(isIn(date, REMOVAL_WAIT_MS)).toBe(true);
    }
    vi.stubEnv("GCLOUD_PROJECT", STAGING_PROJECT);
    // On staging, but a real account
    for (const date of await press(real)) expect(isIn(date, REMOVAL_WAIT_MS)).toBe(true);
    for (const date of await press(test)) expect(isIn(date, TEST_WAIT_MS)).toBe(true);
    expect(TEST_WAIT_MS).toBe(60_000);
    expect(REMOVAL_WAIT_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
