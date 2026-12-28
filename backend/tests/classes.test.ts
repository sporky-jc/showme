import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class, { MAX_KIDS, MAX_KIDS_OWNER } from "../models/class.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { mintTestPass } from "../utils/testPass.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import {
  ADJECTIVES,
  ANIMALS,
  CODE_CHARACTERS,
  CODE_LENGTH,
  SECRET_WORDS,
  newClassCode,
  newPickedName,
  newSecret,
} from "../utils/kidWords.js";
import tellList from "../public/tellList.js";
import { createAdmin, createSentence, createUser, fieldsOf, sessionCookie } from "./helpers.js";
import { CLASSES_REQUESTS_PER_MINUTE } from "../middlewares/rateLimit.js";

// My kids (spec/SPEC-family-sign-up.md): a grown-up has one family, adds
// kids to it (the app picks each name and secret), and looks up or renews a
// secret. Only while the classCodes feature is on.

const OWNER = "owner@example.com";
const KID = "kid-00000000-0000-0000-0000-000000000000";
// A code as the app makes it, however long codes are (utils/kidWords.ts)
const A_CODE = new RegExp(`^[BCDFGHJKMNPQRSTVWXYZ2-9]{${CODE_LENGTH}}$`);
const as = (user: { id: string }) => ({
  get: (path: string) => request(app).get(path).set("Cookie", sessionCookie(user)),
  post: (path: string, body: object = {}) => request(app).post(path).set("Cookie", sessionCookie(user)).send(body),
});
const createParent = (n = 1) =>
  createUser({ id: `google-parent-${n}`, email: `parent${n}@example.com`, role: "grownUp" });
const createOwner = () => createAdmin({ email: OWNER, role: "grownUp" });
const familyOf = async (user: { id: string }) => (await as(user).get("/Family")).body[0];
const addKid = async (user: { id: string }) => {
  const { _id } = await familyOf(user);
  return as(user).post(`/Family/${_id}/kids`);
};

beforeEach(() => {
  vi.stubEnv("OWNER_EMAIL", OWNER);
  vi.stubEnv("FEATURES", "classCodes");
});
afterEach(() => vi.unstubAllEnvs());

describe("the words the app picks from", () => {
  it("makes codes with no look-alikes and no vowels", () => {
    expect(CODE_CHARACTERS).not.toMatch(/[01OILAEU]/);
    for (let i = 0; i < 200; i++) expect(newClassCode()).toMatch(A_CODE);
  });

  it("makes a secret of three different short words", () => {
    for (let i = 0; i < 200; i++) {
      const words = newSecret().split(" ");
      expect(new Set(words).size).toBe(3);
      for (const word of words) expect(SECRET_WORDS).toContain(word);
    }
    for (const word of SECRET_WORDS) expect(word).toMatch(/^[a-z]{3,4}$/);
    expect(new Set(SECRET_WORDS).size).toBe(SECRET_WORDS.length);
  });

  it("picks a name nobody in the family has, until none are left", () => {
    const all = ADJECTIVES.flatMap((adjective) => ANIMALS.map((animal) => `${adjective} ${animal}`));
    expect(newPickedName(all.slice(1))).toBe(all[0]);
    expect(newPickedName(all)).toBeUndefined();
    expect(all.length).toBeGreaterThan(MAX_KIDS_OWNER * 10);
  });
});

describe("who can use My kids", () => {
  const routes = [
    ["get", "/Family"],
    ["post", "/Family/000000000000000000000000/kids"],
    ["get", `/Family/kids/${KID}/secret`],
    ["post", `/Family/kids/${KID}/secret`],
  ] as const;

  it("needs a login", async () => {
    for (const [method, path] of routes) expect((await request(app)[method](path)).status).toBe(401);
  });

  it("is for grown-ups: a student or a kid is refused, and gets no family", async () => {
    const student = await createUser({ email: "s@example.com" });
    const kid = await Profile.create({ id: KID, firstName: "Brave Otter", role: "kid" });
    for (const user of [student, kid]) {
      for (const [method, path] of routes) {
        const res = await as(user)[method](path);
        expect(res.status).toBe(403);
        expect(res.body).toEqual({ message: "Only grown-ups can use My kids." });
      }
    }
    expect(await Class.countDocuments()).toBe(0);
  });

  it("isn't there at all with the classCodes feature off, even for the owner", async () => {
    const owner = await createOwner();
    vi.stubEnv("FEATURES", "senseCoach");

    for (const [method, path] of routes) {
      const res = await as(owner)[method](path);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ message: "Not found" });
    }
    expect(await Class.countDocuments()).toBe(0);
  });

  it("is gone from its old address", async () => {
    const owner = await createOwner();
    for (const path of ["/Admin/classes", "/Admin/classes/000000000000000000000000/kids", `/Admin/kids/${KID}/secret`]) {
      expect((await as(owner).get(path)).status).toBe(404);
      expect((await as(owner).post(path)).status).toBe(404);
    }
  });
});

