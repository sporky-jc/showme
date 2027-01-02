import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose, { Types } from "mongoose";
import request from "supertest";
import app from "../app.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { CANT_BE_DELETED, REMOVAL_WAIT_MS, TEST_WAIT_MS } from "../controllers/classes.js";
import { carryOutStudent, claimDueStudent } from "../controllers/deleteStudent.js";
import { WRONG_WRITER } from "../controllers/routes.js";
import { STAGING_PROJECT } from "../controllers/testLogin.js";
import { runRemovals } from "../controllers/timedRemovals.js";
import { BEING_DELETED } from "../middlewares/grownUp.js";
import Class from "../models/class.js";
import DeletedAccount from "../models/deletedAccount.js";
import { HostedUsage, kidHash } from "../models/hostedUsage.js";
import Profile from "../models/profile.js";
import { REMOVED_KID_ID, removedKid } from "../models/removedKid.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { hashShow, ReviewLine } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { Sentence } from "../models/sentences.js";
import { mintTestPass } from "../utils/testPass.js";
import { createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// A student who signs in with Google deletes their account
// (controllers/deleteStudent.ts, tasks/claude-delete-account-plan.md)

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
const DUE = new Date("2026-12-20T11:55:00Z");
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const at = (minutes: number) => () => new Date(NOW.getTime() + minutes * MINUTE);
const daysOn = (days: number) => () => new Date(NOW.getTime() + days * DAY);
const NOTHING = { kids: 0, finished: 0, accounts: 0, waiting: 0, refused: 0, swept: 0, faults: 0, late: 0 };

const mia = (more: object = {}) => createUser({ id: "google-mia", firstName: "Mia", lastName: "Quillfeather", email: "mia@example.com", ...more });
const leo = () => createUser({ id: "google-leo", firstName: "Leo", lastName: "Other", email: "leo@example.com" });
const run = (clock: () => Date) => runRemovals(30_000, clock);
const stored = (who: { _id: unknown }) => Profile.findById(who._id).lean().orFail();
const as = (user: { id: string; tokenVersion?: number }) => ({
  get: (path: string) => request(app).get(path).set("Cookie", sessionCookie(user)),
  put: (path: string) => request(app).put(path).set("Cookie", sessionCookie(user)).send({}),
  post: (path: string, body: object = {}) => request(app).post(path).set("Cookie", sessionCookie(user)).send(body),
});
const recordsOf = async (sentence: { _id: Types.ObjectId; show: string }, reasons: string[] = []) => {
  await ReviewSuggestion.create({ sentence: sentence._id, show: sentence.show, verdict: "unsure", reasons: reasons as never, decidedBy: "rules" });
  await ReviewDecision.create({ sentence: sentence._id, show: sentence.show, status: "approve" });
  await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(sentence.show) });
};
// The names of the collections holding this text anywhere
const holding = async (text: string) => {
  const found: string[] = [];
  for (const collection of await mongoose.connection.db!.collections()) {
    if (JSON.stringify(await collection.find().toArray()).includes(text)) found.push(collection.collectionName);
  }
  return found;
};

