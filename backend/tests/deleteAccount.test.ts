import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../app.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { DELETED_NOT_LONG_AGO } from "../controllers/auth.js";
import { carryOutAccount, claimDueAccount, DELETION_CLAIM_MS } from "../controllers/deleteAccount.js";
import { finishRemovals, LAST_SWEEP_AFTER_MS } from "../controllers/removeKid.js";
import { BEING_DELETED } from "../middlewares/grownUp.js";
import Class from "../models/class.js";
import DeletedAccount, { hashOfAccount } from "../models/deletedAccount.js";
import Profile from "../models/profile.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { Sentence } from "../models/sentences.js";
import { createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// Task 18c: carrying out "Delete my account" (controllers/deleteAccount.ts).
// Nothing calls it yet but these tests.

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));
vi.mock("google-auth-library", () => ({
  OAuth2Client: class {
    verifyIdToken(...args: unknown[]) {
      return verifyIdToken(...args);
    }
  },
}));

const OWNER = "owner@example.com";
const NOW = new Date("2026-12-20T12:00:00Z");
const DUE = new Date("2026-12-20T11:00:00Z");
const after = (ms: number, from = NOW) => new Date(from.getTime() + ms);

// A family with two kids. With `prefix`, a test family.
const setUp = async (n = 1, prefix = "") => {
  const parent = await createUser({ id: `${prefix}google-parent-${n}`, email: `parent${n}@example.com`, role: "grownUp" });
  const family = await Class.create({ code: `BCDF234${n + 1}`, owner: parent._id, main: true, kidCount: 2 });
  const kid = (name: string, k: number, secret: string) =>
    Profile.create({ id: `${prefix}kid-${n}${k}111111-1111-1111-1111-111111111111`, firstName: name, role: "kid", classId: family._id, secret });
  const otter = await kid("Brave Otter", 1, "frog map tent");
  const fox = await kid("Atlas Fox", 2, "sun jet pond");
  return { parent, family, otter, fox, code: `BCDF234${n + 1}` };
};
const due = (who: { _id: unknown }) => Profile.updateOne({ _id: who._id }, { $set: { deleteAt: DUE } });
const worrying = (sentence: { _id: unknown; show: string }) =>
  ReviewSuggestion.create({ sentence: sentence._id as never, show: sentence.show, verdict: "unsure", reasons: ["worrying"], decidedBy: "rules" });
const everything = async () => {
  const all: Record<string, unknown[]> = {};
  for (const collection of await mongoose.connection.db!.collections()) all[collection.collectionName] = await collection.find().toArray();
  return all;
};
const holding = async (text: string) =>
  Object.entries(await everything())
    .filter(([, docs]) => JSON.stringify(docs).includes(text))
    .map(([name]) => name);

// One run of the timed step's part for accounts, as 18d will do it
const run = async (now: Date) => {
  await finishRemovals(now);
  const { account, refused } = await claimDueAccount(now);
  return { refused, outcome: account ? await carryOutAccount(account, () => now) : null };
};
// Runs 5 minutes apart until the account is gone
const deleteFully = async () => {
  const first = await run(NOW);
  const second = await run(after(5 * 60 * 1000));
  return { first, second };
};