describe("a grown-up's family", () => {
  it("is made the first time they open My kids, with a code and no kids, name or grade", async () => {
    const parent = await createParent();

    const res = await as(parent).get("/Family");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(fieldsOf(res.body[0])).toEqual(["_id", "code", "kids"]);
    expect(res.body[0].code).toMatch(A_CODE);
    expect(res.body[0].kids).toEqual([]);
    const saved = await Class.findOne().lean();
    expect(String(saved?.owner)).toBe(String(parent._id));
    expect(saved).toMatchObject({ main: true, paused: false, kidCount: 0 });
    expect(saved).not.toHaveProperty("name");
    expect(saved).not.toHaveProperty("grade");
  });

  it("stays the same one, however often and however fast they ask", async () => {
    const parent = await createParent();

    const answers = await Promise.all(Array.from({ length: 12 }, () => as(parent).get("/Family")));

    for (const res of answers) expect(res.status).toBe(200);
    expect(new Set(answers.map((res) => res.body[0]._id)).size).toBe(1);
    expect(await Class.countDocuments()).toBe(1);
    expect((await as(parent).get("/Family")).body).toEqual(answers[0].body);
  });

  it("is each grown-up's own", async () => {
    const one = await createParent(1);
    const two = await createParent(2);

    const [mine, theirs] = [await familyOf(one), await familyOf(two)];

    expect(mine._id).not.toBe(theirs._id);
    expect(mine.code).not.toBe(theirs.code);
  });

  it("keeps working for a class made before families", async () => {
    const owner = await createOwner();
    const old = await Class.create({ code: "BCDFGH", owner: owner._id, name: "Room 12", grade: "5" });
    await Profile.create({ id: KID, firstName: "Calm Owl", role: "kid", classId: old._id, secret: "frog map tent" });

    const res = await as(owner).get("/Family");

    expect(res.body).toEqual([
      {
        _id: String(old._id),
        code: "BCDFGH",
        kids: [{ id: KID, name: "Calm Owl", devices: 0, private: false, set: null, canRename: true }],
      },
    ]);
    const added = await as(owner).post(`/Family/${old._id}/kids`);
    expect(added.status).toBe(201);
    expect(added.body.kids).toHaveLength(2);
    expect((await Class.findById(old._id).lean())?.kidCount).toBe(2);
  });
});

