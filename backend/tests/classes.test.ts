import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import Class, { MAX_KIDS } from "../models/class.js";
import Profile from "../models/profile.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { isKidAccount } from "../config/kidAccounts.js";
import {
  ADJECTIVES,
  ANIMALS,
  CODE_CHARACTERS,
  SECRET_WORDS,
  newClassCode,
  newPickedName,
  newSecret,
} from "../utils/kidWords.js";
import { createAdmin, createSentence, createUser, fieldsOf, sessionCookie } from "./helpers.js";

// My class on the Teacher page: the site's owner makes a class, adds kids
// (the app picks each name and secret), and looks up or renews a secret.

const OWNER = "owner@example.com";
const as = (user: { id: string }) => ({
  get: (path: string) => request(app).get(path).set("Cookie", sessionCookie(user)),
  post: (path: string, body: object = {}) => request(app).post(path).set("Cookie", sessionCookie(user)).send(body),
});
const createOwner = () => createAdmin({ email: OWNER });
const newClass = async (owner: { id: string }) => (await as(owner).post("/Admin/classes", { name: "Room 12", grade: "5" })).body;

beforeEach(() => vi.stubEnv("OWNER_EMAIL", OWNER));
afterEach(() => vi.unstubAllEnvs());

describe("the words the app picks from", () => {
  it("makes class codes with no look-alike characters and no vowels", () => {
    expect(CODE_CHARACTERS).not.toMatch(/[01OILAEU]/);
    for (let i = 0; i < 200; i++) expect(newClassCode()).toMatch(/^[BCDFGHJKMNPQRSTVWXYZ2-9]{6}$/);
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

  it("picks a name nobody in the class has, until none are left", () => {
    const all = ADJECTIVES.flatMap((adjective) => ANIMALS.map((animal) => `${adjective} ${animal}`));
    expect(newPickedName(all.slice(1))).toBe(all[0]);
    expect(newPickedName(all)).toBeUndefined();
    expect(all.length).toBeGreaterThan(MAX_KIDS * 10);
  });
});

describe("who can use the class page", () => {
  const routes = [
    ["get", "/Admin/classes"],
    ["post", "/Admin/classes"],
    ["post", "/Admin/classes/000000000000000000000000/kids"],
    ["get", "/Admin/classes/000000000000000000000000/slips"],
    ["get", "/Admin/kids/kid-00000000-0000-0000-0000-000000000000/secret"],
    ["post", "/Admin/kids/kid-00000000-0000-0000-0000-000000000000/secret"],
  ] as const;

  it("needs a login", async () => {
    for (const [method, path] of routes) expect((await request(app)[method](path)).status).toBe(401);
  });

  it("refuses students, teachers who aren't the owner, and test accounts", async () => {
    const student = await createUser({ email: "s@example.com" });
    const teacher = await createAdmin();
    const qa = await createAdmin({ id: `${TEST_ACCOUNT_PREFIX}admin`, email: "qa@example.com" });
    for (const user of [student, teacher, qa]) {
      for (const [method, path] of routes) expect((await as(user)[method](path)).status).toBe(403);
    }
    expect(await Class.countDocuments()).toBe(0);
  });
});

describe("making a class", () => {
  it("gives it a code, and starts with no kids", async () => {
    const owner = await createOwner();

    const res = await as(owner).post("/Admin/classes", { name: "  Room 12 ", grade: "5" });

    expect(res.status).toBe(201);
    expect(fieldsOf(res.body)).toEqual(["_id", "code", "grade", "kids", "name"]);
    expect(res.body).toMatchObject({ name: "Room 12", grade: "5", kids: [] });
    expect(res.body.code).toMatch(/^[BCDFGHJKMNPQRSTVWXYZ2-9]{6}$/);
    expect((await as(owner).get("/Admin/classes")).body).toEqual([res.body]);
  });

  it.each([
    [{ grade: "5" }, "The class needs a name"],
    [{ name: "   ", grade: "5" }, "The class needs a name"],
    [{ name: "x".repeat(41), grade: "5" }, "The class's name can't be longer than 40 characters"],
    [{ name: "Room 12", grade: "3" }, "The grade must be 4, 5, 6 or 7"],
    [{ name: { $gt: "" }, grade: "5" }, "The class needs a name"],
  ])("refuses %j", async (body, message) => {
    const res = await as(await createOwner()).post("/Admin/classes", body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message });
    expect(await Class.countDocuments()).toBe(0);
  });
});

describe("adding a kid", () => {
  it("makes a kid with a picked name and secret words, and nothing personal", async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);

    const res = await as(owner).post(`/Admin/classes/${_id}/kids`, { firstName: "Mia", lastName: "Torres", email: "mia@example.com" });

    expect(res.status).toBe(201);
    expect(res.body.kids).toHaveLength(1);
    const [kid] = res.body.kids;
    expect(fieldsOf(kid)).toEqual(["id", "name"]);
    const [adjective, animal] = kid.name.split(" ");
    expect(ADJECTIVES).toContain(adjective);
    expect(ANIMALS).toContain(animal);
    expect(isKidAccount(kid.id)).toBe(true);

    const saved = await Profile.findOne({ id: kid.id }).select("+secret").lean();
    expect(saved).toMatchObject({ firstName: kid.name, role: "kid", isAdmin: false });
    expect(String(saved?.classId)).toBe(_id);
    expect(saved?.secret).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    expect(saved).not.toHaveProperty("email");
    expect(saved).not.toHaveProperty("lastName");
    expect(saved).not.toHaveProperty("grade");
    expect(JSON.stringify(res.body)).not.toContain(saved?.secret);
  });

  it("adds many kids at once, each with a name and secret of their own", async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);

    const res = await as(owner).post(`/Admin/classes/${_id}/kids`, { count: 30 });

    expect(res.status).toBe(201);
    expect(res.body.kids).toHaveLength(30);
    expect(new Set(res.body.kids.map((kid: { name: string }) => kid.name)).size).toBe(30);
    const saved = await Profile.find({ role: "kid" }).select("+secret").lean();
    expect(saved).toHaveLength(30);
    for (const kid of saved) expect(kid.secret).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
  });

  it("adds nobody when the class has no room for them all", async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);
    await as(owner).post(`/Admin/classes/${_id}/kids`, { count: MAX_KIDS - 1 });

    const res = await as(owner).post(`/Admin/classes/${_id}/kids`, { count: 2 });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "This class has room for 1 more kid" });
    expect(await Profile.countDocuments({ role: "kid" })).toBe(MAX_KIDS - 1);
  });

  it.each([[{ count: 0 }], [{ count: 41 }], [{ count: 1.5 }], [{ count: "3" }], [{ count: { $gt: 0 } }]])("refuses %j", async (body) => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);

    expect((await as(owner).post(`/Admin/classes/${_id}/kids`, body)).status).toBe(400);
    expect(await Profile.countDocuments({ role: "kid" })).toBe(0);
  });

  it("gives every kid in a class a different name, up to the most a class can hold", async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);
    let kids: { name: string }[] = [];
    for (let i = 0; i < MAX_KIDS; i++) kids = (await as(owner).post(`/Admin/classes/${_id}/kids`)).body.kids;

    expect(new Set(kids.map((kid) => kid.name)).size).toBe(MAX_KIDS);
    const full = await as(owner).post(`/Admin/classes/${_id}/kids`);
    expect(full.status).toBe(409);
    expect(full.body).toEqual({ message: `A class can have ${MAX_KIDS} kids at most` });
  });

  it("only adds to the owner's own class", async () => {
    const owner = await createOwner();
    const other = await createAdmin({ id: "google-admin-2", email: "other@example.com" });
    const theirs = await Class.create({ code: "BCDFGH", owner: other._id, name: "Theirs", grade: "4" });

    expect((await as(owner).post(`/Admin/classes/${theirs._id}/kids`)).status).toBe(404);
    expect((await as(owner).post("/Admin/classes/not-an-id/kids")).status).toBe(400);
    expect(await Profile.countDocuments({ role: "kid" })).toBe(0);
  });
});

