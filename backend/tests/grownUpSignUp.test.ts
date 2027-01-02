import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class from "../models/class.js";
import DeletedAccount, { DELETED_DAYS, hashOfAccount } from "../models/deletedAccount.js";
import Profile from "../models/profile.js";
import { DELETED_NOT_LONG_AGO, NO_ACCOUNT, TICK_THE_BOX, WRITES_HERE } from "../controllers/auth.js";
import { CODE_LENGTH } from "../utils/kidWords.js";
import { Sentence } from "../models/sentences.js";
import { GROWN_UPS_DONT_WRITE } from "../middlewares/writer.js";
import { createAdmin, createUser, fieldsOf, sessionCookie, stubTheCheck, tokenFromLogin } from "./helpers.js";

// A grown-up signs up with Google (spec/SPEC-family-sign-up.md), with the
// classCodes feature on: POST /auth with `signUp` and `saidYes`.

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return verifyIdToken(...args);
    }
  },
}));

const PARENT = { sub: "google-parent-new", given_name: "Grace", family_name: "Hopper", email: "grace.hopper@example.com" };
// The parent's name or email, anywhere in an answer or a stored document
const GRACE = /grace|hopper/i;
const signUp = (body: object = { signUp: true, saidYes: "2026-12-26" }) => request(app).post("/auth").send({ token: "t", check: "ok", ...body });
const signIn = () => request(app).post("/auth").send({ token: "t" });
const everything = async () =>
  JSON.stringify([await Profile.find().lean(), await Class.find().lean(), await DeletedAccount.find().lean()]);

beforeEach(() => {
  vi.stubEnv("FEATURES", "classCodes");
  stubTheCheck();
  verifyIdToken.mockReset();
  verifyIdToken.mockResolvedValue({ getPayload: () => PARENT });
});
afterEach(() => vi.unstubAllEnvs());

// The message names the buttons a kid presses in the pop-up, written out
// here as client/src/wayIn.ts writes them, so the two can't drift apart
describe("the No account yet message", () => {
  it("names the kid's buttons as the pop-up says them", () => {
    expect(NO_ACCOUNT).toContain("'I'm a kid'");
    expect(NO_ACCOUNT).toContain("type your code");
    expect(NO_ACCOUNT).not.toMatch(/slip/i);
  });
});