describe("adding a kid", () => {
  it("makes a kid with a picked name and secret words, and nothing personal", async () => {
    const parent = await createParent();
    const { _id } = await familyOf(parent);

    const res = await as(parent).post(`/Family/${_id}/kids`, { firstName: "Mia", lastName: "Torres", email: "mia@example.com" });

    expect(res.status).toBe(201);
    expect(res.body.kids).toHaveLength(1);
    const [kid] = res.body.kids;
    expect(fieldsOf(kid)).toEqual(["canRename", "devices", "id", "name", "private", "set"]);
    const [adjective, animal] = kid.name.split(" ");
    expect(ADJECTIVES).toContain(adjective);
    expect(ANIMALS).toContain(animal);
    expect(kid.id).toMatch(/^kid-[0-9a-f-]{36}$/);

    const saved = await Profile.findOne({ id: kid.id }).select("+secret").lean();
    expect(saved).toMatchObject({ firstName: kid.name, role: "kid", isAdmin: false });
    expect(String(saved?.classId)).toBe(_id);
    expect(saved?.secret).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    expect(saved).not.toHaveProperty("email");
    expect(saved).not.toHaveProperty("lastName");
    expect(saved).not.toHaveProperty("grade");
    expect(JSON.stringify(res.body)).not.toContain(saved?.secret);
  });

  it(`stops at ${MAX_KIDS} kids, each with a different name`, async () => {
    const parent = await createParent();
    let kids: { name: string }[] = [];
    for (let i = 0; i < MAX_KIDS; i++) kids = (await addKid(parent)).body.kids;

    expect(new Set(kids.map((kid) => kid.name)).size).toBe(MAX_KIDS);
    const full = await addKid(parent);
    expect(full.status).toBe(409);
    expect(full.body).toEqual({ message: `A family can have ${MAX_KIDS} kids at most` });
    expect(await Profile.countDocuments({ role: "kid" })).toBe(MAX_KIDS);
  });

  it("stops there even when many requests arrive together", async () => {
    const parent = await createParent();
    const { _id } = await familyOf(parent);

    const answers = await Promise.all(Array.from({ length: 20 }, () => as(parent).post(`/Family/${_id}/kids`)));

    expect(answers.filter((res) => res.status === 201)).toHaveLength(MAX_KIDS);
    expect(answers.filter((res) => res.status === 409)).toHaveLength(20 - MAX_KIDS);
    expect(await Profile.countDocuments({ role: "kid" })).toBe(MAX_KIDS);
    expect((await Class.findById(_id).lean())?.kidCount).toBe(MAX_KIDS);
  });

  it("lets the site's owner go past a parent's limit", async () => {
    const owner = await createOwner();
    for (let i = 0; i < MAX_KIDS; i++) await addKid(owner);

    expect((await addKid(owner)).status).toBe(201);
    expect(MAX_KIDS_OWNER).toBeGreaterThan(MAX_KIDS);
  });

  it("only adds to the grown-up's own family", async () => {
    const one = await createParent(1);
    const two = await createParent(2);
    const theirs = await familyOf(two);

    expect((await as(one).post(`/Family/${theirs._id}/kids`)).status).toBe(404);
    expect((await as(one).post("/Family/not-an-id/kids")).status).toBe(400);
    expect(await Profile.countDocuments({ role: "kid" })).toBe(0);
  });
});

describe("a kid's secret words", () => {
  const parentWithKid = async (n = 1) => {
    const parent = await createParent(n);
    const [kid] = (await addKid(parent)).body.kids;
    return { parent, kid };
  };

  it("are shown to their grown-up when asked for", async () => {
    const { parent, kid } = await parentWithKid();

    const res = await as(parent).get(`/Family/kids/${kid.id}/secret`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ secret: (await Profile.findOne({ id: kid.id }).select("+secret").lean())?.secret });
  });

  it("can be made new, which ends the kid's sign-ins", async () => {
    const { parent, kid } = await parentWithKid();
    const old = (await as(parent).get(`/Family/kids/${kid.id}/secret`)).body.secret;

    const res = await as(parent).post(`/Family/kids/${kid.id}/secret`);

    expect(res.status).toBe(200);
    expect(res.body.secret).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    expect(res.body.secret).not.toBe(old);
    expect((await as(parent).get(`/Family/kids/${kid.id}/secret`)).body).toEqual(res.body);
    expect((await Profile.findOne({ id: kid.id }).lean())?.tokenVersion).toBe(1);
    expect((await as({ id: kid.id }).get("/Login")).status).toBe(401);
  });

  it("are only for the grown-up's own kids", async () => {
    const { parent } = await parentWithKid(1);
    const { kid: theirs } = await parentWithKid(2);
    const before = (await Profile.findOne({ id: theirs.id }).select("+secret").lean())?.secret;
    const student = await createUser({ id: "google-user-9", email: "nine@example.com" });

    for (const [id, status] of [[theirs.id, 404], [student.id, 400], ["kid-22222222-2222-2222-2222-222222222222", 404]] as const) {
      expect((await as(parent).get(`/Family/kids/${id}/secret`)).status).toBe(status);
      expect((await as(parent).post(`/Family/kids/${id}/secret`)).status).toBe(status);
    }
    expect((await Profile.findOne({ id: theirs.id }).select("+secret").lean())?.secret).toBe(before);
  });
});