beforeEach(() => {
  vi.stubEnv("FEATURES", "classCodes");
  vi.stubEnv("OWNER_EMAIL", OWNER);
  verifyIdToken.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("taking up a deletion", () => {
  it("takes a grown-up whose date has passed, once, ends their sign-ins, and takes it again only after 4 minutes", async () => {
    const { parent } = await setUp();
    const other = await setUp(2);
    await due(parent);
    await Profile.updateOne({ _id: other.parent._id }, { $set: { deleteAt: after(60000) } });
    const cookie = sessionCookie(parent);
    expect((await request(app).get("/Family").set("Cookie", cookie)).status).toBe(200);

    const [first, second] = await Promise.all([claimDueAccount(NOW), claimDueAccount(NOW)]);

    expect([first.account, second.account].filter(Boolean)).toHaveLength(1);
    expect((first.account ?? second.account)?.id).toBe(parent.id);
    expect((await request(app).get("/Family").set("Cookie", cookie)).status).toBe(401);
    expect((await claimDueAccount(after(DELETION_CLAIM_MS - 1000))).account?.id).toBe(other.parent.id);
    expect((await claimDueAccount(after(DELETION_CLAIM_MS + 1000))).account?.id).toBe(parent.id);
  });

  it("never takes a teacher, the owner, a grown-up with sentences of their own, a kid or a student: their date is cleared and nothing else changes", async () => {
    const { otter } = await setUp();
    const teacher = await createAdmin({ id: "google-teacher", email: "t@example.com", role: "grownUp", deleteAt: DUE });
    const owner = await createUser({ id: "google-owner", email: OWNER, role: "grownUp", deleteAt: DUE });
    const writer = await createUser({ id: "google-writer", email: "w@example.com", role: "grownUp", deleteAt: DUE });
    await createSentence(writer, { show: "a grown-up's own words", approved: true });
    const student = await createUser({ id: "google-student", email: "s@example.com", deleteAt: DUE });
    await Profile.updateOne({ _id: otter._id }, { $set: { deleteAt: DUE } });
    const versions = async () => (await Profile.find().sort({ id: 1 }).lean()).map((p) => `${p.id} ${p.tokenVersion} ${p.role}`);
    const before = await versions();

    const { account, refused } = await claimDueAccount(NOW);

    expect(account).toBeNull();
    expect(refused).toBe(3);
    expect(await versions()).toEqual(before);
    for (const who of [teacher, owner, writer]) {
      const stored = await Profile.findById(who._id).lean();
      expect(stored?.deleteAt).toBeUndefined();
      expect(stored?.deletingSince).toBeUndefined();
    }
    // (A kid's or a student's date means nothing here, and stays)
    expect((await Profile.findById(student._id).lean())?.deleteAt).toEqual(DUE);
    expect(await Profile.countDocuments()).toBe(7);
    expect(await Sentence.countDocuments()).toBe(1);
  });

  it("takes a test grown-up even if it holds the owner's email: a test account is never the owner", async () => {
    // A test account is never the owner, whatever email it holds
    const test = await createUser({ id: `${TEST_ACCOUNT_PREFIX}parent`, email: OWNER, role: "grownUp", deleteAt: DUE });

    expect((await claimDueAccount(NOW)).account?.id).toBe(test.id);
  });
});

describe("carrying out a deletion", () => {
  it("removes every kid, the family and the profile, keeps a worrying sentence for the owner, and leaves only the 30-day record", async () => {
    const { parent, family, otter, fox, code } = await setUp();
    const others = await setUp(2);
    await due(parent);
    const approved = await createSentence(otter, { show: "otter approved words", approved: true });
    const held = await createSentence(fox, { show: "fox worrying words" });
    await worrying(held);
    const liked = await createSentence(others.otter, { show: "another family's words", approved: true, likedBy: [parent._id, otter._id, others.fox._id] });
    const othersBefore = JSON.stringify([
      await Profile.find({ $or: [{ classId: others.family._id }, { _id: others.parent._id }] }).select("+secret").lean(),
      await Class.findById(others.family._id).lean(),
    ]);

    const { first, second } = await deleteFully();

    // The kids go in the first run; the family and the account once the
    // kids' last sweep is done
    expect(first.outcome).toBe("waiting");
    expect(second.outcome).toBe("done");
    expect(await Profile.findById(parent._id)).toBeNull();
    expect(await Profile.countDocuments({ classId: family._id })).toBe(0);
    expect(await Class.findById(family._id)).toBeNull();
    expect(await Sentence.findById(approved._id)).toBeNull();
    expect((await Sentence.findById(held._id))?.GID).toBe(REMOVED_KID_ID);
    expect((await Sentence.findById(liked._id))?.likedBy.map(String)).toEqual([String(others.fox._id)]);

    // Nothing of theirs is left anywhere but the scrambled id
    for (const text of [parent.id, String(parent._id), "parent1@example.com", otter.id, fox.id, String(otter._id), String(fox._id), String(family._id), code, "otter approved words"]) {
      expect(await holding(text)).toEqual([]);
    }
    expect((await DeletedAccount.find().lean()).map((d) => d.idHash)).toEqual([hashOfAccount(parent.id)]);
    expect(Object.keys((await DeletedAccount.collection.findOne({}))!).filter((key) => key !== "__v").sort()).toEqual(["_id", "at", "idHash"]);

    // The other family is as it was
    expect(
      JSON.stringify([
        await Profile.find({ $or: [{ classId: others.family._id }, { _id: others.parent._id }] }).select("+secret").lean(),
        await Class.findById(others.family._id).lean(),
      ])
    ).toBe(othersBefore);

    // Pages still work, and the kept sentence waits for a teacher
    const admin = await createAdmin();
    const queue = await request(app).get("/Admin").set("Cookie", sessionCookie(admin));
    expect(queue.status).toBe(200);
    expect(showsIn(queue)).toEqual(["fox worrying words"]);
    expect((await request(app).get("/Collections")).status).toBe(200);
  });

  it("works for a grown-up with no kids, and one whose family is paused", async () => {
    const lone = await createUser({ id: "google-parent-lone", email: "lone@example.com", role: "grownUp", deleteAt: DUE });
    await Class.create({ code: "BCDF2399", owner: lone._id, main: true, kidCount: 0 });
    const paused = await setUp(3);
    await Class.updateOne({ _id: paused.family._id }, { $set: { paused: true } });
    await due(paused.parent);

    expect((await run(NOW)).outcome).toBe("done");
    expect((await run(NOW)).outcome).toBe("waiting");
    expect((await run(after(5 * 60 * 1000))).outcome).toBe("done");

    expect(await Profile.countDocuments()).toBe(0);
    expect(await Class.countDocuments()).toBe(0);
    expect(await DeletedAccount.countDocuments()).toBe(2);
  });

  it("writes no 30-day record for a test account", async () => {
    const { parent } = await setUp(1, TEST_ACCOUNT_PREFIX);
    await due(parent);

    const { second } = await deleteFully();

    expect(second.outcome).toBe("done");
    expect(await Profile.countDocuments()).toBe(0);
    expect(await DeletedAccount.countDocuments()).toBe(0);
  });

  it("ends the same when it runs twice, or stops and is taken up again", async () => {
    const { parent, otter } = await setUp();
    await due(parent);
    await createSentence(otter, { show: "otter approved words", approved: true });
    vi.spyOn(DeletedAccount, "updateOne").mockImplementationOnce(() => {
      throw new Error("stop");
    });

    expect((await run(NOW)).outcome).toBe("waiting");
    // Stops just before the record is written
    await expect(run(after(5 * 60 * 1000))).rejects.toThrow("stop");
    expect(await Profile.findById(parent._id)).not.toBeNull();
    // Not at once; then taken up again and finished
    expect((await run(after(6 * 60 * 1000))).outcome).toBeNull();
    expect((await run(after(10 * 60 * 1000))).outcome).toBe("done");
    expect((await run(after(15 * 60 * 1000))).outcome).toBeNull();

    expect(await Profile.countDocuments()).toBe(0);
    expect(await Class.countDocuments()).toBe(0);
    expect(await Sentence.countDocuments()).toBe(0);
    expect(await DeletedAccount.countDocuments()).toBe(1);
  });

  it("touches nobody it wasn't given under its own claim", async () => {
    const { parent, family } = await setUp();
    const teacher = await createAdmin({ id: "google-teacher", email: "t@example.com", role: "grownUp", deleteAt: DUE, deletingSince: NOW });
    const student = await createUser({ id: "google-student", email: "s@example.com", deleteAt: DUE, deletingSince: NOW });
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: DUE, deletingSince: after(5000) } });
    const before = JSON.stringify(await everything());

    for (const who of [teacher, student, parent]) {
      expect(await carryOutAccount({ _id: who._id, id: who.id, claimedAt: NOW }, () => NOW)).toBe("left");
    }

    expect(JSON.stringify(await everything())).toBe(before);
    expect(await Profile.countDocuments({ classId: family._id })).toBe(2);
  });

  it("leaves a grown-up who became a teacher, or got a sentence, after the claim: the date is cleared", async () => {
    const { parent, family } = await setUp();
    await due(parent);
    const { account } = await claimDueAccount(NOW);
    await createSentence(parent, { show: "a grown-up's own words", approved: true });

    expect(await carryOutAccount(account!, () => NOW)).toBe("left");

    const stored = await Profile.findById(parent._id).lean();
    expect(stored?.deleteAt).toBeUndefined();
    expect(stored?.deletingSince).toBeUndefined();
    expect(await Profile.countDocuments({ classId: family._id })).toBe(2);
    expect(await Class.countDocuments()).toBe(1);
  });

  it("doesn't delete a family that still has someone in it: a kid added in the middle is removed by the next run", async () => {
    const { parent, family } = await setUp();
    await due(parent);
    expect((await run(NOW)).outcome).toBe("waiting");
    // A request that was already past the door adds a kid now
    const late = await Profile.create({ id: "kid-late-1111-1111-1111-111111111111", firstName: "Late Kid", role: "kid", classId: family._id, secret: "a b c" });

    expect((await run(after(5 * 60 * 1000))).outcome).toBe("waiting");
    expect(await Class.findById(family._id)).not.toBeNull();
    expect(await Profile.findById(late._id)).toBeNull();
    expect((await run(after(10 * 60 * 1000))).outcome).toBe("done");

    expect(await Profile.countDocuments()).toBe(0);
    expect(await Class.countDocuments()).toBe(0);
  });
});