beforeEach(() => {
  vi.stubEnv("OWNER_EMAIL", OWNER);
  // As on production: family sign-up is off
  vi.stubEnv("FEATURES", "");
  verifyIdToken.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("who can press Delete my account and Keep", () => {
  const ROUTES = ["/MyAccount/delete", "/MyAccount/keep"];

  it("only a student who signs in with Google, from the site's own pages, whatever features are on", async () => {
    const student = await mia();
    const family = await Class.create({ code: "BCDF2342", owner: new Types.ObjectId(), main: true, kidCount: 1 });
    const refused = [
      await Profile.create({ id: "kid-11111111-1111-1111-1111-111111111111", firstName: "Brave Otter", role: "kid", classId: family._id }),
      await createUser({ id: "google-parent", email: "p@example.com", role: "grownUp" }),
      await createAdmin({ id: "google-teacher", email: "t@example.com" }),
      await removedKid(),
      await createUser({ id: "google-owner", email: OWNER }),
    ];
    const homes = await createUser({ id: "google-homes", email: "h@example.com" });
    await Class.create({ code: "BCDF2343", owner: homes._id, main: true, kidCount: 0 });
    for (const features of ["", "classCodes"]) {
      vi.stubEnv("FEATURES", features);
      for (const path of ROUTES) {
        expect((await request(app).post(path).send({})).status).toBe(401);
        expect((await as(student).post(path).set("Sec-Fetch-Site", "cross-site")).status).toBe(403);
        expect((await request(app).post(path).set("Cookie", sessionCookie(student)).type("form").send("a=1")).status).toBe(403);
      }
      for (const who of [...refused, homes]) {
        const res = await as(who).post("/MyAccount/delete");
        expect(res.status).toBe(403);
        expect(res.body.message).toBe(CANT_BE_DELETED);
      }
      // (The owner's own Keep would only take off a date they can't have)
      for (const who of refused.slice(0, 4)) expect((await as(who).post("/MyAccount/keep")).status).toBe(403);
    }
    expect(await Profile.countDocuments({ deleteAt: { $exists: true } })).toBe(0);
    expect((await as(student).post("/MyAccount/delete")).status).toBe(200);
  });

  it("sets a date 7 days on for the signed-in student only, whatever they send, and changes nothing else", async () => {
    const student = await mia();
    const other = await leo();
    const before = await stored(student);

    const res = await as(student).post("/MyAccount/delete", { id: other.id, deleteAt: "2026-01-01" });

    const after = await stored(student);
    const off = after.deleteAt!.getTime() - Date.now() - REMOVAL_WAIT_MS;
    expect(off <= 0 && off > -10_000).toBe(true);
    expect({ ...after, deleteAt: undefined }).toEqual({ ...before, deleteAt: undefined });
    expect(res.body).toMatchObject({ id: student.id, canDelete: true, deleteAt: after.deleteAt!.toISOString() });
    expect((await stored(other)).deleteAt).toBeUndefined();
    // A second press never moves the date
    expect((await as(student).post("/MyAccount/delete")).status).toBe(200);
    expect((await stored(student)).deleteAt).toEqual(after.deleteAt);
    // They still read and write
    expect((await as(student).get("/MyPage")).status).toBe(200);
  });

  // Two tabs of one browser share one login: the page says whose it is
  it("a press from one student's page while someone else is signed in is refused, and changes nobody's date", async () => {
    const student = await mia();
    const other = await leo();
    const teacher = await createAdmin({ id: "google-teacher", email: "t@example.com" });
    const press = (login: { id: string }, path: string) => as(login).post(path).set("X-Page-Of", student.id);
    const date = new Date("2030-01-01");

    for (const login of [other, teacher]) {
      const res = await press(login, "/MyAccount/delete");
      expect(res.status).toBe(403);
      expect(res.body).toEqual({ message: WRONG_WRITER, wrongWriter: true });
    }
    expect(await Profile.countDocuments({ deleteAt: { $exists: true } })).toBe(0);

    await Profile.updateMany({ _id: { $in: [student._id, other._id] } }, { $set: { deleteAt: date } });
    const res = await press(other, "/MyAccount/keep");
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: WRONG_WRITER, wrongWriter: true });
    for (const who of [student, other]) expect((await stored(who)).deleteAt).toEqual(date);

    // Their own page's presses work
    expect((await press(student, "/MyAccount/keep")).status).toBe(200);
    expect((await stored(student)).deleteAt).toBeUndefined();
    expect((await press(student, "/MyAccount/delete")).status).toBe(200);
    expect((await stored(student)).deleteAt).toBeDefined();
  });

  it("a test student on the staging server waits a minute", async () => {
    vi.stubEnv("GCLOUD_PROJECT", STAGING_PROJECT);
    const student = await mia({ id: `${TEST_ACCOUNT_PREFIX}student-delete` });
    await as(student).post("/MyAccount/delete");
    const off = (await stored(student)).deleteAt!.getTime() - Date.now() - TEST_WAIT_MS;
    expect(off <= 0 && off > -10_000).toBe(true);
  });

  it("Keep takes the date off, even after it has passed, until the deletion is taken up", async () => {
    const student = await mia({ deleteAt: DUE });

    const res = await as(student).post("/MyAccount/keep");
    expect(res.status).toBe(200);
    expect(res.body.deleteAt).toBeUndefined();
    expect(res.body.canDelete).toBe(true);
    expect((await stored(student)).deleteAt).toBeUndefined();

    await Profile.updateOne({ _id: student._id }, { $set: { deleteAt: DUE, deletingSince: NOW } });
    for (const path of ROUTES) {
      const late = await as(student).post(path);
      expect(late.status).toBe(403);
      expect(late.body.message).toBe(BEING_DELETED);
    }
    expect(await stored(student)).toMatchObject({ deleteAt: DUE, deletingSince: NOW });
  });
});