describe("a kid's secret stays out of every other answer", () => {
  it("isn't in the kid's own profile, the gallery, the teacher's queue or My kids", async () => {
    const owner = await createOwner();
    const [{ id }] = (await addKid(owner)).body.kids;
    const kid = await Profile.findOne({ id }).select("+secret");
    if (!kid?.secret) throw new Error("No kid was saved");
    await createSentence(kid, { approved: true, show: "Frost bit my fingers." });
    await createSentence(kid, { title: "day2", show: "The road shimmered." });

    const answers = [
      await as(kid).get("/Login"),
      await request(app).get("/Collections"),
      await as(owner).get("/Admin"),
      await as(owner).get("/Family"),
    ];

    for (const res of answers) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(kid.secret);
    }
    expect(answers[1].body[0].author).toStrictEqual({ firstName: kid.firstName });
  });
});

describe("a parent is not a teacher", () => {
  it("can't open the Teacher page or any admin route", async () => {
    const parent = await createParent();

    for (const path of ["/Admin", "/Admin/count", "/Admin/tips", "/Admin/decisions", "/Admin/reviewer", "/Admin/owner"]) {
      expect((await as(parent).get(path)).status).toBe(403);
    }
  });
});

describe("the test parent (staging only)", () => {
  const KEY = "k".repeat(40);
  const signIn = (fresh?: boolean) =>
    request(app)
      .post("/auth/test")
      .send({ secret: mintTestPass(KEY, Math.floor(Date.now() / 1000) + 3600), role: "parent", fresh });
  beforeEach(() => {
    vi.stubEnv("TEST_LOGIN_KEY", KEY);
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");
  });

  it("is a grown-up who isn't a teacher, and its kids are test accounts", async () => {
    const res = await signIn();

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: `${TEST_ACCOUNT_PREFIX}parent`, isAdmin: false });
    const parent = { id: res.body.user.id };
    const [kid] = (await addKid(parent)).body.kids;
    expect(kid.id).toMatch(/^test-kid-[0-9a-f-]{36}$/);
    expect((await as(parent).get(`/Family/kids/${kid.id}/secret`)).status).toBe(200);

    // What the kid writes is for the test teacher's queue only, never the real one
    const saved = await Profile.findOne({ id: kid.id }).orFail();
    await createSentence(saved, { show: "The road shimmered." });
    const realTeacher = await createAdmin();
    const testTeacher = await createAdmin({ id: `${TEST_ACCOUNT_PREFIX}admin`, email: "qa@example.com" });
    expect((await as(realTeacher).get("/Admin")).body).toHaveLength(0);
    expect((await as(testTeacher).get("/Admin")).body).toHaveLength(1);
  });

  it("starts with an empty family after fresh: true, and loses nobody else's kids", async () => {
    const parent = { id: (await signIn()).body.user.id };
    const [kid] = (await addKid(parent)).body.kids;
    await addKid(parent);
    const saved = await Profile.findOne({ id: kid.id }).orFail();
    const sentence = await createSentence(saved, { approved: true, show: "The road shimmered." });
    const other = await createParent();
    const [theirs] = (await addKid(other)).body.kids;
    const liked = await createSentence(await Profile.findOne({ id: theirs.id }).orFail(), { approved: true, likedBy: [saved._id] });

    expect((await signIn(true)).status).toBe(200);

    const family = (await as(parent).get("/Family")).body;
    expect(family).toHaveLength(1);
    expect(family[0].kids).toEqual([]);
    expect(await Profile.exists({ id: kid.id })).toBeNull();
    expect(await Sentence.exists({ _id: sentence._id })).toBeNull();
    expect((await Sentence.findById(liked._id).lean())?.likedBy).toEqual([]);
    expect(await Profile.exists({ id: theirs.id })).toBeTruthy();
    // The places are free again
    for (let i = 0; i < MAX_KIDS; i++) expect((await addKid(parent)).status).toBe(201);
  });

  it("leaves no pause behind after fresh: true, and keeps one without it", async () => {
    const parent = { id: (await signIn()).body.user.id };
    const { _id } = await familyOf(parent);
    await Class.updateOne({ _id }, { $set: { paused: true } });

    expect((await signIn()).status).toBe(200);
    expect((await addKid(parent)).status).toBe(409);

    expect((await signIn(true)).status).toBe(200);
    expect((await Class.findById(_id).lean())?.paused).toBe(false);
    expect((await addKid(parent)).status).toBe(201);
  });

  it("leaves no start code behind after fresh: true", async () => {
    const parent = { id: (await signIn()).body.user.id };
    const { _id, kids } = (await addKid(parent)).body;
    expect((await as(parent).post(`/Family/${_id}/start`, { kind: "ours", kidIds: [kids[0].id] })).status).toBe(201);

    expect((await signIn(true)).status).toBe(200);

    expect((await Class.findById(_id).lean())?.startCodes ?? []).toEqual([]);
  });
});

