import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../app.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { BEING_REMOVED } from "../controllers/classes.js";
import { carryOutKid, claimDueKid, finishRemovals, LAST_SWEEP_AFTER_MS, REMOVAL_CLAIM_MS, sweepStandIn } from "../controllers/removeKid.js";
import Class from "../models/class.js";
import { HostedUsage, kidHash } from "../models/hostedUsage.js";
import Profile from "../models/profile.js";
import { REMOVED_KID_ID, removedKid } from "../models/removedKid.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { hashShow, ReviewLine } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { dayKeyOf, Sentence } from "../models/sentences.js";
import { createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// Task 18b: carrying out a kid's removal (controllers/removeKid.ts).
// Nothing calls it yet but these tests.

const NOW = new Date("2026-12-20T12:00:00Z");
const DUE = new Date("2026-12-20T11:00:00Z");
const LATER = new Date(NOW.getTime() + LAST_SWEEP_AFTER_MS + 1000);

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
const due = (kid: { _id: unknown }) => Profile.updateOne({ _id: kid._id }, { $set: { removeAt: DUE } });
const worrying = (sentence: { _id: unknown; show: string }) =>
  ReviewSuggestion.create({ sentence: sentence._id as never, show: sentence.show, verdict: "unsure", reasons: ["worrying"], decidedBy: "rules" });
const fine = (sentence: { _id: unknown; show: string }) =>
  ReviewSuggestion.create({ sentence: sentence._id as never, show: sentence.show, verdict: "approve", reasons: [], decidedBy: "rules" });
const lineFor = (sentence: { _id: unknown; show: string }, show = sentence.show) =>
  ReviewLine.create({ sentence: sentence._id as never, showHash: hashShow(show) });
const signIn = (code: string, kidId: string, secret: string) => request(app).post("/auth/kid").send({ code, kidId, secret });
const sessionOf = (res: request.Response) => res.get("Set-Cookie")?.find((c) => c.startsWith("session="))?.split(";")[0];

// Every stored document, as text, to search for anything of a kid's
const everything = async () => {
  const all: Record<string, unknown[]> = {};
  for (const collection of await mongoose.connection.db!.collections()) {
    all[collection.collectionName] = await collection.find().toArray();
  }
  return all;
};
// The collections that still hold `text`
const holding = async (text: string) =>
  Object.entries(await everything())
    .filter(([, docs]) => JSON.stringify(docs).includes(text))
    .map(([name]) => name);

// A kid with one of everything: an approved sentence another kid liked, a
// waiting one held as worrying (with records about its older words too), a
// plain waiting one, one sent back, a like on another family's sentence, a
// device, a live number, and hosted-helper use
const fullKid = async () => {
  const mine = await setUp(1);
  const others = await setUp(2);
  const kid = mine.otter;
  const approved = await createSentence(kid, { show: "otter approved words", approved: true, title: "day1", dayKey: dayKeyOf(kid.id, "day1"), likedBy: [mine.fox._id, others.otter._id] });
  const held = await createSentence(kid, { show: "otter worrying words", title: "day2", dayKey: dayKeyOf(kid.id, "day2"), reviewedShow: "otter worrying words" });
  const plain = await createSentence(kid, { show: "otter plain waiting words", title: "day3", dayKey: dayKeyOf(kid.id, "day3") });
  const sentBack = await createSentence(kid, { show: "otter sent back words", toRedo: true, title: "day4", dayKey: dayKeyOf(kid.id, "day4") });
  await worrying(held);
  await lineFor(held);
  await ReviewSuggestion.create({ sentence: held._id, show: "otter older words", verdict: "redo", reasons: [], decidedBy: "rules" });
  await lineFor(held, "otter older words");
  await ReviewDecision.create({ sentence: held._id, show: "otter older words", status: "redo", tip: null, decidedAt: DUE });
  for (const sentence of [approved, plain, sentBack]) {
    await fine(sentence);
    await lineFor(sentence);
  }
  await ReviewDecision.create({ sentence: approved._id, show: approved.show, status: "approve", tip: "great", decidedAt: DUE });
  // What the kid liked, in the other family
  const liked = await createSentence(others.otter, { show: "another family's words", approved: true, likedBy: [kid._id, others.fox._id] });
  await HostedUsage.create({ at: NOW, about: "writing", kid: kidHash(kid.id) });
  await HostedUsage.create({ at: NOW, about: "writing", kid: kidHash(mine.fox.id) });
  await Class.updateOne({ _id: mine.family._id }, { $set: { number: { hash: "h", until: new Date(NOW.getTime() + 60000), kind: "ours", kidIds: [kid.id], tries: 0 }, startCodes: [{ hash: "s", until: new Date(NOW.getTime() + 60000), kind: "ours", kidIds: [kid.id] }] } });
  const session = sessionOf(await signIn(mine.code, kid.id, "frog map tent"))!;
  await request(app).post("/auth/device").set("Cookie", session).send({});
  await due(kid);
  return { mine, others, kid, approved, held, plain, sentBack, liked, session };
};

const remove = async (now = NOW) => {
  const kid = await claimDueKid(now);
  if (kid) await carryOutKid(kid, () => now);
  return kid;
};

beforeEach(() => {
  vi.stubEnv("FEATURES", "classCodes");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("taking up a removal", () => {
  it("takes a kid whose date has passed, once, and again only after 15 minutes", async () => {
    const { otter, fox } = await setUp();
    await due(otter);
    await Profile.updateOne({ _id: fox._id }, { $set: { removeAt: new Date(NOW.getTime() + 1000) } });

    const [first, second] = await Promise.all([claimDueKid(NOW), claimDueKid(NOW)]);
    const soon = await claimDueKid(new Date(NOW.getTime() + REMOVAL_CLAIM_MS - 1000));
    const stale = await claimDueKid(new Date(NOW.getTime() + REMOVAL_CLAIM_MS + 1000));

    expect([first, second].filter(Boolean)).toHaveLength(1);
    expect((first ?? second)?.id).toBe(otter.id);
    // (Fox's date hasn't passed at NOW; by `soon` it has, so it is taken then)
    expect(soon?.id).toBe(fox.id);
    expect(stale?.id).toBe(otter.id);
  });

  it("never takes a Google student, a grown-up, a kid in no family or the stand-in, whatever date they hold", async () => {
    const { family } = await setUp();
    await createUser({ removeAt: DUE, classId: family._id });
    await createUser({ id: "google-parent-9", email: "p9@example.com", role: "grownUp", removeAt: DUE, classId: family._id });
    await Profile.create({ id: "kid-no-family", firstName: "Lone Kid", role: "kid", removeAt: DUE });
    await Profile.updateOne({ _id: (await removedKid())._id }, { $set: { removeAt: DUE } });
    const before = await Profile.countDocuments();

    expect(await remove()).toBeNull();

    expect(await Profile.countDocuments()).toBe(before);
    expect(await Profile.countDocuments({ removingSince: { $exists: true } })).toBe(0);
  });
});

describe("the carry-out, called for someone it must not touch", () => {
  it("leaves a Google student, a grown-up, a kid nobody is removing and a kid under another run's claim exactly as they are", async () => {
    const { family, otter, fox } = await setUp();
    const student = await createUser({ classId: family._id, removeAt: DUE, removingSince: NOW });
    const grownUp = await createUser({ id: "google-parent-9", email: "p9@example.com", role: "grownUp", classId: family._id, removeAt: DUE, removingSince: NOW });
    await Profile.updateOne({ _id: fox._id }, { $set: { removeAt: DUE, removingSince: new Date(NOW.getTime() + 5000) } });
    for (const who of [student, grownUp, otter, fox]) await createSentence(who, { show: `words of ${who.id}`, approved: true, title: who.id });
    const before = JSON.stringify(await everything());

    for (const who of [student, grownUp, otter, fox]) {
      await carryOutKid({ _id: who._id, id: who.id, classId: family._id, claimedAt: NOW }, () => NOW);
    }
    // ... nor under a family that isn't theirs
    await carryOutKid({ _id: otter._id, id: otter.id, classId: new mongoose.Types.ObjectId(), claimedAt: NOW }, () => NOW);

    expect(JSON.stringify(await everything())).toBe(before);
  });
});

describe("carrying out a kid's removal", () => {
  it("ends their sign-ins, deletes everything of theirs, frees one place, and keeps only the worrying sentence under the stand-in", async () => {
    const { mine, others, kid, approved, held, plain, sentBack, liked, session } = await fullKid();
    const otherFamilyBefore = JSON.stringify({
      profiles: await Profile.find({ classId: others.family._id }).select("+secret").lean(),
      family: await Class.findById(others.family._id).lean(),
    });
    const foxBefore = JSON.stringify(await Profile.findById(mine.fox._id).select("+secret").lean());
    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(200);

    await remove();
    await finishRemovals(LATER);

    // Signed out, gone, and no way back in
    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(401);
    expect((await signIn(mine.code, kid.id, "frog map tent")).status).toBe(401);
    expect(await Profile.findById(kid._id)).toBeNull();
    const family = await Class.findById(mine.family._id).lean();
    expect(family?.kidCount).toBe(1);
    expect(family?.number).toBeUndefined();
    expect(family?.startCodes ?? []).toEqual([]);
    expect(family?.toFinish ?? []).toEqual([]);

    // The worrying sentence alone stays, under the stand-in, as it was
    const standIn = await removedKid();
    const left = await Sentence.find({ _id: { $in: [approved._id, held._id, plain._id, sentBack._id] } }).select("+reviewedShow").lean();
    expect(left.map((s) => s.show)).toEqual(["otter worrying words"]);
    expect(String(left[0]!.author)).toBe(String(standIn._id));
    expect(left[0]!.GID).toBe(REMOVED_KID_ID);
    expect("dayKey" in left[0]!).toBe(false);
    expect(left[0]!.approved).toBe(false);
    expect(left[0]!.toRedo).toBe(false);
    expect(left[0]!.reviewedShow).toBe("otter worrying words");
    expect(new Date(left[0]!.createdAt).getTime()).toBe(held.createdAt.getTime());
    // ... with the reviewer's records for its words now, and no older ones
    expect((await ReviewSuggestion.find({ sentence: held._id }).lean()).map((s) => s.show)).toEqual(["otter worrying words"]);
    expect((await ReviewLine.find({ sentence: held._id }).lean()).map((l) => l.showHash)).toEqual([hashShow("otter worrying words")]);
    expect(await ReviewDecision.countDocuments()).toBe(0);
    for (const gone of [approved, plain, sentBack]) {
      expect(await ReviewSuggestion.countDocuments({ sentence: gone._id })).toBe(0);
      expect(await ReviewLine.countDocuments({ sentence: gone._id })).toBe(0);
    }

    // Nothing else of theirs anywhere: not their ids, not their name's
    // profile, not their other words
    expect(await holding(kid.id)).toEqual([]);
    expect(await holding(String(kid._id))).toEqual([]);
    expect(await holding(kidHash(kid.id))).toEqual([]);
    for (const words of ["otter approved words", "otter plain waiting words", "otter sent back words", "otter older words"]) {
      expect(await holding(words)).toEqual([]);
    }

    // Everyone else is as they were, but for the like the kid gave
    expect((await Sentence.findById(liked._id))?.likedBy.map(String)).toEqual([String(others.fox._id)]);
    expect(
      JSON.stringify({
        profiles: await Profile.find({ classId: others.family._id }).select("+secret").lean(),
        family: await Class.findById(others.family._id).lean(),
      })
    ).toBe(otherFamilyBefore);
    expect(JSON.stringify(await Profile.findById(mine.fox._id).select("+secret").lean())).toBe(foxBefore);
    expect(await HostedUsage.countDocuments({ kid: kidHash(mine.fox.id) })).toBe(1);
    expect((await signIn(mine.code, mine.fox.id, "sun jet pond")).status).toBe(200);
  });

  it("leaves every page working, and the kept sentence in a teacher's queue under Removed kid", async () => {
    const admin = await createAdmin();
    await fullKid();

    await remove();

    const queue = await request(app).get("/Admin").set("Cookie", sessionCookie(admin));
    expect(queue.status).toBe(200);
    expect(showsIn(queue)).toEqual(["otter worrying words"]);
    expect(queue.body[0].author.firstName).toBe("Removed kid");
    expect((await request(app).get("/Admin/count").set("Cookie", sessionCookie(admin))).body).toEqual({ checkIn: 1, waiting: 1 });
    const gallery = await request(app).get("/Collections");
    expect(gallery.status).toBe(200);
    expect(showsIn(gallery)).toEqual(["another family's words"]);
    const decisions = await request(app).get("/Admin/decisions").set("Cookie", sessionCookie(admin));
    expect(decisions.status).toBe(200);
    expect(showsIn(decisions)).toEqual(["another family's words"]);
  });

  it("keeps a sentence the review line holds as worrying too", async () => {
    const { otter } = await setUp();
    const held = await createSentence(otter, { show: "held by the line" });
    await ReviewLine.create({ sentence: held._id, showHash: hashShow(held.show), state: "decided", decided: { step: "teacher", because: "worry" } });
    await due(otter);

    await remove();

    expect((await Sentence.findById(held._id))?.GID).toBe(REMOVED_KID_ID);
    expect(await ReviewLine.countDocuments({ sentence: held._id })).toBe(1);
  });

  // The owner's choice A in tasks/review-small-fixes-plan.md (PR 3)
  it("keeps a waiting sentence the word check holds as an explicit worry, before any model has read it", async () => {
    const { otter } = await setUp();
    const waitingInLine = await createSentence(otter, { show: "I want to kill myself." });
    await ReviewLine.create({ sentence: waitingInLine._id, showHash: hashShow(waitingInLine.show), state: "waiting" });
    const notInLine = await createSentence(otter, { show: "My dad hits me when he is mad.", title: "day2" });
    // Sensitive words alone wait for the models, so they aren't kept yet
    const sensitive = await createSentence(otter, { show: "I saw a gun under dads bed.", title: "day3" });
    const fine = await createSentence(otter, { show: "The snow fell softly on the hill.", title: "day4" });
    await due(otter);

    await remove();

    expect((await Sentence.findById(waitingInLine._id))?.GID).toBe(REMOVED_KID_ID);
    expect((await Sentence.findById(notInLine._id))?.GID).toBe(REMOVED_KID_ID);
    expect(await Sentence.findById(sensitive._id)).toBeNull();
    expect(await Sentence.findById(fine._id)).toBeNull();
  });

  it("doesn't keep a worry about words the kid has since changed, or a sentence already decided", async () => {
    const { otter } = await setUp();
    const changed = await createSentence(otter, { show: "new calm words" });
    await ReviewSuggestion.create({ sentence: changed._id, show: "old worrying words", verdict: "unsure", reasons: ["worrying"], decidedBy: "rules" });
    const decided = await createSentence(otter, { show: "worrying but sent back", toRedo: true, title: "day2" });
    await worrying(decided);
    await due(otter);

    await remove();

    expect(await Sentence.countDocuments()).toBe(0);
    expect(await ReviewSuggestion.countDocuments()).toBe(0);
  });

  it("keeps nothing of a test kid's: their worrying sentence is deleted too", async () => {
    const { otter } = await setUp(1, TEST_ACCOUNT_PREFIX);
    const held = await createSentence(otter, { show: "a test kid's worrying words" });
    await worrying(held);
    await due(otter);

    await remove();

    expect(await Sentence.countDocuments()).toBe(0);
    expect(await ReviewSuggestion.countDocuments()).toBe(0);
    expect(await Profile.countDocuments({ id: REMOVED_KID_ID })).toBe(0);
  });

  it("doesn't keep words the kid changed between the read and the move: the next pass judges the new words", async () => {
    const { otter } = await setUp();
    const held = await createSentence(otter, { show: "worrying words" });
    await worrying(held);
    await due(otter);
    const updateOne = Sentence.collection.updateOne.bind(Sentence.collection);
    let once = false;
    vi.spyOn(Sentence.collection, "updateOne").mockImplementation((async (...args: Parameters<typeof updateOne>) => {
      if (!once) {
        once = true;
        await Sentence.updateOne({ _id: held._id }, { $set: { show: "new calm words" } });
      }
      return updateOne(...args);
    }) as typeof updateOne);

    await remove();

    expect(once).toBe(true);
    expect(await Sentence.countDocuments()).toBe(0);
    expect(await ReviewSuggestion.countDocuments()).toBe(0);
    expect(await Profile.countDocuments({ id: REMOVED_KID_ID })).toBe(1);
  });

  it("keeps a worrying sentence a teacher's decision was taken back on between the two reads", async () => {
    const { otter } = await setUp();
    const held = await createSentence(otter, { show: "approved, then taken back", approved: true });
    await worrying(held);
    await due(otter);
    // Read as approved; back to waiting before the delete
    const deleteMany = Sentence.deleteMany.bind(Sentence);
    let once = false;
    vi.spyOn(Sentence, "deleteMany").mockImplementation(((...args: Parameters<typeof deleteMany>) => {
      if (!once) {
        once = true;
        return (async () => {
          await Sentence.updateOne({ _id: held._id }, { $set: { approved: false } });
          return deleteMany(...args);
        })();
      }
      return deleteMany(...args);
    }) as typeof deleteMany);

    await remove();

    expect(once).toBe(true);
    const kept = await Sentence.findById(held._id);
    expect(kept?.GID).toBe(REMOVED_KID_ID);
    expect(await ReviewSuggestion.countDocuments({ sentence: held._id })).toBe(1);
  });

  it("doesn't move a sentence that was decided between the read and the move", async () => {
    const { otter } = await setUp();
    const held = await createSentence(otter, { show: "worrying, then approved" });
    await worrying(held);
    await due(otter);
    // Approved just as the carry-out is about to move it
    const updateOne = Sentence.collection.updateOne.bind(Sentence.collection);
    let once = false;
    vi.spyOn(Sentence.collection, "updateOne").mockImplementation((async (...args: Parameters<typeof updateOne>) => {
      if (!once) {
        once = true;
        await Sentence.updateOne({ _id: held._id }, { $set: { approved: true } });
      }
      return updateOne(...args);
    }) as typeof updateOne);

    await remove();

    expect(once).toBe(true);
    expect(await Sentence.countDocuments()).toBe(0);
    expect(await ReviewSuggestion.countDocuments()).toBe(0);
  });
});

describe("a removal that runs twice, or stops and runs again", () => {
  const finalState = async () => ({
    profiles: (await Profile.find().sort({ id: 1 }).lean()).map((p) => p.id),
    sentences: (await Sentence.find().sort({ show: 1 }).lean()).map((s) => `${s.GID} ${s.show}`),
    suggestions: await ReviewSuggestion.countDocuments(),
    lines: await ReviewLine.countDocuments(),
    decisions: await ReviewDecision.countDocuments(),
    usage: await HostedUsage.countDocuments(),
    families: (await Class.find().sort({ code: 1 }).lean()).map((f) => `${f.code} ${f.kidCount} ${(f.toFinish ?? []).length}`),
  });

  it("ends the same when the whole carry-out runs twice", async () => {
    const { kid, mine } = await fullKid();
    const claimed = { _id: kid._id, id: kid.id, classId: mine.family._id, claimedAt: NOW };
    await remove();
    await finishRemovals(LATER);
    const once = await finalState();

    await carryOutKid(claimed, () => NOW);
    await carryOutKid(claimed, () => NOW);
    await finishRemovals(LATER);
    await finishRemovals(LATER);

    expect(await finalState()).toEqual(once);
    expect(once.families).toEqual(["BCDF2342 1 0", "BCDF2343 2 0"]);
  });

  // Each of these makes the carry-out fail at one point, then lets a later
  // run take it up again
  it.each([
    ["before the place is freed", () => vi.spyOn(Profile, "countDocuments").mockImplementationOnce(() => { throw new Error("stop"); })],
    ["after the place is freed", () => vi.spyOn(Sentence, "find").mockImplementationOnce(() => { throw new Error("stop"); })],
    ["with the sentences gone, before the profile", () => vi.spyOn(HostedUsage, "deleteMany").mockImplementationOnce(() => { throw new Error("stop"); })],
    ["at the profile's delete", () => vi.spyOn(Profile, "deleteOne").mockImplementationOnce(() => { throw new Error("stop"); })],
  ])("ends the same when it stops %s", async (_where, stop) => {
    // What a run that never stops leaves
    await fullKid();
    await remove();
    await finishRemovals(LATER);
    const whole = await finalState();
    for (const collection of await mongoose.connection.db!.collections()) await collection.deleteMany({});

    const { kid, mine, session } = await fullKid();
    stop();
    await expect(remove()).rejects.toThrow("stop");
    vi.restoreAllMocks();
    // Already signed out everywhere, though the profile is still there
    const stopped = await Profile.findById(kid._id).select("+secret").lean();
    expect(stopped).not.toBeNull();
    expect(stopped?.secret).toBeUndefined();
    expect(stopped?.devices).toEqual([]);
    expect((await request(app).get("/MyPage").set("Cookie", session)).status).toBe(401);
    expect((await signIn(mine.code, kid.id, "frog map tent")).status).toBe(401);
    // Not taken up again at once; pages work meanwhile
    expect(await claimDueKid(new Date(NOW.getTime() + 1000))).toBeNull();
    const admin = await createAdmin();
    expect((await request(app).get("/Admin").set("Cookie", sessionCookie(admin))).status).toBe(200);
    expect((await request(app).get("/Collections")).status).toBe(200);

    const again = new Date(NOW.getTime() + REMOVAL_CLAIM_MS + 1000);
    expect((await remove(again))?.id).toBe(kid.id);
    await finishRemovals(new Date(again.getTime() + LAST_SWEEP_AFTER_MS + 1000));

    expect({ ...(await finalState()), profiles: whole.profiles }).toEqual(whole);
    expect(await Profile.findById(kid._id)).toBeNull();
  });

  it("is finished by the last sweep when it stops once the profile is gone", async () => {
    const { kid, mine } = await fullKid();
    // The profile's delete succeeds; the sweep after it fails
    const find = Sentence.find.bind(Sentence);
    let calls = 0;
    vi.spyOn(Sentence, "find").mockImplementation(((...args: Parameters<typeof find>) => {
      // (Two reads in each sweep of the kid's sentences: the second sweep
      // starts at the third. The worry-mark reads, reviewer/worryMark.ts,
      // don't count.)
      if (!(args[0] && "teacherMark.kind" in args[0])) calls++;
      if (calls === 3) throw new Error("stop");
      return find(...args);
    }) as typeof find);
    await expect(remove()).rejects.toThrow("stop");
    vi.restoreAllMocks();
    expect(await Profile.findById(kid._id)).toBeNull();
    // A sentence that landed late, with no author now
    const late = await createSentence({ _id: kid._id, id: kid.id }, { show: "saved just too late", title: "day9" });
    await fine(late);
    expect((await Class.findById(mine.family._id).lean())?.toFinish).toHaveLength(1);
    // Nothing takes the removal up again: the profile is gone
    expect(await claimDueKid(new Date(NOW.getTime() + REMOVAL_CLAIM_MS + 1000))).toBeNull();

    expect(await finishRemovals(new Date(NOW.getTime() + 1000))).toBe(0);
    expect(await finishRemovals(LATER)).toBe(1);

    expect(await holding(kid.id)).toEqual([]);
    expect(await holding(String(kid._id))).toEqual([]);
    expect(await holding("saved just too late")).toEqual([]);
    expect((await Class.findById(mine.family._id).lean())?.toFinish ?? []).toEqual([]);
    expect((await Class.findById(mine.family._id).lean())?.kidCount).toBe(1);
  });
});

describe("the last sweep's wait", () => {
  it("counts from when the profile went, not from when the place was freed", async () => {
    const { kid, mine } = await fullKid();
    vi.spyOn(HostedUsage, "deleteMany").mockImplementationOnce(() => {
      throw new Error("stop");
    });
    await expect(remove()).rejects.toThrow("stop");
    vi.restoreAllMocks();
    // Taken up again 15 minutes later: the profile goes then
    const again = new Date(NOW.getTime() + REMOVAL_CLAIM_MS + 1000);
    await remove(again);

    expect(await finishRemovals(again)).toBe(0);
    expect((await Class.findById(mine.family._id).lean())?.toFinish).toHaveLength(1);
    expect(await finishRemovals(new Date(again.getTime() + LAST_SWEEP_AFTER_MS + 1000))).toBe(1);
    expect(await holding(kid.id)).toEqual([]);
  });

  it("an older run stops at the profile's delete once a newer run has taken the removal up, and the place is freed once", async () => {
    const { kid, mine } = await fullKid();
    const older = (await claimDueKid(NOW))!;
    const newer = (await claimDueKid(new Date(NOW.getTime() + REMOVAL_CLAIM_MS + 1000)))!;
    expect(newer.id).toBe(kid.id);

    await carryOutKid(older, () => NOW);
    expect(await Profile.findById(kid._id)).not.toBeNull();
    await carryOutKid(newer, () => NOW);
    await carryOutKid(older, () => NOW);
    await finishRemovals(LATER);

    expect(await Profile.findById(kid._id)).toBeNull();
    expect((await Class.findById(mine.family._id).lean())?.kidCount).toBe(1);
    expect((await Class.findById(mine.family._id).lean())?.toFinish ?? []).toEqual([]);
  });
});

describe("what lands late", () => {
  it("a save, a like and a reviewer's record that land after the profile is gone are swept on the next run", async () => {
    const { kid, others, approved } = await fullKid();
    await remove();
    const late = await createSentence({ _id: kid._id, id: kid.id }, { show: "a late save", title: "day9" });
    await lineFor(late);
    const liked = await createSentence(others.fox, { show: "liked late", approved: true, likedBy: [kid._id] });
    // The reviewer was reading a sentence as it was deleted, and saves after
    await ReviewSuggestion.create({ sentence: approved._id, show: "otter approved words", verdict: "approve", reasons: [], decidedBy: "rules" });
    await HostedUsage.create({ at: NOW, about: "writing", kid: kidHash(kid.id) });

    await finishRemovals(LATER);

    expect(await Sentence.findById(late._id)).toBeNull();
    expect((await Sentence.findById(liked._id))?.likedBy).toEqual([]);
    expect(await holding(kid.id)).toEqual([]);
    expect(await holding(String(kid._id))).toEqual([]);
    expect(await holding("otter approved words")).toEqual([]);
    expect(await holding(kidHash(kid.id))).toEqual([]);
  });

  it("never drops a kid from the list while a sentence of theirs is left: one decided during the last sweep goes on the next", async () => {
    const { mine, kid } = await fullKid();
    await remove();
    const late = await createSentence(kid, { show: "late worrying words" });
    await worrying(late);
    const updateOne = Sentence.collection.updateOne.bind(Sentence.collection);
    vi.spyOn(Sentence.collection, "updateOne").mockImplementationOnce((async (...args: Parameters<typeof updateOne>) => {
      await Sentence.updateOne({ _id: late._id }, { $set: { approved: true } });
      return updateOne(...args);
    }) as typeof updateOne);

    expect(await finishRemovals(LATER)).toBe(0);
    expect((await Class.findById(mine.family._id).lean())?.toFinish).toHaveLength(1);

    expect(await finishRemovals(LATER)).toBe(1);
    expect(await Sentence.findById(late._id)).toBeNull();
    expect((await request(app).get("/Collections")).status).toBe(200);
  });

  it("leaves a kid whose removal is still under way to the removal itself", async () => {
    const { kid, mine } = await fullKid();
    vi.spyOn(Profile, "deleteOne").mockImplementationOnce(() => {
      throw new Error("stop");
    });
    await expect(remove()).rejects.toThrow("stop");

    expect(await finishRemovals(LATER)).toBe(0);

    expect(await Profile.findById(kid._id)).not.toBeNull();
    expect((await Class.findById(mine.family._id).lean())?.toFinish).toHaveLength(1);
  });
});

describe("the count of kids", () => {
  it("is counted first for a family from before counts", async () => {
    const { family, otter } = await setUp();
    await Class.updateOne({ _id: family._id }, { $unset: { kidCount: 1 } });
    await due(otter);

    await remove();

    expect((await Class.findById(family._id).lean())?.kidCount).toBe(1);
  });

  it("never drops below 0, and the kid still goes", async () => {
    const { family, otter } = await setUp();
    await Class.updateOne({ _id: family._id }, { $set: { kidCount: 0 } });
    await due(otter);

    await remove();
    await finishRemovals(LATER);

    expect((await Class.findById(family._id).lean())?.kidCount).toBe(0);
    expect(await Profile.findById(otter._id)).toBeNull();
    expect((await Class.findById(family._id).lean())?.toFinish ?? []).toEqual([]);
  });

  it("stays exact when a kid is added while one is removed", async () => {
    const { parent, family, otter } = await setUp();
    await due(otter);

    const [, added] = await Promise.all([remove(), request(app).post(`/Family/${family._id}/kids`).set("Cookie", sessionCookie(parent)).send({})]);

    expect(added.status).toBe(201);
    expect((await Class.findById(family._id).lean())?.kidCount).toBe(2);
    expect(await Profile.countDocuments({ classId: family._id })).toBe(2);
  });
});

describe("a kid whose removal is under way", () => {
  it("can't be given new words, a new name, a number or anything else from My kids", async () => {
    const { parent, family, otter, fox } = await setUp();
    await due(otter);
    await claimDueKid(NOW);
    const my = (method: "get" | "post" | "put" | "delete", path: string, body: object = {}) =>
      request(app)[method](path).set("Cookie", sessionCookie(parent)).send(body);

    for (const res of [
      await my("get", `/Family/kids/${otter.id}/secret`),
      await my("post", `/Family/kids/${otter.id}/secret`),
      await my("post", `/Family/kids/${otter.id}/name`),
      await my("put", `/Family/kids/${otter.id}/private`, { private: true }),
      await my("delete", `/Family/kids/${otter.id}/devices`),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: BEING_REMOVED });
    }
    const number = await my("post", `/Family/${family._id}/number`, { kind: "once", kidIds: [otter.id] });
    expect(number.status).toBe(404);
    expect((await Class.findById(family._id).lean())?.number).toBeUndefined();
    // The other kid is as before, and the page still lists both
    expect((await my("get", `/Family/kids/${fox.id}/secret`)).body).toEqual({ secret: "sun jet pond" });
    expect((await my("post", `/Family/${family._id}/number`, { kind: "once", kidIds: [fox.id] })).status).toBe(201);
    expect((await my("get", "/Family")).body[0].kids).toHaveLength(2);
  });
});

describe("the stand-in's sweep", () => {
  it("deletes a stand-in sentence that is no longer waiting, with its records, and leaves a waiting one", async () => {
    const standIn = await removedKid();
    const user = await createUser();
    const waiting = await createSentence(standIn, { show: "still waiting" });
    const marked = await createSentence(standIn, { show: "decided, delete stopped halfway", toRedo: true, title: "day2" });
    const stray = await createSentence(standIn, { show: "approved somehow", approved: true, title: "day3" });
    const ordinary = await createSentence(user, { show: "an ordinary sent-back sentence", toRedo: true });
    for (const sentence of [waiting, marked, stray, ordinary]) await worrying(sentence);

    expect(await sweepStandIn()).toBe(2);
    expect(await sweepStandIn()).toBe(0);

    expect((await Sentence.find().sort({ show: 1 }).lean()).map((s) => s.show)).toEqual(["an ordinary sent-back sentence", "still waiting"]);
    expect(await ReviewSuggestion.countDocuments()).toBe(2);
  });
});
