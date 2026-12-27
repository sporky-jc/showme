import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { PAUSED_DEVICE_DATE, DEVICE_COOKIE } from "../config/session.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { NOT_KNOWN, PAUSED } from "../controllers/kidLogin.js";
import { NOT_YOURS_TO_PAUSE } from "../controllers/pauseFamily.js";
import { REVIEWER_SWITCH_REQUESTS_PER_MINUTE } from "../middlewares/rateLimit.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { Sentence } from "../models/sentences.js";
import { createAdmin, createSentence, createUser, fieldsOf, sessionCookie, showsIn } from "./helpers.js";

// Task 17: the site's owner pauses a family from the Teacher page, and
// unpauses it. POST /Admin/family/pause and /unpause, GET /Admin/family/paused.

const OWNER = "owner@example.com";
const as = (who: { id: string }) => ({
  queue: () => request(app).get("/Admin").set("Cookie", sessionCookie(who)),
  count: () => request(app).get("/Admin/count").set("Cookie", sessionCookie(who)),
  paused: () => request(app).get("/Admin/family/paused").set("Cookie", sessionCookie(who)),
  pause: (sentence: unknown) => request(app).post("/Admin/family/pause").set("Cookie", sessionCookie(who)).send({ sentence: String(sentence) }),
  unpause: (family: unknown) => request(app).post("/Admin/family/unpause").set("Cookie", sessionCookie(who)).send({ family: String(family) }),
});
const createOwner = () => createAdmin({ id: "google-owner", email: OWNER });
const createTestTeacher = () => createAdmin({ id: `${TEST_ACCOUNT_PREFIX}admin`, email: "qa@example.com" });

// A family with two kids. With `prefix`, a test family (the test parent's).
const setUp = async (n = 1, prefix = "") => {
  const parent = await createUser({ id: `${prefix}google-parent-${n}`, email: `parent${n}@example.com`, role: "grownUp" });
  const family = await Class.create({ code: `BCDF234${n + 1}`, owner: parent._id, main: true, kidCount: 2 });
  const kid = (name: string, k: number, secret: string) =>
    Profile.create({ id: `${prefix}kid-${n}${k}111111-1111-1111-1111-111111111111`, firstName: name, role: "kid", classId: family._id, secret });
  const otter = await kid("Brave Otter", 1, "frog map tent");
  const fox = await kid("Atlas Fox", 2, "sun jet pond");
  return { parent, family, otter, fox, code: `BCDF234${n + 1}` };
};
const cookieOf = (res: request.Response, name: string) => res.get("Set-Cookie")?.find((c) => c.startsWith(`${name}=`))?.split(";")[0];
const signIn = (code: string, kidId: string, secret: string) => request(app).post("/auth/kid").send({ code, kidId, secret });
// The kid signs in and says "Yes, it's ours": their session and the device's cookie
const knownDevice = async (code: string, kidId: string, secret: string) => {
  const session = cookieOf(await signIn(code, kidId, secret), "session")!;
  const res = await request(app).post("/auth/device").set("Cookie", session).send({});
  expect(res.status).toBe(200);
  return { session, device: cookieOf(res, DEVICE_COOKIE)! };
};
const worrying = (sentence: { _id: unknown; show: string }) =>
  ReviewSuggestion.create({ sentence: sentence._id as never, show: sentence.show, verdict: "unsure", reasons: ["worrying"], decidedBy: "rules" });

beforeEach(() => {
  vi.stubEnv("OWNER_EMAIL", OWNER);
  vi.stubEnv("FEATURES", "classCodes");
});
afterEach(() => vi.unstubAllEnvs());