describe("an account whose deletion is under way", () => {
  it("can't use My kids or sign in again with Google", async () => {
    const parent = await createUser({ id: "google-parent-new", email: "grace.hopper@example.com", role: "grownUp" });
    const family = await Class.create({ code: "BCDF2342", owner: parent._id, main: true, kidCount: 0 });
    await due(parent);
    await claimDueAccount(NOW);
    // A session made after the claim (none can be, but if one were)
    const stored = await Profile.findById(parent._id);
    const cookie = sessionCookie({ id: parent.id, tokenVersion: stored!.tokenVersion });

    for (const res of [
      await request(app).get("/Family").set("Cookie", cookie),
      await request(app).post(`/Family/${family._id}/kids`).set("Cookie", cookie).send({}),
    ]) {
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: BEING_DELETED });
    }
    expect(await Profile.countDocuments({ classId: family._id })).toBe(0);

    verifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: "google-parent-new", email: "grace.hopper@example.com" }) });
    const signIn = await request(app).post("/auth").send({ token: "t" });
    expect(signIn.status).toBe(403);
    expect(signIn.body).toEqual({ message: BEING_DELETED });
    expect(signIn.headers["set-cookie"]).toBeUndefined();
  });
});

describe("signing up again", () => {
  it("is refused after the account is deleted, and works once the 30-day record is gone", async () => {
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: "google-parent-new", email: "grace.hopper@example.com" }) });
    const signUp = () => request(app).post("/auth").send({ token: "t", signUp: true, guardian: true });
    expect((await signUp()).status).toBe(200);
    const parent = await Profile.findOne({ id: "google-parent-new" });
    await due(parent!);

    expect((await run(NOW)).outcome).toBe("done");

    expect(await Profile.countDocuments()).toBe(0);
    expect(await Class.countDocuments()).toBe(0);
    const again = await signUp();
    expect(again.status).toBe(403);
    expect(again.body).toEqual({ message: DELETED_NOT_LONG_AGO });
    expect(await Profile.countDocuments()).toBe(0);
    // (The database drops the record after 30 days: models/deletedAccount.ts)
    await DeletedAccount.deleteMany({});
    expect((await signUp()).status).toBe(200);
  });
});