describe("a grown-up signing up", () => {
  it("stores their Google account id and email, no name, and their one family", async () => {
    const res = await signUp();

    expect(res.status).toBe(200);
    const profiles = await Profile.find().lean();
    expect(profiles).toHaveLength(1);
    expect(profiles[0]).toMatchObject({ id: "google-parent-new", email: "grace.hopper@example.com", role: "grownUp", isAdmin: false });
    expect(profiles[0]).not.toHaveProperty("firstName");
    expect(profiles[0]).not.toHaveProperty("lastName");
    expect(JSON.stringify(profiles[0]).replace("grace.hopper@example.com", "")).not.toMatch(GRACE);

    const families = await Class.find().lean();
    expect(families).toHaveLength(1);
    expect(families[0]).toMatchObject({ owner: profiles[0]._id, main: true, kidCount: 0 });
    expect(families[0].code).toHaveLength(CODE_LENGTH);
    expect(families[0]).not.toHaveProperty("name");
    expect(families[0]).not.toHaveProperty("grade");
  });

  it("saves the day they said yes, by the server's clock, and which words they saw", async () => {
    const before = Date.now();
    const res = await signUp({ signUp: true, saidYes: "2026-12-26", at: "2020-01-01T00:00:00.000Z" });

    const { saidYes } = await Profile.findOne().orFail().lean();
    expect(saidYes!.words).toBe("2026-12-26");
    expect(saidYes!.at!.getTime()).toBeGreaterThanOrEqual(before);
    expect(saidYes!.at!.getTime()).toBeLessThanOrEqual(Date.now());
    // Only My kids is told
    expect(res.body.user).not.toHaveProperty("saidYes");
    const mine = await request(app).get("/Family").set("Cookie", `session=${tokenFromLogin(res)}`);
    expect(mine.body[0].saidYes).toEqual({ at: saidYes!.at!.toISOString(), words: "2026-12-26" });
  });

  it("leaves a parent from before that with no yes, and all else as it was", async () => {
    const parent = await createUser({ role: "grownUp" });

    const mine = await request(app).get("/Family").set("Cookie", sessionCookie(parent));

    expect(mine.status).toBe(200);
    expect(mine.body[0]).not.toHaveProperty("saidYes");
    expect((await request(app).post(`/Family/${mine.body[0]._id}/kids`).set("Cookie", sessionCookie(parent))).status).toBe(201);
    expect(await Profile.findOne({ id: parent.id }).lean()).not.toHaveProperty("saidYes");
  });

  it("signs them in, and no answer they get holds their email or name", async () => {
    const res = await signUp();
    const cookie = `session=${tokenFromLogin(res)}`;

    expect(fieldsOf(res.body.user)).toEqual(["id", "isAdmin", "role", "seenRefreshers"]);
    expect(res.body.user.role).toBe("grownUp");
    const answers = [res, await request(app).get("/Login").set("Cookie", cookie), await request(app).get("/Family").set("Cookie", cookie)];
    for (const answer of answers) {
      expect(answer.status).toBe(200);
      expect(JSON.stringify(answer.body)).not.toMatch(GRACE);
    }
    // Signing in again later says no more
    expect(JSON.stringify((await signIn()).body)).not.toMatch(GRACE);
  });

  it("can use My kids at once, and can't use the Teacher page", async () => {
    const cookie = `session=${tokenFromLogin(await signUp())}`;

    const family = (await request(app).get("/Family").set("Cookie", cookie)).body[0];
    expect((await request(app).post(`/Family/${family._id}/kids`).set("Cookie", cookie)).status).toBe(201);
    expect((await request(app).get("/Admin").set("Cookie", cookie)).status).toBe(403);
  });

  it("can't save or edit a sentence, so the Teacher page never meets a writer with no name", async () => {
    const cookie = `session=${tokenFromLogin(await signUp())}`;
    const teacher = await createAdmin();

    const saved = await request(app).post("/MyPage").set("Cookie", cookie).send({ title: "day1", show: "Frost bit my fingers." });
    const edited = await request(app).patch("/MyPage").set("Cookie", cookie).send({ title: "day1", show: "Frost bit my nose." });

    for (const res of [saved, edited]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: GROWN_UPS_DONT_WRITE });
    }
    expect(await Sentence.countDocuments()).toBe(0);
    expect((await request(app).get("/Admin").set("Cookie", sessionCookie(teacher))).status).toBe(200);
  });

  // A student's page is open in one tab, and a grown-up signs in in another:
  // the refusal says it isn't about the student, so their page can ask them
  // to sign in again
  it("says so when the sentence is from someone else's page", async () => {
    const cookie = `session=${tokenFromLogin(await signUp())}`;
    const grownUp = await Profile.findOne({ role: "grownUp" }).orFail();
    const save = (from: string) =>
      request(app).post("/MyPage").set("Cookie", cookie).send({ from, title: "day1", show: "Frost bit my fingers." });

    expect((await save("a-student")).body).toEqual({ message: GROWN_UPS_DONT_WRITE, otherWriter: true });
    expect((await save(grownUp.id)).body).toEqual({ message: GROWN_UPS_DONT_WRITE });
    expect(await Sentence.countDocuments()).toBe(0);
  });

  // A teacher who signed up as a grown-up has no name either. One sentence
  // under a profile with no name would fail the Teacher page and the
  // gallery for everyone.
  it("can't save or edit a sentence with no first name, even as a teacher", async () => {
    const cookie = `session=${tokenFromLogin(await signUp())}`;
    await Profile.updateOne({ role: "grownUp" }, { $set: { isAdmin: true } });

    const saved = await request(app).post("/MyPage").set("Cookie", cookie).send({ title: "day1", show: "Frost bit my fingers." });
    const edited = await request(app).patch("/MyPage").set("Cookie", cookie).send({ title: "day1", show: "Frost bit my nose." });

    for (const res of [saved, edited]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: GROWN_UPS_DONT_WRITE });
    }
    expect(await Sentence.countDocuments()).toBe(0);
    expect((await request(app).get("/Admin").set("Cookie", cookie)).status).toBe(200);
  });

  it("counts a name of only spaces as no name", async () => {
    const teacher = await createAdmin();
    await Profile.updateOne({ _id: teacher._id }, { $set: { firstName: "  " } });

    const res = await request(app).post("/MyPage").set("Cookie", sessionCookie(teacher)).send({ title: "day1", show: "Frost bit my fingers." });

    expect(res.status).toBe(403);
    expect(await Sentence.countDocuments()).toBe(0);
  });

  it("can't save a sentence as a grown-up who isn't a teacher, even with a name", async () => {
    const parent = await createUser({ role: "grownUp", firstName: "Test" });

    const res = await request(app).post("/MyPage").set("Cookie", sessionCookie(parent)).send({ title: "day1", show: "Frost bit my fingers." });

    expect(res.status).toBe(403);
    expect(await Sentence.countDocuments()).toBe(0);
  });

  it("leaves a teacher, who is a grown-up too, able to write", async () => {
    const teacher = await createAdmin({ role: "grownUp" });

    const res = await request(app).post("/MyPage").set("Cookie", sessionCookie(teacher)).send({ title: "day1", show: "Frost bit my fingers." });

    expect(res.status).toBe(201);
  });

  it("makes one profile and one family when two sign-ups arrive together", async () => {
    const answers = await Promise.all([signUp(), signUp(), signUp()]);

    expect(answers.map((res) => res.status)).toEqual([200, 200, 200]);
    expect(await Profile.countDocuments()).toBe(1);
    expect(await Class.countDocuments()).toBe(1);
  });

  it.each([
    ["outside the sign-up page", {}, 404, NO_ACCOUNT],
    ["with the box not ticked", { signUp: true }, 400, TICK_THE_BOX],
    ["with the box ticked but not through sign-up", { saidYes: "2026-12-26" }, 404, NO_ACCOUNT],
    ["with something that isn't a yes", { signUp: "true", saidYes: 1 }, 404, NO_ACCOUNT],
    ["with a box that isn't a yes", { signUp: true, saidYes: "yes" }, 400, TICK_THE_BOX],
    // A page from before the words were saved: no account without a saved yes
    ["from an old page", { signUp: true, guardian: true }, 400, TICK_THE_BOX],
  ])("stores nothing and starts no session %s", async (_what, body, status, message) => {
    const res = await signUp(body);

    expect(res.status).toBe(status);
    expect(res.body).toEqual({ message });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(await everything()).toBe("[[],[],[]]");
  });

  it("is refused for 30 days after the account was deleted, and holds only a scrambled id for that", async () => {
    await DeletedAccount.create({ idHash: hashOfAccount("google-parent-new") });

    const res = await signUp();

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: DELETED_NOT_LONG_AGO });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(await Profile.countDocuments()).toBe(0);
    expect(await everything()).not.toMatch(/google-parent-new|grace/i);
    // The database drops the record by itself after 30 days
    const indexes = await DeletedAccount.collection.indexes();
    expect(indexes.find((index) => index.key.at)?.expireAfterSeconds).toBe(DELETED_DAYS * 24 * 60 * 60);
    expect(DELETED_DAYS).toBe(30);
  });

  it("works again once that record is gone", async () => {
    await DeletedAccount.create({ idHash: hashOfAccount("someone-else") });

    expect((await signUp()).status).toBe(200);
  });
});