describe("who may pause a family", () => {
  it("is nobody without a login, and no student, kid or grown-up", async () => {
    const { parent, otter, family } = await setUp();
    const sentence = await createSentence(otter);
    const student = await createUser();
    const testStudent = await createUser({ id: `${TEST_ACCOUNT_PREFIX}student`, email: "qa-student@example.com" });
    const test = await setUp(2, TEST_ACCOUNT_PREFIX);
    const testSentence = await createSentence(test.otter);

    expect((await request(app).post("/Admin/family/pause").send({ sentence: String(sentence._id) })).status).toBe(401);
    expect((await request(app).get("/Admin/family/paused")).status).toBe(401);
    for (const who of [student, otter, parent]) {
      expect((await as(who).pause(sentence._id)).status).toBe(403);
      expect((await as(who).unpause(family._id)).status).toBe(403);
      expect((await as(who).paused()).status).toBe(403);
    }
    // A test account that isn't the test teacher, on a test family
    for (const who of [testStudent, test.parent, test.otter]) {
      expect((await as(who).pause(testSentence._id)).status).toBe(403);
      expect((await as(who).unpause(test.family._id)).status).toBe(403);
    }
    expect((await Class.findById(family._id).lean())?.paused).toBe(false);
    expect((await Class.findById(test.family._id).lean())?.paused).toBe(false);
  });

  it("goes by the family's grown-up, not by the label on the sentence", async () => {
    const owner = await createOwner();
    const testTeacher = await createTestTeacher();
    const real = await setUp(1);
    const test = await setUp(2, TEST_ACCOUNT_PREFIX);
    // A real kid's sentence labeled as a test one, and the other way around
    const realAsTest = await createSentence(real.otter, { GID: `${TEST_ACCOUNT_PREFIX}forged` });
    const testAsReal = await createSentence(test.otter, { GID: "google-forged" });

    const byTestTeacher = await as(testTeacher).pause(realAsTest._id);
    const byOwner = await as(owner).pause(testAsReal._id);

    expect(byTestTeacher.status).toBe(403);
    expect(byTestTeacher.body).toEqual({ message: NOT_YOURS_TO_PAUSE });
    expect(byOwner.status).toBe(403);
    expect((await Class.findById(real.family._id).lean())?.paused).toBe(false);
    expect((await Class.findById(test.family._id).lean())?.paused).toBe(false);
  });

  it("is not a teacher who isn't the owner: 403, nothing changes, no list, and no mark on the queue", async () => {
    const teacher = await createAdmin();
    const { otter, family } = await setUp();
    const sentence = await createSentence(otter);

    const res = await as(teacher).pause(sentence._id);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ message: NOT_YOURS_TO_PAUSE });
    expect((await Class.findById(family._id).lean())?.paused).toBe(false);
    const queue = await as(teacher).queue();
    expect(queue.body[0].familyTag).toMatch(/^Family /);
    expect(queue.body[0]).not.toHaveProperty("mayPause");
    expect(queue.body[0]).not.toHaveProperty("familyKids");

    // Paused by the owner: the teacher can't unpause it, and never sees its id
    const owner = await createOwner();
    expect((await as(owner).pause(sentence._id)).status).toBe(200);
    expect((await as(teacher).unpause(family._id)).status).toBe(403);
    expect((await as(teacher).paused()).body).toEqual([]);
    expect((await Class.findById(family._id).lean())?.paused).toBe(true);
  });

  it("is the owner for a real family, never for a test one; the test teacher only for a test one", async () => {
    const owner = await createOwner();
    const testTeacher = await createTestTeacher();
    const real = await setUp(1);
    const test = await setUp(2, TEST_ACCOUNT_PREFIX);
    const realSentence = await createSentence(real.otter, { show: "real" });
    const testSentence = await createSentence(test.otter, { show: "test" });

    // The mark on the queue says so
    expect((await as(owner).queue()).body.map((each: { show: string; mayPause?: true }) => [each.show, each.mayPause])).toEqual([["real", true]]);
    // With the mark: every kid of the family by picked name, oldest first
    expect((await as(owner).queue()).body[0].familyKids).toEqual(["Brave Otter", "Atlas Fox"]);
    expect((await as(testTeacher).queue()).body.map((each: { show: string; mayPause?: true }) => [each.show, each.mayPause])).toEqual([["test", true]]);

    // A sentence outside one's own queue is not found; a family that isn't one's to pause is refused
    expect((await as(owner).pause(testSentence._id)).status).toBe(404);
    expect((await as(testTeacher).pause(realSentence._id)).status).toBe(404);
    expect((await as(owner).unpause(test.family._id)).status).toBe(403);
    expect((await as(testTeacher).unpause(real.family._id)).status).toBe(403);
    expect(await Class.countDocuments({ paused: true })).toBe(0);

    expect((await as(testTeacher).pause(testSentence._id)).status).toBe(200);
    expect((await as(owner).pause(realSentence._id)).status).toBe(200);
    expect(await Class.countDocuments({ paused: true })).toBe(2);
    // Each sees only the families that are theirs to unpause
    expect((await as(owner).paused()).body.map((each: { _id: string }) => each._id)).toEqual([String(real.family._id)]);
    expect((await as(testTeacher).paused()).body.map((each: { _id: string }) => each._id)).toEqual([String(test.family._id)]);
    expect((await as(owner).unpause(test.family._id)).status).toBe(403);
    expect((await Class.findById(test.family._id).lean())?.paused).toBe(true);
  });

  it("is nobody when no owner is set", async () => {
    vi.stubEnv("OWNER_EMAIL", "");
    const owner = await createOwner();
    const { otter } = await setUp();
    const sentence = await createSentence(otter);

    expect((await as(owner).pause(sentence._id)).status).toBe(403);
  });

  it("answers as if it weren't there with the classCodes feature off", async () => {
    vi.stubEnv("FEATURES", "senseCoach");
    const owner = await createOwner();
    const waits = await setUp(1);
    const sentence = await createSentence(waits.otter);
    const isPaused = await setUp(2);
    await Class.updateOne({ _id: isPaused.family._id }, { $set: { paused: true } });

    expect((await as(owner).paused()).status).toBe(404);
    expect((await as(owner).pause(sentence._id)).status).toBe(404);
    expect((await as(owner).unpause(isPaused.family._id)).status).toBe(404);
    expect((await Class.findById(waits.family._id).lean())?.paused).toBe(false);
    expect((await Class.findById(isPaused.family._id).lean())?.paused).toBe(true);
  });
});

