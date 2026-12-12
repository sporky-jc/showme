import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Types } from "mongoose";
import * as deleteAccount from "../controllers/deleteAccount.js";
import * as removeKid from "../controllers/removeKid.js";
import { LATE_AFTER_MS, MOST_ACCOUNTS, MOST_KIDS, removalsLogLine, runRemovals } from "../controllers/timedRemovals.js";
import Class from "../models/class.js";
import DeletedAccount from "../models/deletedAccount.js";
import Profile from "../models/profile.js";
import { REMOVED_KID_ID, removedKid } from "../models/removedKid.js";
import { Sentence } from "../models/sentences.js";
import { createSentence, createUser } from "./helpers.js";

// Task 18d: the timed step (controllers/timedRemovals.ts) carries out what
// is due, a few items a run, each on its own

const NOW = new Date("2026-12-20T12:00:00Z");
const DUE = new Date("2026-12-20T11:55:00Z");
const at = (minutes: number) => () => new Date(NOW.getTime() + minutes * 60 * 1000);
const NOTHING = { kids: 0, finished: 0, accounts: 0, waiting: 0, refused: 0, swept: 0, faults: 0, late: 0 };

const family = async (n: number, kids: number) => {
  const parent = await createUser({ id: `google-parent-${n}`, email: `parent${n}@example.com`, role: "grownUp" });
  const home = await Class.create({ code: `BCDF${2000 + n}`, owner: parent._id, main: true, kidCount: kids });
  const made = [];
  for (let k = 0; k < kids; k++) {
    made.push(await Profile.create({ id: `kid-${String(n).padStart(4, "0")}${String(k).padStart(4, "0")}-1111-1111-1111-111111111111`, firstName: `Kid ${k}`, role: "kid", classId: home._id, secret: "a b c" }));
  }
  return { parent, home, kids: made };
};