describe("My kids: what the page needs for each kid", () => {
  const signInKid = (code: string, kidId: string, secret: string) => request(app).post("/auth/kid").send({ code, kidId, secret });
  const setUp = async () => {
    const parent = await createParent();
    const family = (await addKid(parent)).body;
    const kid = family.kids[0];
    const { secret } = (await as(parent).get(`/Family/kids/${kid.id}/secret`)).body;
    return { parent, family, kid, secret };
  };

  it("lists each kid with no devices, not private, and a name that can still change", async () => {
    const { family, kid } = await setUp();

    expect(fieldsOf(kid)).toEqual(["canRename", "devices", "id", "name", "private", "set"]);
    expect(kid).toMatchObject({ devices: 0, private: false, canRename: true });
    expect(JSON.stringify(family)).not.toMatch(/secret|keyHash|example\.com/);
  });

  it("picks another name until the kid's first sign-in, then keeps the name", async () => {
    const { parent, family, kid, secret } = await setUp();

    const renamed = await as(parent).post(`/Family/kids/${kid.id}/name`);
    expect(renamed.status).toBe(200);
    const newName = renamed.body.kids[0].name;
    expect(newName).not.toBe(kid.name);
    expect(newName.split(" ")).toHaveLength(2);

    expect((await signInKid(family.code, kid.id, secret)).status).toBe(200);
    expect((await familyOf(parent)).kids[0].canRename).toBe(false);
    const refused = await as(parent).post(`/Family/kids/${kid.id}/name`);
    expect(refused.status).toBe(409);
    expect((await familyOf(parent)).kids[0].name).toBe(newName);
  });

  it("counts the devices that know a kid, and signs the kid out on every one", async () => {
    const { parent, family, kid, secret } = await setUp();
    const session = (await signInKid(family.code, kid.id, secret)).get("Set-Cookie")!.find((c) => c.startsWith("session="))!.split(";")[0];
    await request(app).post("/auth/device").set("Cookie", session).send({});
    await Profile.updateOne({ id: kid.id }, { $push: { devices: { keyHash: "old", until: new Date(Date.now() - 1000), by: "kid" } } });

    // The device that has run out isn't counted
    expect((await familyOf(parent)).kids[0].devices).toBe(1);

    const res = await request(app).delete(`/Family/kids/${kid.id}/devices`).set("Cookie", sessionCookie(parent));
    expect(res.status).toBe(200);
    expect(res.body.kids[0].devices).toBe(0);
  });

  it("keeps a notebook private, and not", async () => {
    const { parent, kid } = await setUp();
    const put = (body: object) => request(app).put(`/Family/kids/${kid.id}/private`).set("Cookie", sessionCookie(parent)).send(body);

    expect((await put({ private: true })).body.kids[0].private).toBe(true);
    expect((await Profile.findOne({ id: kid.id }).lean())!.keepPrivate).toBe(true);
    expect((await put({ private: false })).body.kids[0].private).toBe(false);
    for (const body of [{}, { private: "yes" }, { private: 1 }]) expect((await put(body)).status).toBe(400);
  });

  it("sets where a kid starts, and says the set of their next Tell", async () => {
    const { parent, kid } = await setUp();
    const put = (body: object) => request(app).put(`/Family/kids/${kid.id}/set`).set("Cookie", sessionCookie(parent)).send(body);
    const setNow = async () => (await familyOf(parent)).kids[0].set;

    // Nobody has picked, and nothing is written
    expect(await setNow()).toBeNull();
    const res = await put({ set: "intermediate" });
    expect(res.status).toBe(200);
    expect(res.body.kids[0].set).toBe("intermediate");
    expect((await Profile.findOne({ id: kid.id }).lean())!.startSet).toBe("intermediate");
    for (const body of [{}, { set: "hard" }, { set: null }]) expect((await put(body)).status).toBe(400);
    expect(await setNow()).toBe("intermediate");
  });

  it("works a kid's set out from what they wrote, each kid on their own", async () => {
    const { parent, kid } = await setUp();
    const sister = (await addKid(parent)).body.kids[1] as { id: string };
    const { _id: author } = (await Profile.findOne({ id: kid.id }).lean())!;
    const write = (from: number, to: number) =>
      Promise.all(tellList.slice(from, to).map(({ id: title }) => createSentence({ _id: author, id: kid.id }, { title, show: "Only for the kid" })));
    const sets = async () => (await familyOf(parent)).kids.map((k: { set: string | null }) => k.set);

    // Written something, picked nothing: they started at Starter
    await write(0, 1);
    expect(await sets()).toEqual(["beginner", null]);
    // Starter is all written: their next Tell is in Stretch
    await write(1, 50);
    expect(await sets()).toEqual(["intermediate", null]);
    // Their grown-up picks the finished set: saved, and the answer says where they are
    const res = await request(app).put(`/Family/kids/${kid.id}/set`).set("Cookie", sessionCookie(parent)).send({ set: "beginner" });
    expect(res.body.kids[0].set).toBe("intermediate");
    expect((await Profile.findOne({ id: sister.id }).lean())!.startSet).toBeUndefined();
    // The words of what they wrote are never sent
    expect(JSON.stringify(res.body)).not.toContain("Only for the kid");
  });

  it("makes a new code: the old one is no family's, the kids and their words stay", async () => {
    const { parent, family, kid, secret } = await setUp();

    const res = await as(parent).post(`/Family/${family._id}/code`);

    expect(res.status).toBe(200);
    expect(res.body.code).toMatch(A_CODE);
    expect(res.body.code).not.toBe(family.code);
    expect(res.body.kids.map((k: { id: string }) => k.id)).toEqual([kid.id]);
    expect((await request(app).post("/auth/class").send({ code: family.code })).status).toBe(404);
    expect((await signInKid(family.code, kid.id, secret)).status).toBe(401);
    expect((await signInKid(res.body.code, kid.id, secret)).status).toBe(200);
  });

  it("is only for the kid's own grown-up", async () => {
    const { family, kid } = await setUp();
    const other = await createParent(2);
    const student = await createUser();

    for (const user of [other, student]) {
      const status = user === other ? 404 : 403;
      expect((await as(user).post(`/Family/kids/${kid.id}/name`)).status).toBe(status);
      expect((await request(app).put(`/Family/kids/${kid.id}/private`).set("Cookie", sessionCookie(user)).send({ private: true })).status).toBe(status);
      expect((await request(app).put(`/Family/kids/${kid.id}/set`).set("Cookie", sessionCookie(user)).send({ set: "advanced" })).status).toBe(status);
      expect((await as(user).post(`/Family/${family._id}/code`)).status).toBe(status);
    }
    expect((await request(app).post(`/Family/${family._id}/code`)).status).toBe(401);
    const stored = await Profile.findOne({ id: kid.id }).lean();
    expect(stored).toMatchObject({ firstName: kid.name, keepPrivate: false });
    expect(stored!.startSet).toBeUndefined();
    expect((await Class.findById(family._id).lean())!.code).toBe(family.code);
  });
});