describe("what a pause is asked with", () => {
  it.each([[{}], [{ sentence: 5 }], [{ sentence: { $ne: "" } }], [{ sentence: "nope" }]])("refuses the body %j", async (body) => {
    const owner = await createOwner();

    const res = await request(app).post("/Admin/family/pause").set("Cookie", sessionCookie(owner)).send(body as object);

    expect(res.status).toBe(400);
  });

  it.each([[{}], [{ family: null }], [{ family: { $ne: "" } }], [{ family: "nope" }]])("refuses the unpause body %j in the site's own words", async (body) => {
    const owner = await createOwner();

    const res = await request(app).post("/Admin/family/unpause").set("Cookie", sessionCookie(owner)).send(body as object);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "Invalid family id" });
  });

  it("finds no family for an unknown sentence, a Google student's, one already decided, or one sent back", async () => {
    const owner = await createOwner();
    const student = await createUser();
    const { otter, family } = await setUp();
    const theirs = await createSentence(student);
    const decided = await createSentence(otter, { approved: true });
    const sentBack = await createSentence(otter, { toRedo: true });

    for (const id of ["0".repeat(24), theirs._id, decided._id, sentBack._id]) expect((await as(owner).pause(id)).status).toBe(404);
    expect((await as(owner).unpause("0".repeat(24))).status).toBe(404);
    expect((await Class.findById(family._id).lean())?.paused).toBe(false);
  });

  it("only takes the site's own JSON requests", async () => {
    const owner = await createOwner();
    const { otter, family } = await setUp();
    const sentence = await createSentence(otter);
    const post = () => request(app).post("/Admin/family/pause").set("Cookie", sessionCookie(owner));

    expect((await post().type("form").send({ sentence: String(sentence._id) })).status).toBe(403);
    expect((await post().set("Sec-Fetch-Site", "cross-site").send({ sentence: String(sentence._id) })).status).toBe(403);
    expect((await request(app).get("/Admin/family/paused").set("Cookie", sessionCookie(owner)).set("Sec-Fetch-Site", "cross-site")).status).toBe(403);
    expect((await Class.findById(family._id).lean())?.paused).toBe(false);

    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });
    const unpause = () => request(app).post("/Admin/family/unpause").set("Cookie", sessionCookie(owner));
    expect((await unpause().type("form").send({ family: String(family._id) })).status).toBe(403);
    expect((await unpause().set("Sec-Fetch-Site", "cross-site").send({ family: String(family._id) })).status).toBe(403);
    expect((await Class.findById(family._id).lean())?.paused).toBe(true);
  });

  it(`is limited to ${REVIEWER_SWITCH_REQUESTS_PER_MINUTE} requests a minute for one teacher`, async () => {
    const owner = await createOwner();
    for (let i = 0; i < REVIEWER_SWITCH_REQUESTS_PER_MINUTE; i++) expect((await as(owner).paused()).status).toBe(200);

    expect((await as(owner).paused()).status).toBe(429);
    expect((await as(owner).pause("0".repeat(24))).status).toBe(429);
    expect((await as(owner).unpause("0".repeat(24))).status).toBe(429);
  });
});