describe("what the site is told", () => {
  it("a Google student: canDelete, and the date once pressed, in every answer that holds the user", async () => {
    const student = await mia();
    expect((await as(student).get("/Login")).body).toMatchObject({ canDelete: true });
    expect((await as(student).get("/Login")).body.deleteAt).toBeUndefined();
    await Profile.updateOne({ _id: student._id }, { $set: { deleteAt: DUE } });
    expect((await as(student).get("/Login")).body).toMatchObject({ canDelete: true, deleteAt: DUE.toISOString() });
    expect((await as(student).put("/Login/refreshers/senses")).body).toMatchObject({ canDelete: true, deleteAt: DUE.toISOString() });
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: student.id, email: "mia@example.com" }) });
    expect((await request(app).post("/auth").send({ token: "t" })).body.user).toMatchObject({ canDelete: true, deleteAt: DUE.toISOString() });
  });

  it("nobody else: neither field, even with a date of their own", async () => {
    const others = [
      await createUser({ id: "google-parent", email: "p@example.com", role: "grownUp", deleteAt: DUE }),
      await createAdmin({ id: "google-teacher", email: "t@example.com", deleteAt: DUE }),
      await createUser({ id: "google-owner", email: OWNER, deleteAt: DUE }),
      await Profile.create({ id: "kid-11111111-1111-1111-1111-111111111111", firstName: "Brave Otter", role: "kid", classId: new Types.ObjectId(), deleteAt: DUE }),
    ];
    for (const who of others) {
      const { body } = await as(who).get("/Login");
      expect(body.id).toBe(who.id);
      expect(Object.keys(body)).not.toContain("canDelete");
      expect(Object.keys(body)).not.toContain("deleteAt");
    }
  });
});