// Task 17: the owner paused the family
describe("My kids while the family is paused", () => {
  const pausedFamily = async () => {
    const parent = await createParent();
    const { _id, kids } = (await addKid(parent)).body;
    await Class.updateOne({ _id }, { $set: { paused: true } });
    return { parent, familyId: _id as string, kid: kids[0] as { id: string; name: string } };
  };

  it("says so on the family, and only then", async () => {
    const parent = await createParent();
    expect(fieldsOf((await addKid(parent)).body)).not.toContain("paused");

    const { parent: theirs } = { parent: await createParent(2) };
    const { _id } = (await addKid(theirs)).body;
    await Class.updateOne({ _id }, { $set: { paused: true } });

    expect((await familyOf(theirs)).paused).toBe(true);
    expect(fieldsOf(await familyOf(parent))).not.toContain("paused");
  });

  // The kid signed in in one tab; the sentence is from a student's page in
  // another. The refusal says it isn't about that student.
  it("refuses a save, and says so when it's from someone else's page", async () => {
    const { kid } = await pausedFamily();
    const profile = await Profile.findOne({ id: kid.id }).orFail();
    const save = (from: string) =>
      request(app).post("/MyPage").set("Cookie", sessionCookie(profile)).send({ from, title: "day1", show: "Frost bit my nose." });

    const others = await save("a-student");
    expect(others.status).toBe(403);
    expect(others.body).toMatchObject({ paused: true, otherWriter: true });
    expect((await save(kid.id)).body).not.toHaveProperty("otherWriter");
  });

  it("adds no kid, and takes no place", async () => {
    const { parent, familyId } = await pausedFamily();

    const res = await as(parent).post(`/Family/${familyId}/kids`);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Writing is paused for now, so you can't add a kid" });
    expect((await Class.findById(familyId).lean())?.kidCount).toBe(1);
    expect(await Profile.countDocuments({ classId: familyId })).toBe(1);
  });

  it("gives no new secret, and the old one, the devices and the sessions stay", async () => {
    const { parent, kid } = await pausedFamily();
    const before = await Profile.findOne({ id: kid.id }).select("+secret").lean();

    const res = await as(parent).post(`/Family/kids/${kid.id}/secret`);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Writing is paused for now, so there are no new secrets" });
    const after = await Profile.findOne({ id: kid.id }).select("+secret").lean();
    expect(after?.secret).toBe(before?.secret);
    expect(after?.tokenVersion).toBe(before?.tokenVersion);
  });

  it("still renames, keeps private, shows the secret, gives a new code and signs out on every device", async () => {
    const { parent, familyId, kid } = await pausedFamily();
    await Profile.updateOne({ id: kid.id }, { $push: { devices: { keyHash: "one", until: new Date(Date.now() + 1000), by: "kid" } } });
    const code = (await familyOf(parent)).code;

    const renamed = await as(parent).post(`/Family/kids/${kid.id}/name`);
    expect(renamed.status).toBe(200);
    expect(renamed.body.kids[0].name).not.toBe(kid.name);
    const kept = await request(app).put(`/Family/kids/${kid.id}/private`).set("Cookie", sessionCookie(parent)).send({ private: true });
    expect(kept.body.kids[0].private).toBe(true);
    expect((await as(parent).get(`/Family/kids/${kid.id}/secret`)).status).toBe(200);
    const renewed = await as(parent).post(`/Family/${familyId}/code`);
    expect(renewed.status).toBe(200);
    expect(renewed.body.code).not.toBe(code);
    const signedOut = await request(app).delete(`/Family/kids/${kid.id}/devices`).set("Cookie", sessionCookie(parent));
    expect(signedOut.status).toBe(200);
    expect((await Profile.findOne({ id: kid.id }).lean())?.devices).toEqual([]);
    // ...and each answer still says the family is paused
    for (const res of [renamed, kept, renewed, signedOut]) expect(res.body.paused).toBe(true);
  });

  it("says why a signed-in kid's name stays, with no period at its end (the page adds it)", async () => {
    const parent = await createParent();
    const [kid] = (await addKid(parent)).body.kids;
    await Profile.updateOne({ id: kid.id }, { $set: { signedIn: true } });

    const res = await as(parent).post(`/Family/kids/${kid.id}/name`);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "This kid has signed in, so their name stays" });
  });
});

// The only limit on reading and renewing a kid's secret words
// (tasks/review-small-fixes-plan.md)
describe("the My kids request limit", () => {
  it("refuses a grown-up's secret-words requests past the limit in a minute", async () => {
    const parent = await createParent();
    // Adding the kid is one of the minute's requests, and so is the family look-up
    const [kid] = (await addKid(parent)).body.kids;
    for (let i = 0; i < CLASSES_REQUESTS_PER_MINUTE - 2; i++) {
      expect((await as(parent).get(`/Family/kids/${kid.id}/secret`)).status).toBe(200);
    }
    expect((await as(parent).get(`/Family/kids/${kid.id}/secret`)).status).toBe(429);
  });
});