describe("pausing a family", () => {
  it("ends every sign-in, stops every way in and all writing, hides the sentences, and changes none of them", async () => {
    const owner = await createOwner();
    const student = await createUser();
    const { parent, family, otter, fox, code } = await setUp();
    const { session, device } = await knownDevice(code, otter.id, "frog map tent");
    const startCode = (await request(app).post(`/Family/${String(family._id)}/start`).set("Cookie", sessionCookie(parent)).send({ kind: "once", kidIds: [fox.id] })).body.code;
    const waiting = await createSentence(otter, { show: "waiting", title: "day1" });
    await worrying(await createSentence(fox, { show: "worrying", title: "day1" }));
    await createSentence(otter, { show: "in the gallery", title: "day2", approved: true });
    await createSentence(student, { show: "from a student" });
    const stored = () => Sentence.collection.find({ GID: { $in: [otter.id, fox.id] } }).sort({ _id: 1 }).toArray();
    const before = await stored();
    expect((await as(owner).count()).body).toEqual({ checkIn: 1, waiting: 3 });

    const res = await as(owner).pause(waiting._id);

    // The answer: the queue without the family, and the paused list with it
    expect(res.status).toBe(200);
    expect(fieldsOf(res.body)).toEqual(["paused", "queue"]);
    expect(res.body.queue.map((each: { show: string }) => each.show)).toEqual(["from a student"]);
    expect(res.body.paused).toEqual([
      { _id: String(family._id), tag: res.body.paused[0].tag, kids: ["Brave Otter", "Atlas Fox"], hidden: 2, checkIn: 1 },
    ]);
    expect(res.body.paused[0].tag).toMatch(/^Family [BCDFGHJKMNPQRSTVWXYZ2-9]{4}$/);
    expect(JSON.stringify(res.body)).not.toMatch(/BCDF234|parent1|frog|secret/);
    expect((await as(owner).count()).body).toEqual({ checkIn: 0, waiting: 1 });
    expect((await as(owner).paused()).body).toEqual(res.body.paused);

    // The kid's session is over, and no way in works
    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(401);
    expect((await request(app).post("/MyPage").set("Cookie", session).send({ from: otter.id, title: "day3", show: "More." })).status).toBe(401);
    const tap = await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: otter.id });
    expect(tap.status).toBe(403);
    expect(tap.body).toEqual({ message: PAUSED, paused: true });
    expect((await request(app).get("/auth/device").set("Cookie", device)).body.kids).toEqual([{ id: otter.id, name: "Brave Otter", private: false, paused: true }]);
    expect((await signIn(code, otter.id, "frog map tent")).status).toBe(403);
    expect((await request(app).post("/auth/class").send({ code })).status).toBe(403);
    expect((await request(app).post("/auth/start").send({ code: startCode })).status).toBe(401);
    expect((await Class.findById(family._id).lean())?.startCodes ?? []).toEqual([]);
    // Nothing is deleted from a kid's list: the entry has the pause's date
    expect((await Profile.findOne({ id: otter.id }).lean())?.devices?.map((each) => each.until)).toEqual([PAUSED_DEVICE_DATE]);
    // The grown-up sees it, and can't add a kid
    const mine = await request(app).get("/Family").set("Cookie", sessionCookie(parent));
    expect(mine.body[0].paused).toBe(true);
    expect((await request(app).post(`/Family/${String(family._id)}/kids`).set("Cookie", sessionCookie(parent))).status).toBe(409);

    // The gallery keeps what it had, and not a byte of a sentence changed
    expect(showsIn(await request(app).get("/Collections"))).toContain("in the gallery");
    expect(await stored()).toEqual(before);
  });

  it("is safe to run twice, and from any of the family's waiting sentences", async () => {
    const owner = await createOwner();
    const { family, otter, fox, code } = await setUp();
    await knownDevice(code, otter.id, "frog map tent");
    const one = await createSentence(otter, { show: "one" });
    const two = await createSentence(fox, { show: "two" });
    expect((await as(owner).pause(one._id)).status).toBe(200);
    const after = await Profile.findOne({ id: otter.id }).lean();

    // The second sentence is still waiting (hidden), so its card's press still works
    const again = await as(owner).pause(two._id);

    expect(again.status).toBe(200);
    expect(again.body.paused).toHaveLength(1);
    expect((await Class.findById(family._id).lean())?.paused).toBe(true);
    expect((await Profile.findOne({ id: otter.id }).lean())?.devices).toEqual(after?.devices);
  });

  it("leaves an entry that had run out by itself with its own date, so that device shows no name", async () => {
    const owner = await createOwner();
    const { otter, code } = await setUp();
    const { device } = await knownDevice(code, otter.id, "frog map tent");
    const ranOut = new Date(Date.now() - 1000);
    await Profile.updateOne({ id: otter.id }, { $set: { "devices.0.until": ranOut } });
    const sentence = await createSentence(otter);

    expect((await as(owner).pause(sentence._id)).status).toBe(200);

    expect((await Profile.findOne({ id: otter.id }).lean())?.devices?.[0].until).toEqual(ranOut);
    expect((await request(app).get("/auth/device").set("Cookie", device)).body).toEqual({ kids: [] });
    const tap = await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: otter.id });
    expect(tap.status).toBe(401);
    expect(tap.body).toEqual({ message: NOT_KNOWN });
  });

  it.each([["no device list", { $unset: { devices: 1 } }], ["an empty device list field", { $set: { devices: null } }], ["a device list that isn't a list", { $set: { devices: "x" } }]])(
    "works for a kid made with %s, and the unpause does too",
    async (_name, change) => {
      const owner = await createOwner();
      const { otter, fox, family } = await setUp();
      const sentence = await createSentence(fox);
      await Profile.collection.updateOne({ _id: otter._id }, change);

      const res = await as(owner).pause(sentence._id);

      expect(res.status).toBe(200);
      expect((await Profile.findById(otter._id).lean())?.tokenVersion).toBe(1);
      expect((await Profile.findById(fox._id).lean())?.tokenVersion).toBe(1);

      await Profile.collection.updateOne({ _id: otter._id }, change);
      expect((await as(owner).unpause(family._id)).status).toBe(200);
      expect((await Class.findById(family._id).lean())?.paused).toBe(false);
    }
  );

  it("sets its mark before it signs the kids out, and the unpause clears it after", async () => {
    const owner = await createOwner();
    const { otter, family } = await setUp();
    const sentence = await createSentence(otter);
    const fail = () => vi.spyOn(Profile, "updateMany").mockImplementationOnce(() => { throw new Error("database down"); });

    fail();
    expect((await as(owner).pause(sentence._id)).status).toBe(500);
    expect((await Class.findById(family._id).lean())?.paused).toBe(true);

    fail();
    expect((await as(owner).unpause(family._id)).status).toBe(500);
    expect((await Class.findById(family._id).lean())?.paused).toBe(true);
    vi.restoreAllMocks();
  });

  it("leaves another family alone", async () => {
    const owner = await createOwner();
    const mine = await setUp(1);
    const theirs = await setUp(2);
    const { session, device } = await knownDevice(theirs.code, theirs.otter.id, "frog map tent");
    await createSentence(theirs.otter, { show: "theirs" });

    expect((await as(owner).pause((await createSentence(mine.otter, { show: "mine" }))._id)).status).toBe(200);

    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(200);
    expect((await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: theirs.otter.id })).status).toBe(200);
    expect(showsIn(await as(owner).queue())).toEqual(["theirs"]);
  });
});