describe("an account the site already knows", () => {
  it.each([
    ["a student", () => createUser({ id: "google-parent-new", firstName: "Grace", email: "grace.hopper@example.com" }), "googleStudent"],
    ["a teacher", () => createAdmin({ id: "google-parent-new", firstName: "Grace", email: "grace.hopper@example.com", role: "grownUp" }), "grownUp"],
  ])("is just signed in, and %s stays what they were, sign-up or not", async (_who, make, role) => {
    await make();
    const before = await Profile.findOne({ id: "google-parent-new" }).lean();

    const signUps = [await signUp(), await signUp({ signUp: true })];
    // Signed in, a student would land on their own page with no word of why
    // there are no kids on it. So "Sign up" says why instead.
    if (role === "googleStudent") {
      for (const res of signUps.splice(0)) {
        expect([res.status, res.body]).toEqual([409, { message: WRITES_HERE }]);
        expect(res.headers["set-cookie"]).toBeUndefined();
      }
    }
    for (const res of [await signIn(), ...signUps]) {
      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ id: "google-parent-new", firstName: "Grace" });
    }

    expect(await Profile.findOne({ id: "google-parent-new" }).lean()).toEqual(before);
    expect(before!.role).toBe(role);
    expect(await Profile.countDocuments()).toBe(1);
    // A student gets no family from pressing the sign-up button
    expect(await Class.countDocuments()).toBe(0);
  });

  it("just signs a student in, whatever else is sent, with family sign-up off", async () => {
    vi.stubEnv("FEATURES", "");
    await createUser({ id: "google-parent-new", firstName: "Grace", email: "grace.hopper@example.com" });
    expect((await signUp()).status).toBe(200);
  });

  it("still sends a student their own email, and never a grown-up's", async () => {
    await createUser({ id: "google-parent-new", firstName: "Grace", email: "grace.hopper@example.com" });
    expect((await signIn()).body.user.email).toBe("grace.hopper@example.com");

    await Profile.updateOne({ id: "google-parent-new" }, { $set: { role: "grownUp" } });
    const res = await signIn();
    expect(res.body.user).not.toHaveProperty("email");
    const me = await request(app).get("/Login").set("Cookie", `session=${tokenFromLogin(res)}`);
    expect(me.body).not.toHaveProperty("email");
  });
});

describe("with the classCodes feature off", () => {
  beforeEach(() => vi.stubEnv("FEATURES", "senseCoach"));

  it("makes a student of an unknown account exactly as before, whatever else is sent", async () => {
    const res = await signUp();

    expect(res.status).toBe(200);
    expect(res.body).toStrictEqual({
      user: { id: "google-parent-new", firstName: "Grace", lastName: "Hopper", email: "grace.hopper@example.com", isAdmin: false, role: "googleStudent", seenRefreshers: [], startSet: null, canDelete: true },
    });
    expect((await Profile.findOne({ id: "google-parent-new" }).lean())!.role).toBe("googleStudent");
    expect(await Class.countDocuments()).toBe(0);
  });

  it("takes no notice of a deleted-account record", async () => {
    await DeletedAccount.create({ idHash: hashOfAccount("google-parent-new") });

    expect((await signIn()).status).toBe(200);
  });
});