describe("carrying it out", () => {
  it("goes in three runs, one step a run, and leaves nothing of theirs but a waiting sentence with no name", async () => {
    const student = await mia({ deleteAt: DUE });
    const other = await leo();
    const approved = await createSentence(student, { title: "day1", show: "mia approved words", approved: true, likedBy: [other._id] });
    const sentBack = await createSentence(student, { title: "day2", show: "mia sent back words", toRedo: true });
    for (const sentence of [approved, sentBack]) await recordsOf(sentence);
    const liked = await createSentence(other, { title: "day1", show: "leo's words", approved: true, likedBy: [student._id, other._id] });
    await recordsOf(liked);
    await HostedUsage.create({ at: new Date(), about: "worry", kid: kidHash(student.id) });
    const cookieUser = { id: student.id, tokenVersion: student.tokenVersion };
    const otherBefore = JSON.stringify(await stored(other));

    // Step 1: signed out, and nothing gone yet
    expect(await run(at(0))).toEqual({ ...NOTHING, waiting: 1 });
    expect((await as(cookieUser).get("/MyPage")).status).toBe(401);
    expect(await Sentence.countDocuments({ GID: student.id })).toBe(2);
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: student.id, email: "mia@example.com" }) });
    const back = await request(app).post("/auth").send({ token: "t" });
    expect([back.status, back.body.message]).toEqual([403, BEING_DELETED]);
    // The same minute: nothing more
    expect(await run(at(1))).toEqual(NOTHING);

    // Between steps 1 and 2 a save that was already under way lands
    const late = await createSentence(student, { title: "day3", show: "late waiting words" });

    // Step 2: the sentences go
    expect(await run(at(5))).toEqual({ ...NOTHING, waiting: 1 });
    expect(await Sentence.countDocuments({ GID: student.id })).toBe(0);
    expect((await Sentence.findById(late._id))?.GID).toBe(REMOVED_KID_ID);
    expect(await Profile.findById(student._id)).not.toBeNull();
    // Between steps 2 and 3 a reviewer's answer lands late
    await recordsOf(approved);

    // Step 3: the rest, and the profile
    expect(await run(at(10))).toEqual({ ...NOTHING, accounts: 1 });
    expect(await run(at(15))).toEqual(NOTHING);

    for (const text of [student.id, String(student._id), "Mia", "Quillfeather", "mia@example.com", String(approved._id), String(sentBack._id), "mia approved words", "mia sent back words", kidHash(student.id)]) {
      expect([text, await holding(text)]).toEqual([text, []]);
    }
    expect(await DeletedAccount.countDocuments()).toBe(0);
    // Everyone else's is as it was
    expect(JSON.stringify(await stored(other))).toBe(otherBefore);
    expect((await Sentence.findById(liked._id))?.likedBy.map(String)).toEqual([String(other._id)]);
    for (const model of [ReviewSuggestion, ReviewDecision, ReviewLine]) {
      expect(await (model as typeof ReviewLine).countDocuments({ sentence: liked._id })).toBe(1);
    }
    // The pages still work, and the waiting sentence is on the Teacher page
    const queue = await as(await createAdmin()).get("/Admin");
    expect([queue.status, showsIn(queue)]).toEqual([200, ["late waiting words"]]);
    expect((await request(app).get("/Collections")).status).toBe(200);
    // They may sign in again, to a new, empty account
    expect((await request(app).post("/auth").send({ token: "t" })).status).toBe(200);
  });

  it("works for a student with no sentences", async () => {
    await mia({ deleteAt: DUE });
    for (const minutes of [0, 5]) expect((await run(at(minutes))).waiting).toBe(1);
    expect((await run(at(10))).accounts).toBe(1);
    expect(await Profile.countDocuments()).toBe(0);
  });

  it("never before the date, and never without a press", async () => {
    await mia({ deleteAt: at(1)() });
    await leo();
    expect(await run(at(0))).toEqual(NOTHING);
    expect(await Profile.countDocuments({ deletingSince: { $exists: true } })).toBe(0);
  });

  it.each([
    ["a sentence's delete", () => vi.spyOn(Sentence, "deleteMany")],
    ["the reviewer's records", () => vi.spyOn(ReviewLine, "deleteMany")],
    ["the likes", () => vi.spyOn(Sentence, "updateMany")],
    ["the helper-use counts", () => vi.spyOn(HostedUsage, "deleteMany")],
    ["the profile's delete", () => vi.spyOn(Profile, "deleteOne")],
  ])("a stop at %s is finished by a later run", async (_where, spy) => {
    const student = await mia({ deleteAt: DUE });
    const approved = await createSentence(student, { show: "mia approved words", approved: true });
    await recordsOf(approved);
    await run(at(0));
    (spy() as unknown as { mockImplementationOnce: (f: () => never) => void }).mockImplementationOnce(() => {
      throw new Error("stop");
    });
    let faults = 0;
    for (const minutes of [5, 10, 15, 20]) faults += (await run(at(minutes))).faults;
    expect(faults).toBe(1);
    for (const text of [student.id, String(student._id), String(approved._id), "mia approved words"]) expect(await holding(text)).toEqual([]);
  });

  it.each([
    ["the note of the ids", "deleteNotes"],
    ["the first clean-up's mark", "deleteCleanedAt"],
  ])("a stop at %s is finished by a later run", async (_where, field) => {
    const student = await mia({ deleteAt: DUE });
    await createSentence(student, { show: "mia approved words", approved: true });
    await run(at(0));
    const updateOne = Profile.updateOne.bind(Profile);
    let once = false;
    vi.spyOn(Profile, "updateOne").mockImplementation(((...args: Parameters<typeof updateOne>) => {
      if (!once && JSON.stringify(args[1]).includes(field)) {
        once = true;
        throw new Error("stop");
      }
      return updateOne(...args);
    }) as never);
    expect((await run(at(5))).faults).toBe(1);
    // Nothing goes before it is written down
    expect(await Sentence.countDocuments({ GID: student.id })).toBe(field === "deleteNotes" ? 1 : 0);
    expect((await run(at(10))).waiting).toBe(1);
    expect((await run(at(15))).accounts).toBe(1);
    expect(await holding(student.id)).toEqual([]);
  });

  it("a stop at the move to Removed kid is finished by a later run, and the sentence is kept", async () => {
    const student = await mia({ deleteAt: DUE });
    await run(at(0));
    const late = await createSentence(student, { show: "late waiting words" });
    vi.spyOn(Sentence.collection, "updateOne").mockImplementationOnce((() => {
      throw new Error("stop");
    }) as never);
    expect((await run(at(5))).faults).toBe(1);
    expect((await Sentence.findById(late._id))?.GID).toBe(student.id);
    expect((await run(at(10))).waiting).toBe(1);
    expect((await run(at(15))).accounts).toBe(1);
    expect((await Sentence.findById(late._id))?.GID).toBe(REMOVED_KID_ID);
  });

  it("a run whose claim was lost deletes nothing it can't write down", async () => {
    const student = await mia({ deleteAt: DUE });
    await createSentence(student, { show: "mia approved words", approved: true });
    const { account } = await claimDueStudent(NOW);
    const find = Sentence.find.bind(Sentence);
    vi.spyOn(Sentence, "find").mockImplementationOnce(((...args: Parameters<typeof find>) => ({
      lean: async () => {
        await claimDueStudent(at(5)());
        return find(...args).lean();
      },
    })) as never);
    await expect(carryOutStudent({ ...account!, first: false }, NOW)).rejects.toThrow("newer run");
    expect(await Sentence.countDocuments({ GID: student.id })).toBe(1);
  });

  it("a login from before the deletion doesn't work on the account they make afterwards", async () => {
    verifyIdToken.mockResolvedValue({ getPayload: () => ({ sub: "google-mia", email: "mia@example.com", given_name: "Mia" }) });
    const signIn = async () => (await request(app).post("/auth").send({ token: "t" })).get("Set-Cookie")!.find((c) => c.startsWith("session="))!.split(";")[0];
    const works = async (cookie: string) => (await request(app).get("/Login").set("Cookie", cookie)).status;
    // One account from before this rule (it starts from 0), one from after
    const student = await mia();
    const before = await signIn();
    expect(await works(before)).toBe(200);
    await Profile.deleteOne({ _id: student._id });
    const second = await signIn();
    expect([await works(before), await works(second)]).toEqual([401, 200]);
    await Profile.deleteOne({ id: "google-mia" });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 10 * MINUTE);
    const third = await signIn();
    expect([await works(second), await works(third)]).toEqual([401, 200]);
  });

  it("a stop right after the ids are noted still finds a record that lands later", async () => {
    const student = await mia({ deleteAt: DUE });
    const approved = await createSentence(student, { show: "mia approved words", approved: true });
    await run(at(0));
    // The sentence goes, then the run stops before the records and the mark
    vi.spyOn(ReviewSuggestion, "deleteMany").mockImplementationOnce((() => {
      throw new Error("stop");
    }) as never);
    expect((await run(at(5))).faults).toBe(1);
    expect((await stored(student)).deleteCleanedAt).toBeUndefined();
    expect((await run(at(10))).waiting).toBe(1);
    await recordsOf(approved);
    expect((await run(at(15))).accounts).toBe(1);
    expect(await holding("mia approved words")).toEqual([]);
  });

  it("never leaves a sentence whose author is gone: a teacher's Undo in the middle keeps the profile for another run", async () => {
    const student = await mia({ deleteAt: DUE });
    await run(at(0));
    await run(at(5));
    // A decided sentence is still there at step 3, and is waiting again by
    // the time its delete comes
    const undone = await createSentence(student, { show: "undone words", approved: true });
    const deleteMany = Sentence.deleteMany.bind(Sentence);
    vi.spyOn(Sentence, "deleteMany").mockImplementationOnce(((filter: object) => ({
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
        Sentence.collection.updateOne({ _id: undone._id }, { $set: { approved: false } }).then(() => deleteMany(filter)).then(ok, no),
    })) as never);

    expect(await run(at(10))).toEqual({ ...NOTHING, waiting: 1 });
    expect(await Profile.findById(student._id)).not.toBeNull();
    expect(await run(at(15))).toEqual({ ...NOTHING, accounts: 1 });
    expect((await Sentence.findById(undone._id))?.GID).toBe(REMOVED_KID_ID);
  });

  it("stops, and clears its marks, for a student who became a teacher; a later press starts from the first step", async () => {
    const student = await mia({ deleteAt: DUE });
    await createSentence(student, { show: "mia approved words", approved: true });
    await run(at(0));
    await run(at(5));
    await Profile.updateOne({ _id: student._id }, { $set: { isAdmin: true } });
    await run(at(10));
    // (A teacher is nobody's to delete here: every mark goes)
    const now = await stored(student);
    for (const field of ["deleteAt", "deletingSince", "deleteNotes", "deleteCleanedAt"]) expect(Object.keys(now)).not.toContain(field);

    await Profile.updateOne({ _id: student._id }, { $set: { isAdmin: false, deleteAt: at(12)() } });
    const again = await createSentence(student, { title: "day2", show: "newer words", approved: true });
    expect((await run(at(15))).waiting).toBe(1);
    expect(await Sentence.findById(again._id)).not.toBeNull();
    expect((await run(at(20))).waiting).toBe(1);
    expect((await run(at(25))).accounts).toBe(1);
  });

  it("the timed step never takes up a kid, a grown-up, the stand-in or a student who owns a family", async () => {
    const date = { deleteAt: DUE };
    const homes = await createUser({ id: "google-homes", email: "h@example.com", ...date });
    await Class.create({ code: "BCDF2343", owner: homes._id, main: true, kidCount: 0 });
    await createUser({ id: "google-parent", email: "p@example.com", role: "grownUp", ...date });
    await Profile.create({ id: "kid-11111111-1111-1111-1111-111111111111", firstName: "Brave Otter", role: "kid", classId: new Types.ObjectId(), ...date });
    await Profile.updateOne({ _id: (await removedKid())._id }, { $set: date });
    expect(await claimDueStudent(NOW)).toEqual({ account: null, refused: 1 });
    expect(await Profile.countDocuments({ deletingSince: { $exists: true } })).toBe(0);
    expect(await Profile.countDocuments()).toBe(4);
  });

  it("looks at each account once a run, however many are held", async () => {
    for (const n of [1, 2, 3, 4]) await createSentence(await mia({ id: `google-held-${n}`, email: `h${n}@example.com`, deleteAt: DUE }), { show: "waiting" });
    for (const n of [1, 2]) await mia({ id: `google-ready-${n}`, email: `r${n}@example.com`, deleteAt: DUE });
    const looks = vi.spyOn(Class, "exists");
    expect((await run(at(0))).waiting).toBe(2);
    // One each when it's looked at, and one more for each that is carried out
    expect(looks.mock.calls.length).toBe(6 + 2);
  });

  it.each([
    ["a teacher's flag", { isAdmin: true }],
    ["the owner's email", { email: OWNER }],
  ])("%s added during the 7 days clears the date before anything is taken up", async (_what, change) => {
    const student = await mia({ deleteAt: DUE });
    await Profile.updateOne({ _id: student._id }, { $set: change });
    expect(await run(at(0))).toEqual({ ...NOTHING, refused: 1 });
    expect((await stored(student)).deleteAt).toBeUndefined();
    expect((await stored(student)).tokenVersion).toBe(student.tokenVersion);
  });

  it("two runs at once: one takes it; and a run only works under its own claim", async () => {
    const student = await mia({ deleteAt: DUE });
    const both = await Promise.all([claimDueStudent(NOW), claimDueStudent(NOW)]);
    const taken = both.map((b) => b.account).filter((a) => a !== null);
    expect(taken).toHaveLength(1);
    const newer = (await claimDueStudent(at(5)())).account!;
    expect(newer.first).toBe(false);
    expect(await carryOutStudent({ ...taken[0], first: false }, NOW)).toBe("left");
    expect(await stored(student)).toMatchObject({ deletingSince: at(5)() });
  });
});