describe("a kid's secret words", () => {
  const classWithKid = async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);
    const [kid] = (await as(owner).post(`/Admin/classes/${_id}/kids`)).body.kids;
    return { owner, kid };
  };

  it("are shown to the owner when asked for", async () => {
    const { owner, kid } = await classWithKid();

    const res = await as(owner).get(`/Admin/kids/${kid.id}/secret`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ secret: (await Profile.findOne({ id: kid.id }).select("+secret").lean())?.secret });
  });

  it("can be made new, which ends the kid's logins", async () => {
    const { owner, kid } = await classWithKid();
    const old = (await as(owner).get(`/Admin/kids/${kid.id}/secret`)).body.secret;

    const res = await as(owner).post(`/Admin/kids/${kid.id}/secret`);

    expect(res.status).toBe(200);
    expect(res.body.secret).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    expect(res.body.secret).not.toBe(old);
    expect((await as(owner).get(`/Admin/kids/${kid.id}/secret`)).body).toEqual(res.body);
    expect((await Profile.findOne({ id: kid.id }).lean())?.tokenVersion).toBe(1);
  });

  it("made new also clear any wait that wrong tries left", async () => {
    const { owner, kid } = await classWithKid();
    const soon = new Date(Date.now() + 60_000);
    await Profile.updateOne({ id: kid.id }, { $set: { wrongTries: 9, tryAgainAt: soon, knownWrongTries: 4, knownTryAgainAt: soon } });

    await as(owner).post(`/Admin/kids/${kid.id}/secret`);

    const saved = await Profile.findOne({ id: kid.id }).lean();
    expect(saved).toMatchObject({ wrongTries: 0, knownWrongTries: 0 });
    expect(saved).not.toHaveProperty("tryAgainAt");
    expect(saved).not.toHaveProperty("knownTryAgainAt");
  });

  it("can be made new, and then the kid's old login no longer works", async () => {
    const { owner, kid } = await classWithKid();
    await as(owner).post(`/Admin/kids/${kid.id}/secret`);
    // The kid's old login no longer works
    expect((await as({ id: kid.id }).get("/Login")).status).toBe(401);
  });

  it("are only for kids in the owner's own classes", async () => {
    const { owner } = await classWithKid();
    const other = await createAdmin({ id: "google-admin-2", email: "other@example.com" });
    const theirs = await Class.create({ code: "BCDFGH", owner: other._id, name: "Theirs", grade: "4" });
    const kid = await Profile.create({ id: "kid-11111111-1111-1111-1111-111111111111", firstName: "Calm Owl", role: "kid", classId: theirs._id, secret: "frog map tent" });
    const student = await createUser({ id: "google-user-9", email: "nine@example.com" });

    for (const id of [kid.id, student.id, "kid-22222222-2222-2222-2222-222222222222"]) {
      const expected = id === student.id ? 400 : 404;
      expect((await as(owner).get(`/Admin/kids/${id}/secret`)).status).toBe(expected);
      expect((await as(owner).post(`/Admin/kids/${id}/secret`)).status).toBe(expected);
    }
    expect((await Profile.findOne({ id: kid.id }).select("+secret").lean())?.secret).toBe("frog map tent");
  });
});

