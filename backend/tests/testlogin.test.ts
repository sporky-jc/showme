import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { STAGING_PROJECT } from "../controllers/testLogin.js";
import { TECHNIQUES } from "../contract/api.js";
import mongoose from "mongoose";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { createSentence, createUser, tokenFromLogin } from "./helpers.js";
import { mintTestPass } from "../utils/testPass.js";
import { isTestAccount } from "../config/testAccounts.js";

// A key long enough for the test login door to agree to open, and a pass
// signed with it that is good for an hour (what QA Wolf sends as "secret")
const KEY = "k".repeat(64);
const pass = (key = KEY) => mintTestPass(key, Math.floor(Date.now() / 1000) + 60 * 60);

// Each test chooses its own settings; restore the real ones afterwards
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /auth/test (test-only login, for automated browser tests on staging)", () => {
  describe("when the door is open (staging)", () => {
    beforeEach(() => {
      vi.stubEnv("TEST_LOGIN_KEY", KEY);
      vi.stubEnv("GCLOUD_PROJECT", "showme-staging");
    });

    describe("the grown-ups for Remove and Delete (task 18)", () => {
      const login = (role: string, fresh?: boolean) => request(app).post("/auth/test").send({ secret: pass(), role, fresh });

      it("are grown-ups of their own, each with a family of its own", async () => {
        vi.stubEnv("FEATURES", "classCodes");
        const ids = [];
        for (const role of ["parent", "parent-remove", "parent-delete"]) {
          const res = await login(role);
          expect(res.status).toBe(200);
          const family = await request(app).get("/Family").set("Cookie", `session=${tokenFromLogin(res)}`);
          expect(family.status).toBe(200);
          ids.push(family.body[0]._id);
        }
        expect(new Set(ids).size).toBe(3);
        expect(await Profile.countDocuments({ id: { $in: ["test-parent-remove", "test-parent-delete"] }, role: "grownUp", isAdmin: false })).toBe(2);
      });

      it("fresh clears a deletion pressed or taken up, kids being removed, and what was still to finish", async () => {
        vi.stubEnv("FEATURES", "classCodes");
        const first = await login("parent-delete");
        const parent = await Profile.findOne({ id: "test-parent-delete" }).orFail();
        await request(app).get("/Family").set("Cookie", `session=${tokenFromLogin(first)}`);
        const family = await Class.findOne({ owner: parent._id }).orFail();
        const kid = await Profile.create({ id: "test-kid-11111111-1111-1111-1111-111111111111", firstName: "Brave Otter", role: "kid", classId: family._id, removeAt: new Date(0), removingSince: new Date(0) });
        const gone = { profile: new mongoose.Types.ObjectId(), id: "test-kid-22222222-2222-2222-2222-222222222222", at: new Date(), sentences: [] };
        await Class.updateOne({ _id: family._id }, { $set: { toFinish: [gone], kidCount: 1 } });
        await createSentence({ _id: gone.profile, id: gone.id }, { show: "landed late" });
        const liked = await createSentence(await createUser({ id: "google-writer", email: "w@example.com" }), { show: "liked late", approved: true });
        await Sentence.updateOne({ _id: liked._id }, { $set: { likedBy: [gone.profile] } });
        await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: new Date(0), deletingSince: new Date() } });
        const other = await createUser({ id: "google-parent", email: "p@example.com", role: "grownUp", deleteAt: new Date(0), deletingSince: new Date(0) });

        // Not fresh: refused, and nothing changes
        const refused = await login("parent-delete");
        expect(refused.status).toBe(409);
        expect(refused.get("Set-Cookie")).toBeUndefined();
        expect((await Profile.findById(parent._id))?.deletingSince).toBeDefined();

        const res = await login("parent-delete", true);

        expect(res.status).toBe(200);
        const now = await Profile.findById(parent._id).lean().orFail();
        expect(now.deleteAt).toBeUndefined();
        expect(now.deletingSince).toBeUndefined();
        expect(await Profile.findById(kid._id)).toBeNull();
        expect(await Sentence.find().lean()).toMatchObject([{ show: "liked late", likedBy: [] }]);
        const home = await Class.findById(family._id).lean().orFail();
        expect(home.toFinish ?? []).toEqual([]);
        expect(home.kidCount).toBe(0);
        expect((await request(app).get("/Family").set("Cookie", `session=${tokenFromLogin(res)}`)).status).toBe(200);
        // Never anyone else's
        expect(await Profile.findById(other._id).lean()).toMatchObject({ deleteAt: new Date(0), deletingSince: new Date(0) });
      });

      it("a run of the timed step that had taken the deletion up stops after a fresh login", async () => {
        await login("parent-delete");
        const parent = await Profile.findOne({ id: "test-parent-delete" }).orFail();
        await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: new Date(0) } });
        const { claimDueAccount, carryOutAccount } = await import("../controllers/deleteAccount.js");
        await carryOutAccount((await claimDueAccount()).account!);
        const again = (await claimDueAccount(new Date(Date.now() + 10 * 60 * 1000))).account!;

        await login("parent-delete", true);

        expect(await carryOutAccount(again)).toBe("left");
        expect(await Profile.findById(parent._id)).not.toBeNull();
      });
    });

    it("logs in as the test student and sets the same session cookie a Google login does", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student" });

      expect(res.status).toBe(200);
      expect(res.body.user).toMatchObject({ firstName: "Test", isAdmin: false });
      expect(res.body.token).toBeUndefined(); // never in the body
      expect(res.get("Set-Cookie")?.[0]).toMatch(/^session=.*HttpOnly/);

      // The cookie works on a page that needs a login
      const mypage = await request(app)
        .get("/MyPage")
        .set("Cookie", `session=${tokenFromLogin(res)}`);
      expect(mypage.status).toBe(200);
    });

    it("logs in as the test admin, who can open the admin page", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "admin" });

      expect(res.status).toBe(200);
      expect(res.body.user.isAdmin).toBe(true);
      const adminPage = await request(app)
        .get("/Admin")
        .set("Cookie", `session=${tokenFromLogin(res)}`);
      expect(adminPage.status).toBe(200);
    });

    it("logs in as the account-menu test admin, a teacher of its own", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "admin-menu" });

      expect(res.status).toBe(200);
      expect(res.body.user.isAdmin).toBe(true);
      expect(await Profile.countDocuments({ id: "test-admin-menu" })).toBe(1);
      const adminPage = await request(app)
        .get("/Admin")
        .set("Cookie", `session=${tokenFromLogin(res)}`);
      expect(adminPage.status).toBe(200);
    });

    it("keeps the test admins apart: logging out as admin-menu leaves admin signed in", async () => {
      const admin = await request(app).post("/auth/test").send({ secret: pass(), role: "admin" });
      const menu = await request(app).post("/auth/test").send({ secret: pass(), role: "admin-menu" });

      await request(app).post("/Logout").set("Cookie", `session=${tokenFromLogin(menu)}`);

      const adminPage = await request(app)
        .get("/Admin")
        .set("Cookie", `session=${tokenFromLogin(admin)}`);
      expect(adminPage.status).toBe(200);
    });

    it("reuses the same test account on every login instead of creating new ones", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });

      expect(await Profile.countDocuments({ id: "test-student" })).toBe(1);
    });

    // Two first logins at once: the database refuses the second account
    // (its id or email is taken), and that login must still get in
    it("signs in a first login that another first login beat to making the account", async () => {
      await Profile.init();
      const real = Profile.findOneAndUpdate.bind(Profile);
      const upsert = vi.spyOn(Profile, "findOneAndUpdate").mockImplementationOnce(((...args: Parameters<typeof real>) => {
        // The other login's account lands first; this one then meets it
        const made = real(...args).then(() => Promise.reject(Object.assign(new Error("E11000 duplicate key"), { code: 11000 })));
        return made;
      }) as never);

      const res = await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      upsert.mockRestore();

      expect(res.status).toBe(200);
      expect(await Profile.countDocuments({ id: "test-student" })).toBe(1);
    });

    it("still fails a login on any other database fault", async () => {
      const upsert = vi.spyOn(Profile, "findOneAndUpdate").mockImplementationOnce((() => Promise.reject(new Error("down"))) as never);

      const res = await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      upsert.mockRestore();

      expect(res.status).toBe(500);
    });

    it("with fresh: true, deletes the test account's sentences so it starts over at Day 1", async () => {
      const first = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student" });
      const student = await Profile.findOne({ id: "test-student" }).orFail();
      const sentence = await createSentence(student);
      student.ownSentences.push(sentence._id);
      await student.save();

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student", fresh: true });

      expect(first.status).toBe(200);
      expect(res.status).toBe(200);
      expect(await Sentence.countDocuments({ GID: "test-student" })).toBe(0);
      // The profile's list of them is emptied too (it isn't in the answer)
      const fresh = await Profile.findOne({ id: "test-student" }).orFail();
      expect(fresh.ownSentences).toEqual([]);
      // MyPage (which counts the sentences to pick the day) now sees none
      const mypage = await request(app)
        .get("/MyPage")
        .set("Cookie", `session=${tokenFromLogin(res)}`);
      expect(mypage.body).toEqual([]);
    });

    it("with fresh: true, never touches anyone else's sentences", async () => {
      const ada = await createUser();
      await createSentence(ada);

      await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student", fresh: true });

      expect(await Sentence.countDocuments({ GID: ada.id })).toBe(1);
    });

    it("without fresh, keeps the test account's sentences", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      const student = await Profile.findOne({ id: "test-student" }).orFail();
      await createSentence(student);

      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });

      expect(await Sentence.countDocuments({ GID: "test-student" })).toBe(1);
    });

    it("refuses fresh: true with a wrong pass, deleting nothing", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      const student = await Profile.findOne({ id: "test-student" }).orFail();
      await createSentence(student);

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: "wrong", role: "student", fresh: true });

      expect(res.status).toBe(401);
      expect(await Sentence.countDocuments({ GID: "test-student" })).toBe(1);
    });

    it("refuses a wrong pass", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: "wrong", role: "student" });

      expect(res.status).toBe(401);
      expect(res.headers["set-cookie"]).toBeUndefined();
    });

    it("refuses a well-formed pass signed with another key", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass("o".repeat(64)), role: "student" });

      expect(res.status).toBe(401);
      expect(res.headers["set-cookie"]).toBeUndefined();
    });

    it("refuses a missing pass or body", async () => {
      const res = await request(app).post("/auth/test");
      expect(res.status).toBe(401);
    });

    // A pass that isn't text is just a wrong one, checked before the role
    it("refuses a pass that isn't text with 401, even with a bad role", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: 12345, role: "superuser" });
      expect(res.status).toBe(401);
    });

    it("refuses a valid pass without a role", async () => {
      const res = await request(app).post("/auth/test").send({ secret: pass() });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/^role must be one of: student, /);
    });

    // Only fresh: true starts over; anything else (like the text "true")
    // keeps the sentences, as it always has
    it("treats fresh other than true as keeping the sentences", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      const student = await Profile.findOne({ id: "test-student" }).orFail();
      await createSentence(student);

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student", fresh: "true" });

      expect(res.status).toBe(200);
      expect(await Sentence.countDocuments({ GID: "test-student" })).toBe(1);
    });

    it("refuses an unknown role", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "superuser" });
      expect(res.status).toBe(400);
    });

    it("refuses built-in object names as roles", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "toString" });
      expect(res.status).toBe(400);
    });

    it("gives each student role its own account, shown as Test Student", async () => {
      for (const [role, id] of [
        ["student", "test-student"],
        ["student-approve", "test-student-approve"],
        ["student-redo", "test-student-redo"],
        ["student-withdraw", "test-student-withdraw"],
        ["student-pagination", "test-student-pagination"],
        ["student-sort", "test-student-sort"],
        ["student-double-submit", "test-student-double-submit"],
        ["student-mobile", "test-student-mobile"],
        ["student-phone-write", "test-student-phone-write"],
        ["student-likes", "test-student-likes"],
        ["student-likes-own", "test-student-likes-own"],
        ["student-retry", "test-student-retry"],
        ["student-today", "test-student-today"],
        ["student-tablet-a", "test-student-tablet-a"],
        ["student-tablet-b", "test-student-tablet-b"],
        ["student-delete", "test-student-delete"],
        ["student-senses", "test-student-senses"],
        ["student-stale-approval", "test-student-stale-approval"],
        ["student-refresher-new", "test-student-refresher-new"],
        ["student-refresher-again", "test-student-refresher-again"],
      ]) {
        const res = await request(app).post("/auth/test").send({ secret: pass(), role });

        expect(res.status).toBe(200);
        // Exactly these fields, as for a Google login (see the contract)
        expect(res.body.user).toStrictEqual({
          id,
          email: `${id}@showme.test`,
          firstName: "Test",
          lastName: "Student",
          isAdmin: false,
          role: "googleStudent",
          seenRefreshers: [...TECHNIQUES],
          startSet: "beginner",
          canDelete: true,
        });
      }
    });

    it("has seen every refresher, so none opens by itself over a test's page", async () => {
      const res = await request(app).post("/auth/test").send({ secret: pass(), role: "student" });

      expect(res.body.user.seenRefreshers).toEqual([...TECHNIQUES]);
    });

    it("with refreshers: \"new\", has seen none, and the next login without it has seen them all again", async () => {
      const fresh = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student", refreshers: "new" });
      expect(fresh.body.user.seenRefreshers).toEqual([]);

      const next = await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      expect(next.body.user.seenRefreshers).toEqual([...TECHNIQUES]);
    });

    it("with set: \"new\", has no set chosen, and the next login without it starts at the beginning", async () => {
      const fresh = await request(app).post("/auth/test").send({ secret: pass(), role: "student", set: "new" });
      expect(fresh.body.user.startSet).toBeNull();

      const next = await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      expect(next.body.user.startSet).toBe("beginner");
    });

    it("with fresh: true, takes back the account's likes, and only its likes", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student-likes" });
      const tester = await Profile.findOne({ id: "test-student-likes" }).orFail();
      const ada = await createUser();
      const alan = await createUser({ id: "google-user-2", email: "alan@example.com" });
      const sentence = await createSentence(ada, {
        approved: true,
        likedBy: [tester._id, alan._id],
      });

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student-likes", fresh: true });

      expect(res.status).toBe(200);
      const after = await Sentence.findById(sentence._id).orFail();
      expect(after.likedBy.map(String)).toEqual([String(alan._id)]);
    });

    it("with fresh: true on a first login, starts the account with nothing", async () => {
      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student-likes", fresh: true });

      expect(res.status).toBe(200);
      expect(await Profile.countDocuments({ id: "test-student-likes" })).toBe(1);
    });

    it("keeps the two likes accounts apart: a fresh student-likes login leaves student-likes-own's sentence", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student-likes-own" });
      const owner = await Profile.findOne({ id: "test-student-likes-own" }).orFail();
      await createSentence(owner, { approved: true });

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student-likes", fresh: true });

      expect(res.status).toBe(200);
      expect(await Sentence.countDocuments({ GID: "test-student-likes-own" })).toBe(1);
    });

    it("with fresh: true, only wipes the sentences of the student role that asked", async () => {
      await request(app).post("/auth/test").send({ secret: pass(), role: "student" });
      const student = await Profile.findOne({ id: "test-student" }).orFail();
      await createSentence(student);

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student-approve", fresh: true });

      expect(res.status).toBe(200);
      expect(await Sentence.countDocuments({ GID: "test-student" })).toBe(1);
    });

    // A pull request's preview and staging share one database, and their QA
    // Wolf runs can overlap: each has test accounts of its own
    describe("a preview's test accounts", () => {
      const login = (role: string, set: "main" | "preview", fresh?: boolean) =>
        request(app)
          .post("/auth/test")
          .send({ secret: mintTestPass(KEY, Math.floor(Date.now() / 1000) + 60 * 60, set), role, fresh });
      const allRoles = async () => {
        const res = await login("nobody", "main");
        return (res.body.message as string).replace("role must be one of: ", "").split(", ");
      };

      it("are a second set of every role: test accounts, alike but for the id and email", async () => {
        const roles = await allRoles();
        expect(roles.length).toBeGreaterThan(20);
        for (const role of roles) {
          for (const set of ["main", "preview"] as const) expect((await login(role, set)).status).toBe(200);
          const [main, preview] = await Promise.all(
            [`test-${role}`, `test-pr-${role}`].map((id) => Profile.findOne({ id }).lean().orFail())
          );
          expect(isTestAccount(preview.id)).toBe(true);
          expect(main.email).toBe(`test-${role}@showme.test`);
          expect(preview.email).toBe(`test-pr-${role}@showme.test`);
          for (const field of ["role", "isAdmin", "firstName", "lastName"] as const) expect(preview[field]).toBe(main[field]);
        }
        const everyone = await Profile.find().lean();
        expect(new Set(everyone.map((one) => one.id)).size).toBe(roles.length * 2);
        expect(new Set(everyone.map((one) => one.email)).size).toBe(roles.length * 2);
      });

      it.each([
        ["preview", "main"],
        ["main", "preview"],
      ] as const)("a fresh %s login never touches the %s set's sentences, likes, kids or family", async (asks, other) => {
        vi.stubEnv("FEATURES", "classCodes");
        const idOf = (set: string, role: string) => (set === "main" ? `test-${role}` : `test-pr-${role}`);
        const classmate = await createUser({ id: "google-writer", email: "w@example.com" });
        for (const set of [asks, other]) {
          await login("student", set);
          const student = await Profile.findOne({ id: idOf(set, "student") }).orFail();
          await createSentence(student, { show: `by ${set}` });
          const liked = await createSentence(classmate, { show: `liked by ${set}`, approved: true });
          await Sentence.updateOne({ _id: liked._id }, { $set: { likedBy: [student._id] } });
          const parent = await login("parent", set);
          const cookie = `session=${tokenFromLogin(parent)}`;
          await request(app).get("/Family").set("Cookie", cookie);
          const owner = await Profile.findOne({ id: idOf(set, "parent") }).orFail();
          const family = await Class.findOne({ owner: owner._id }).orFail();
          await Profile.create({ id: `test-kid-of-${set}`, firstName: "Brave Otter", role: "kid", classId: family._id });
          await Class.updateOne({ _id: family._id }, { $set: { kidCount: 1, paused: true } });
        }

        await login("student", asks, true);
        await login("parent", asks, true);

        expect(await Sentence.countDocuments({ show: `by ${asks}` })).toBe(0);
        expect(await Sentence.countDocuments({ show: `by ${other}` })).toBe(1);
        expect((await Sentence.findOne({ show: `liked by ${asks}` }).orFail()).likedBy).toHaveLength(0);
        expect((await Sentence.findOne({ show: `liked by ${other}` }).orFail()).likedBy).toHaveLength(1);
        expect(await Profile.exists({ id: `test-kid-of-${asks}` })).toBeNull();
        expect(await Profile.exists({ id: `test-kid-of-${other}` })).not.toBeNull();
        const otherParent = await Profile.findOne({ id: idOf(other, "parent") }).orFail();
        expect(await Class.findOne({ owner: otherParent._id }).lean()).toMatchObject({ kidCount: 1, paused: true });
      });
    });

    // People testing by hand (the /tester page on staging and previews):
    // accounts of their own, which no QA Wolf flow uses or wipes
    describe("the testers", () => {
      const login = (role: string, fresh?: boolean) => request(app).post("/auth/test").send({ secret: pass(), role, fresh });
      const cookie = (res: request.Response) => `session=${tokenFromLogin(res)}`;
      const addKid = async (res: request.Response) => {
        const family = await request(app).get("/Family").set("Cookie", cookie(res));
        return request(app).post(`/Family/${family.body[0]._id}/kids`).set("Cookie", cookie(res));
      };

      it("are a tester parent and a tester student, test accounts named Tester, never teachers", async () => {
        const parent = await login("tester-parent");
        const student = await login("tester-student");
        expect(parent.status).toBe(200);
        expect(student.status).toBe(200);
        expect(await Profile.findOne({ id: "test-tester-parent" }).lean()).toMatchObject({ firstName: "Tester", lastName: "Parent", role: "grownUp", isAdmin: false });
        expect(await Profile.findOne({ id: "test-tester-student" }).lean()).toMatchObject({ firstName: "Tester", lastName: "Student", role: "googleStudent", isAdmin: false });
        expect(await Profile.countDocuments({ id: /^test-tester-/, isAdmin: true })).toBe(0);
        expect(isTestAccount("test-tester-parent") && isTestAccount("test-tester-student")).toBe(true);
      });

      it("the tester parent's kids are test kids, and a fresh QA Wolf parent never touches them (or the other way round)", async () => {
        vi.stubEnv("FEATURES", "classCodes");
        const tester = await login("tester-parent");
        const qaWolf = await login("parent");
        const testerKid = await addKid(tester);
        const qaWolfKid = await addKid(qaWolf);
        expect(testerKid.status).toBe(201);
        expect(qaWolfKid.status).toBe(201);
        const testerKids = await Profile.find({ role: "kid", id: /^test-kid-/ }).lean();
        expect(testerKids).toHaveLength(2);

        expect((await login("parent", true)).status).toBe(200);
        const testerFamily = await Class.findOne({ owner: (await Profile.findOne({ id: "test-tester-parent" }).orFail())._id }).orFail();
        expect(await Profile.countDocuments({ role: "kid", classId: testerFamily._id })).toBe(1);

        await addKid(await login("parent"));
        expect((await login("tester-parent", true)).status).toBe(200);
        expect(await Profile.countDocuments({ role: "kid", classId: testerFamily._id })).toBe(0);
        const qaWolfFamily = await Class.findOne({ owner: (await Profile.findOne({ id: "test-parent" }).orFail())._id }).orFail();
        expect(await Profile.countDocuments({ role: "kid", classId: qaWolfFamily._id })).toBe(1);
      });

      it("a wrong pass says the same for a tester as for anyone", async () => {
        const res = await request(app).post("/auth/test").send({ secret: pass("w".repeat(64)), role: "tester-parent" });
        expect(res.status).toBe(401);
        expect(res.body).toEqual({ message: "Invalid test login secret" });
      });
    });
  });

  describe("when the door must stay shut", () => {
    it("doesn't exist when no key is configured (production never gets one)", async () => {
      vi.stubEnv("TEST_LOGIN_KEY", "");
      vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: "", role: "student" });
      expect(res.status).toBe(404);
    });

    it("stays shut on the production project even if a key is set by mistake", async () => {
      vi.stubEnv("TEST_LOGIN_KEY", KEY);
      vi.stubEnv("GCLOUD_PROJECT", "showme-backend-789");

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "admin" });
      expect(res.status).toBe(404);
    });

    it("stays shut when the key is too short to be safe", async () => {
      vi.stubEnv("TEST_LOGIN_KEY", "short");
      vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass("short"), role: "admin" });
      expect(res.status).toBe(404);
    });

    it("stays shut when the code can't tell which project it's in", async () => {
      vi.stubEnv("TEST_LOGIN_KEY", KEY);
      vi.stubEnv("GCLOUD_PROJECT", "");
      vi.stubEnv("FIREBASE_CONFIG", "");

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "admin" });
      expect(res.status).toBe(404);
    });

    it("stays shut on any project but staging", async () => {
      vi.stubEnv("TEST_LOGIN_KEY", KEY);
      vi.stubEnv("GCLOUD_PROJECT", "showme-someone-else");

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "admin" });
      expect(res.status).toBe(404);
    });
  });

  describe("how the door knows it's on staging", () => {
    // If staging moves to a new project and only .firebaserc changes, the
    // door would shut and every browser test would fail at sign-in
    it("names the same staging project as the deploy does", () => {
      const firebaserc = JSON.parse(readFileSync(new URL("../.firebaserc", import.meta.url), "utf8"));
      expect(firebaserc.projects.staging).toBe(STAGING_PROJECT);
    });

    it("opens when Firebase names the project only in FIREBASE_CONFIG", async () => {
      vi.stubEnv("TEST_LOGIN_KEY", KEY);
      vi.stubEnv("GCLOUD_PROJECT", "");
      vi.stubEnv("FIREBASE_CONFIG", JSON.stringify({ projectId: "showme-staging" }));

      const res = await request(app)
        .post("/auth/test")
        .send({ secret: pass(), role: "student" });
      expect(res.status).toBe(200);
    });
  });
});