describe("a sentence that is still waiting", () => {
  it("holds the account, without calling it late, until it's decided", async () => {
    const student = await mia({ deleteAt: DUE });
    const waiting = await createSentence(student, { show: "nobody has read this" });

    for (const clock of [at(0), daysOn(1), daysOn(29)]) expect(await run(clock)).toEqual(NOTHING);
    expect((await as(student).get("/MyPage")).status).toBe(200);
    expect((await Sentence.findById(waiting._id))?.GID).toBe(student.id);

    await Sentence.updateOne({ _id: waiting._id }, { $set: { approved: true } });
    // Nor while its steps go on, minutes apart
    const from = (minutes: number) => () => new Date(daysOn(29)().getTime() + minutes * MINUTE);
    for (const minutes of [0, 5]) expect(await run(from(minutes))).toEqual({ ...NOTHING, waiting: 1 });
    expect(await run(from(10))).toEqual({ ...NOTHING, accounts: 1 });
  });

  it("holds nobody else: the next student's still goes", async () => {
    await createSentence(await mia({ deleteAt: DUE }), { show: "waiting" });
    const other = await leo();
    await Profile.updateOne({ _id: other._id }, { $set: { deleteAt: NOW } });
    expect((await run(at(0))).waiting).toBe(1);
    expect((await stored(other)).deletingSince).toEqual(NOW);
  });

  it("for 30 days at most, from the first date: then it stays on the Teacher page with no name", async () => {
    const student = await mia({ deleteAt: DUE });
    const unread = await createSentence(student, { title: "day1", show: "nobody has read this" });
    const worried = await createSentence(student, { title: "day2", show: "worrying words" });
    await recordsOf(worried, ["worrying"]);
    // Very old: no marks at all, so no page lists it today
    const old = await createSentence(student, { title: "day3", show: "very old words" });
    await Sentence.collection.updateOne({ _id: old._id }, { $unset: { approved: "", toRedo: "" } });
    // One written on the last day doesn't stretch it
    const newest = await createSentence(student, { title: "day4", show: "written on day 29" });
    const start = daysOn(30)();
    for (const minutes of [0, 5, 10]) await run(() => new Date(start.getTime() + minutes * MINUTE));

    expect(await Profile.findById(student._id)).toBeNull();
    for (const sentence of [unread, worried, old, newest]) {
      expect((await Sentence.findById(sentence._id))?.GID).toBe(REMOVED_KID_ID);
    }
    for (const text of [student.id, String(student._id), "Quillfeather"]) expect(await holding(text)).toEqual([]);
    const queue = await as(await createAdmin()).get("/Admin");
    expect(showsIn(queue).sort()).toEqual(["nobody has read this", "very old words", "worrying words", "written on day 29"]);
    expect(queue.body.map((s: { author: { firstName: string } }) => s.author.firstName)).toEqual(Array(4).fill("Removed kid"));
  });

  it("so does one marked Have a look that no teacher has seen", async () => {
    const student = await mia({ deleteAt: DUE });
    const looked = await createSentence(student, { show: "cleared words", approved: true, teacherMark: { kind: "look", words: ["cleared words"], at: NOW } } as never);
    expect(await run(at(0))).toEqual(NOTHING);
    await Sentence.updateOne({ _id: looked._id }, { $unset: { teacherMark: "" } });
    expect((await run(at(5))).waiting).toBe(1);
  });

  it("after the 30 days an unseen look is a Check in with no name, not deleted", async () => {
    const student = await mia({ deleteAt: DUE });
    const looked = await createSentence(student, { show: "cleared words", approved: true, decidedBy: "scribbles", teacherMark: { kind: "look", words: ["cleared words"], at: NOW } } as never);
    const start = daysOn(30)();
    for (const minutes of [0, 5, 10]) await run(() => new Date(start.getTime() + minutes * MINUTE));
    expect(await Profile.findById(student._id)).toBeNull();
    expect((await Sentence.findById(looked._id))?.GID).toBe(REMOVED_KID_ID);
    const queue = await as(await createAdmin()).get("/Admin");
    expect(queue.body).toHaveLength(1);
    expect(queue.body[0]).toMatchObject({ show: "cleared words", author: { firstName: "Removed kid" }, suggestion: { verdict: "unsure", reasons: ["worrying"] } });
  });

  it("one sent back again with more help (stuck) holds nothing: nobody worried", async () => {
    const student = await mia({ deleteAt: DUE });
    await createSentence(student, { show: "stuck words", toRedo: true, stuck: "new" } as never);
    expect((await run(at(0))).waiting).toBe(1);
  });

  it("a test student doesn't wait, and theirs is deleted", async () => {
    const student = await mia({ id: `${TEST_ACCOUNT_PREFIX}student-delete`, deleteAt: DUE });
    await createSentence(student, { show: "a test's words" });
    for (const minutes of [0, 5, 10]) await run(at(minutes));
    expect(await Profile.countDocuments()).toBe(0);
    expect(await Sentence.countDocuments()).toBe(0);
  });

  it("a fresh test login clears every mark, so the next test starts from the first step", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", "k".repeat(64));
    vi.stubEnv("GCLOUD_PROJECT", STAGING_PROJECT);
    const student = await mia({ id: `${TEST_ACCOUNT_PREFIX}student-delete`, email: "test-student-delete@showme.test", deleteAt: DUE, deletingSince: NOW, deleteCleanedAt: NOW, deleteNotes: [new Types.ObjectId()] });
    const secret = mintTestPass("k".repeat(64), Math.floor(Date.now() / 1000) + 600);
    expect((await request(app).post("/auth/test").send({ secret, role: "student-delete", fresh: true })).status).toBe(200);
    const now = Object.keys(await stored(student));
    for (const field of ["deleteAt", "deletingSince", "deleteNotes", "deleteCleanedAt"]) expect(now).not.toContain(field);
  });

  it("an account that is stuck for another reason is still called late", async () => {
    await mia({ deleteAt: DUE, deletingSince: at(39)() });
    expect((await run(at(40))).late).toBe(1);
  });
});