describe("unpausing a family", () => {
  it("brings the sentences back as they were, and kids come back with a badge, never by a tap", async () => {
    const owner = await createOwner();
    const { family, otter, code } = await setUp();
    const { device } = await knownDevice(code, otter.id, "frog map tent");
    const sentence = await createSentence(otter, { show: "waiting" });
    await worrying(sentence);
    const before = await Sentence.collection.findOne({ _id: sentence._id });
    await as(owner).pause(sentence._id);

    const res = await as(owner).unpause(family._id);

    expect(res.status).toBe(200);
    expect(res.body.paused).toEqual([]);
    expect(res.body.queue.map((each: { show: string }) => each.show)).toEqual(["waiting"]);
    expect((await as(owner).count()).body).toEqual({ checkIn: 1, waiting: 1 });
    expect(await Sentence.collection.findOne({ _id: sentence._id })).toEqual(before);
    // No device gets the kid in by a tap, and none shows their name
    expect((await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: otter.id })).status).toBe(401);
    expect((await request(app).get("/auth/device").set("Cookie", device)).body).toEqual({ kids: [] });
    expect((await Profile.findOne({ id: otter.id }).lean())?.devices).toEqual([]);
    // The badge works again, and so does writing
    const back = await signIn(code, otter.id, "frog map tent");
    expect(back.status).toBe(200);
    const saved = await request(app).post("/MyPage").set("Cookie", cookieOf(back, "session")!).send({ from: otter.id, title: "day2", show: "Rain drummed." });
    expect(saved.status).toBeLessThan(300);
  });

  it("signs the kids out first when a pause had only set its mark, so no device taps in after", async () => {
    const owner = await createOwner();
    const { family, otter, code } = await setUp();
    const { session, device } = await knownDevice(code, otter.id, "frog map tent");
    // A pause that failed halfway: the mark, and nothing else
    await Class.updateOne({ _id: family._id }, { $set: { paused: true } });

    expect((await as(owner).unpause(family._id)).status).toBe(200);

    expect((await Class.findById(family._id).lean())?.paused).toBe(false);
    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(401);
    expect((await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: otter.id })).status).toBe(401);
  });

  it("leaves a family that isn't paused alone: its kids stay signed in", async () => {
    const owner = await createOwner();
    const { family, otter, code } = await setUp();
    const { session, device } = await knownDevice(code, otter.id, "frog map tent");

    expect((await as(owner).unpause(family._id)).status).toBe(200);

    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(200);
    expect((await request(app).post("/auth/tap").set("Cookie", device).send({ kidId: otter.id })).status).toBe(200);
  });

  it("shows no name on an old device when the family is paused a second time", async () => {
    const owner = await createOwner();
    const { family, otter, code } = await setUp();
    const { device } = await knownDevice(code, otter.id, "frog map tent");
    const sentence = await createSentence(otter);
    await as(owner).pause(sentence._id);
    await as(owner).unpause(family._id);

    expect((await as(owner).pause(sentence._id)).status).toBe(200);

    expect((await request(app).get("/auth/device").set("Cookie", device)).body).toEqual({ kids: [] });
  });
});

describe("the paused families list", () => {
  it("counts no hidden sentences for a family with none, and lists families oldest first", async () => {
    const owner = await createOwner();
    const one = await setUp(1);
    const two = await setUp(2);
    const first = await createSentence(one.otter, { show: "one" });
    const second = await createSentence(two.otter, { show: "two" });
    await as(owner).pause(second._id);
    await as(owner).pause(first._id);
    await Sentence.deleteOne({ _id: second._id });

    const res = await as(owner).paused();

    expect(res.body.map((each: { kids: string[]; hidden: number; checkIn: number }) => [each.hidden, each.checkIn])).toEqual([[1, 0], [0, 0]]);
    expect(res.body[0]._id).toBe(String(one.family._id));
    expect(fieldsOf(res.body[0])).toEqual(["_id", "checkIn", "hidden", "kids", "tag"]);
  });
});