beforeEach(() => vi.stubEnv("OWNER_EMAIL", "owner@example.com"));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("the timed step", () => {
  it("does nothing, and logs nothing, when nothing is due", async () => {
    const { parent, kids } = await family(1, 2);
    const later = new Date(NOW.getTime() + 60_000);
    await Profile.updateOne({ _id: kids[0]._id }, { $set: { removeAt: later } });
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: later } });

    const counts = await runRemovals(30_000, at(0));

    expect(counts).toEqual(NOTHING);
    expect(removalsLogLine(counts)).toBeUndefined();
    expect(await Profile.countDocuments()).toBe(3);
  });

  it("removes a due kid, and finishes their last sweep on a later run", async () => {
    const { home, kids } = await family(1, 2);
    await Profile.updateOne({ _id: kids[0]._id }, { $set: { removeAt: DUE } });
    await createSentence(kids[0], { show: "the kid's words", approved: true });

    expect(await runRemovals(30_000, at(0))).toEqual({ ...NOTHING, kids: 1 });
    expect(await Profile.findById(kids[0]._id)).toBeNull();
    expect(await Sentence.countDocuments()).toBe(0);
    expect((await Class.findById(home._id))?.kidCount).toBe(1);

    expect(await runRemovals(30_000, at(5))).toEqual({ ...NOTHING, finished: 1 });
    expect((await Class.findById(home._id))?.toFinish ?? []).toEqual([]);
    expect(await runRemovals(30_000, at(10))).toEqual(NOTHING);
    expect(await Profile.findById(kids[1]._id)).not.toBeNull();
  });

  it("deletes a due account over a few runs, 5 minutes apart", async () => {
    const { parent } = await family(1, 2);
    await family(2, 1);
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: DUE } });

    expect(await runRemovals(30_000, at(0))).toEqual({ ...NOTHING, waiting: 1 });
    // The kids' last sweeps come before the account, so the next run finishes
    expect(await runRemovals(30_000, at(5))).toEqual({ ...NOTHING, finished: 2, accounts: 1 });
    expect(await runRemovals(30_000, at(10))).toEqual(NOTHING);

    expect(await Profile.countDocuments()).toBe(2);
    expect(await Class.countDocuments()).toBe(1);
    expect(await DeletedAccount.countDocuments()).toBe(1);
  });

  it("clears the date of an account that can't be deleted, and counts it", async () => {
    const { parent } = await family(1, 1);
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: DUE, isAdmin: true } });

    expect(await runRemovals(30_000, at(0))).toEqual({ ...NOTHING, refused: 1 });
    expect(await Profile.countDocuments()).toBe(2);
  });

  it("finishes the delete of a decided stand-in sentence", async () => {
    const standIn = await removedKid();
    await createSentence({ _id: standIn._id, id: REMOVED_KID_ID }, { show: "kept, then decided", toRedo: true });

    expect(await runRemovals(30_000, at(0))).toEqual({ ...NOTHING, swept: 1 });
    expect(await Sentence.countDocuments()).toBe(0);
  });

  it("starts only so many in one run, and the next run goes on", async () => {
    const { kids } = await family(1, MOST_KIDS + 2);
    await Profile.updateMany({ _id: { $in: kids.map((kid) => kid._id) } }, { $set: { removeAt: DUE } });
    for (let n = 2; n < MOST_ACCOUNTS + 4; n++) {
      const { parent } = await family(n, 0);
      await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: DUE } });
    }

    expect(await runRemovals(30_000, at(0))).toMatchObject({ kids: MOST_KIDS, waiting: MOST_ACCOUNTS });
    expect(await runRemovals(30_000, at(5))).toMatchObject({ kids: 2, finished: MOST_KIDS });
  });

  it("starts nothing new once its time is up, and says so", async () => {
    const { kids } = await family(1, 3);
    await Profile.updateMany({ _id: { $in: kids.map((kid) => kid._id) } }, { $set: { removeAt: DUE } });

    const lone = await createUser({ id: "google-lone", email: "lone@example.com", role: "grownUp", deleteAt: DUE });
    const standIn = await removedKid();
    await createSentence({ _id: standIn._id, id: REMOVED_KID_ID }, { show: "kept, then decided", toRedo: true });
    const gone = { profile: new Types.ObjectId(), id: "kid-99999999-1111-1111-1111-111111111111", at: new Date(0), sentences: [] };
    await Class.updateOne({}, { $set: { toFinish: [gone] } });

    const none = await runRemovals(0, at(0));
    expect(none).toEqual({ ...NOTHING, stopped: "time" });
    expect((await Profile.findById(lone._id))?.deletingSince).toBeUndefined();
    expect(await Sentence.countDocuments()).toBe(1);
    expect((await Class.findOne())?.toFinish).toHaveLength(1);
    await Profile.updateOne({ _id: lone._id }, { $unset: { deleteAt: 1 } });
    expect(removalsLogLine(none)?.message).toMatch(/stopped: time$/);
    expect(await Profile.countDocuments({ role: "kid", classId: { $exists: true } })).toBe(3);

    // Time runs out during the first kid: the others wait for the next run
    let clock = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    const carryOutKid = removeKid.carryOutKid;
    vi.spyOn(removeKid, "carryOutKid").mockImplementation(async (...args) => {
      clock += 40_000;
      return carryOutKid(...args);
    });
    expect(await runRemovals(30_000, at(0))).toMatchObject({ kids: 1, stopped: "time" });
    expect(await Profile.countDocuments({ role: "kid", classId: { $exists: true } })).toBe(2);
  });

  it("a fault in one item or one part is counted, and the rest go on", async () => {
    const { kids } = await family(1, 3);
    await Profile.updateMany({ _id: { $in: kids.map((kid) => kid._id) } }, { $set: { removeAt: DUE } });
    const lone = await createUser({ id: "google-lone", email: "lone@example.com", role: "grownUp", deleteAt: DUE });
    const standIn = await removedKid();
    await createSentence({ _id: standIn._id, id: REMOVED_KID_ID }, { show: "kept, then decided", toRedo: true });
    const carryOutKid = removeKid.carryOutKid;
    vi.spyOn(removeKid, "carryOutKid").mockImplementationOnce(async () => {
      throw new Error("Brave Otter couldn't be removed");
    });
    vi.spyOn(removeKid, "finishRemovals").mockRejectedValueOnce(new Error("down"));

    const counts = await runRemovals(30_000, at(0));

    expect(counts).toEqual({ ...NOTHING, kids: 2, waiting: 1, swept: 1, faults: 2 });
    expect(await Profile.countDocuments({ role: "kid", classId: { $exists: true } })).toBe(1);
    expect((await Profile.findById(lone._id))?.deletingSince).toEqual(NOW);
    const line = removalsLogLine(counts);
    expect(line?.level).toBe("warn");
    expect(line?.message).not.toMatch(/Otter|down/);
    void carryOutKid;

    vi.spyOn(deleteAccount, "claimDueAccount").mockRejectedValue(new Error("down"));
    expect(await runRemovals(30_000, at(20))).toMatchObject({ kids: 1, faults: MOST_ACCOUNTS });
  });

  it("a fault in one last sweep or one stand-in sentence is counted, and the others still go", async () => {
    const { home } = await family(1, 0);
    const entry = (n: number) => ({ profile: new Types.ObjectId(), id: `kid-9999999${n}-1111-1111-1111-111111111111`, at: new Date(0), sentences: [] });
    await Class.updateOne({ _id: home._id }, { $set: { toFinish: [entry(1), entry(2), entry(3)] } });
    const standIn = await removedKid();
    for (const show of ["one", "two", "three"]) await createSentence({ _id: standIn._id, id: REMOVED_KID_ID }, { show, toRedo: true });
    const exists = Profile.exists.bind(Profile);
    vi.spyOn(Profile, "exists").mockImplementationOnce((() => {
      throw new Error("down");
    }) as never);
    const deleteOne = Sentence.deleteOne.bind(Sentence);
    vi.spyOn(Sentence, "deleteOne").mockImplementationOnce((() => {
      throw new Error("down");
    }) as never);

    expect(await runRemovals(30_000, at(0))).toEqual({ ...NOTHING, finished: 2, swept: 2, faults: 2 });
    expect((await Class.findById(home._id))?.toFinish).toHaveLength(1);
    expect(await Sentence.countDocuments()).toBe(1);
    void exists;
    void deleteOne;
  });

  it("doesn't count a kid who is still here after their run", async () => {
    const { kids } = await family(1, 1);
    await Profile.updateOne({ _id: kids[0]._id }, { $set: { removeAt: DUE } });
    vi.spyOn(removeKid, "carryOutKid").mockResolvedValueOnce(undefined as never);

    expect(await runRemovals(30_000, at(0))).toEqual(NOTHING);
  });

  it("counts what was due over half an hour ago and is still here, as a warning", async () => {
    const { parent, kids } = await family(1, 2);
    const long = new Date(NOW.getTime() - LATE_AFTER_MS - 1000);
    // (Held by claims that never finish, so this run can't take them up)
    await Profile.updateOne({ _id: kids[0]._id }, { $set: { removeAt: long, removingSince: NOW } });
    await Profile.updateOne({ _id: parent._id }, { $set: { deleteAt: long, deletingSince: NOW } });
    await Profile.updateOne({ _id: kids[1]._id }, { $set: { removeAt: new Date(NOW.getTime() + 1000), removingSince: NOW } });

    const counts = await runRemovals(30_000, at(0));

    expect(counts).toEqual({ ...NOTHING, late: 2 });
    expect(removalsLogLine(counts)).toEqual({
      level: "warn",
      message: "Removals: 0 kid(s) removed, 0 last sweep(s), 0 account(s) deleted, 0 waiting for a later run, 0 refused, 0 stand-in sentence(s) swept, 0 fault(s), 2 late",
    });
  });

  it("logs counts only, as info when all went well", async () => {
    expect(removalsLogLine({ ...NOTHING, kids: 2, finished: 1 })).toEqual({
      level: "info",
      message: "Removals: 2 kid(s) removed, 1 last sweep(s), 0 account(s) deleted, 0 waiting for a later run, 0 refused, 0 stand-in sentence(s) swept, 0 fault(s), 0 late",
    });
  });
});