describe("the slips to print", () => {
  it("list every kid's name and secret words, in the class page's order", async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);
    const { kids } = (await as(owner).post(`/Admin/classes/${_id}/kids`, { count: 5 })).body;

    const res = await as(owner).get(`/Admin/classes/${_id}/slips`);

    expect(res.status).toBe(200);
    expect(res.body.map((slip: { name: string }) => slip.name)).toEqual(kids.map((kid: { name: string }) => kid.name));
    for (const slip of res.body) {
      expect(fieldsOf(slip)).toEqual(["name", "secret"]);
      expect(slip.secret).toBe((await Profile.findOne({ firstName: slip.name }).select("+secret").lean())?.secret);
    }
  });

  it("are only for the owner's own class", async () => {
    const owner = await createOwner();
    const other = await createAdmin({ id: "google-admin-2", email: "other@example.com" });
    const theirs = await Class.create({ code: "BCDFGH", owner: other._id, name: "Theirs", grade: "4" });
    await Profile.create({ id: "kid-11111111-1111-1111-1111-111111111111", firstName: "Calm Owl", role: "kid", classId: theirs._id, secret: "frog map tent" });

    const res = await as(owner).get(`/Admin/classes/${theirs._id}/slips`);

    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toContain("frog");
    expect((await as(owner).get("/Admin/classes/nope/slips")).status).toBe(400);
  });
});

describe("a kid's secret stays out of every other answer", () => {
  it("isn't in the kid's own profile, the gallery or the teacher's queue", async () => {
    const owner = await createOwner();
    const { _id } = await newClass(owner);
    const [{ id }] = (await as(owner).post(`/Admin/classes/${_id}/kids`)).body.kids;
    const kid = await Profile.findOne({ id }).select("+secret");
    if (!kid?.secret) throw new Error("No kid was saved");
    await createSentence(kid, { approved: true, show: "Frost bit my fingers." });
    await createSentence(kid, { title: "day2", show: "The road shimmered." });

    const answers = [
      await as(kid).get("/Login"),
      await request(app).get("/Collections"),
      await as(owner).get("/Admin"),
      await as(owner).get("/Admin/classes"),
    ];

    for (const res of answers) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain(kid.secret);
    }
    expect(answers[1].body[0].author).toStrictEqual({ firstName: kid.firstName });
  });
});
