import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import type { Types } from "mongoose";
import app from "../app.js";
import { REVIEW_STALE, UNDO_STALE, User } from "../contract/api.js";
import Profile from "../models/profile.js";
import { REMOVED_KID_ID, removedKid } from "../models/removedKid.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { hashShow, ReviewLine } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { Sentence } from "../models/sentences.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// The stand-in author, "Removed kid" (models/removedKid.ts): a removed kid's
// worrying sentence waits under it until the owner has decided it.

const WORDS = "A worrying thing a removed kid wrote.";

// A sentence under the stand-in, as the carry-out will leave one: waiting,
// with the reviewer's records for its words
const kept = async (overrides: object = {}) => {
  const standIn = await removedKid();
  const sentence = await createSentence(standIn, { show: WORDS, ...overrides });
  await ReviewSuggestion.create({ sentence: sentence._id, show: WORDS, verdict: "unsure", decidedBy: "rules", reasons: ["worrying"] });
  await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(WORDS) });
  // (An older decision, from before the kid changed the words)
  await ReviewDecision.create({ sentence: sentence._id, show: "older words", status: "redo", tip: null, decidedAt: new Date(0) });
  return sentence;
};

const recordsOf = async (sentence: { _id: Types.ObjectId }) =>
  (await ReviewSuggestion.countDocuments({ sentence: sentence._id })) +
  (await ReviewDecision.countDocuments({ sentence: sentence._id })) +
  (await ReviewLine.countDocuments({ sentence: sentence._id }));

const decide = (who: { id: string }, status: string, sentence: { _id: unknown; createdAt: Date }) =>
  request(app).patch("/Admin").set("Cookie", sessionCookie(who)).send({ status, sentence: asReviewed(sentence) });

afterEach(() => vi.restoreAllMocks());

describe("the stand-in's profile", () => {
  it("is made once, fits a user, and can't be a family's kid or sign in", async () => {
    await Profile.init(); // the index that keeps ids apart is built
    const [first, second] = await Promise.all([removedKid(), removedKid()]);
    const again = await removedKid();

    expect(await Profile.countDocuments({ id: REMOVED_KID_ID })).toBe(1);
    expect(String(first._id)).toBe(String(second._id));
    expect(String(again._id)).toBe(String(first._id));
    expect(User.safeParse(first.toObject()).success).toBe(true);
    const stored = await Profile.findOne({ id: REMOVED_KID_ID }).select("+secret");
    expect(stored?.firstName).toBe("Removed kid");
    expect(stored?.role).toBe("kid");
    expect(stored?.classId).toBeUndefined();
    expect(stored?.secret).toBeUndefined();
    expect(stored?.isAdmin).toBe(false);

    // No door opens for it: a tap, and secret words with any family's code
    const tap = await request(app).post("/auth/tap").send({ kidId: REMOVED_KID_ID });
    expect(tap.status).toBeGreaterThanOrEqual(400);
    expect(String(tap.headers["set-cookie"] ?? "")).not.toContain("session=ey");
  });

  it("isn't made by anything until it's asked for", async () => {
    const admin = await createAdmin();
    await request(app).get("/Admin").set("Cookie", sessionCookie(admin));
    await request(app).get("/Collections");
    expect(await Profile.countDocuments({ id: REMOVED_KID_ID })).toBe(0);
  });
});

describe("a stand-in's sentence on the Teacher page", () => {
  it("waits in a teacher's queue under the name Removed kid, and counts as Check in", async () => {
    const admin = await createAdmin();
    await kept();

    const queue = await request(app).get("/Admin").set("Cookie", sessionCookie(admin));
    const counts = await request(app).get("/Admin/count").set("Cookie", sessionCookie(admin));

    expect(queue.status).toBe(200);
    expect(showsIn(queue)).toEqual([WORDS]);
    expect(queue.body[0].author.firstName).toBe("Removed kid");
    expect(queue.body[0].familyTag).toBeUndefined();
    expect(counts.body).toEqual({ checkIn: 1, waiting: 1 });
  });

  it.each(["approve", "redo"])("is deleted with its records when a teacher decides %s", async (status) => {
    const admin = await createAdmin();
    const user = await createUser();
    const other = await createSentence(user, { show: "another kid's sentence" });
    const sentence = await kept();

    const res = await decide(admin, status, sentence);

    expect(res.status).toBe(201);
    expect(showsIn(res)).toEqual(["another kid's sentence"]);
    expect(await Sentence.findById(sentence._id)).toBeNull();
    expect(await recordsOf(sentence)).toBe(0);
    expect(await Sentence.findById(other._id)).not.toBeNull();
    // Nothing to take back, and nothing in the gallery
    const decisions = await request(app).get("/Admin/decisions").set("Cookie", sessionCookie(admin));
    expect(decisions.body).toEqual([]);
    expect(showsIn(await request(app).get("/Collections"))).toEqual([]);
  });

  it("is off every page from the first write, even if the rest of the delete fails", async () => {
    const admin = await createAdmin();
    const sentence = await kept();
    vi.spyOn(ReviewSuggestion, "deleteMany").mockImplementation((() => {
      throw new Error("the database dropped");
    }) as unknown as typeof ReviewSuggestion.deleteMany);

    const res = await decide(admin, "approve", sentence);
    vi.restoreAllMocks();

    expect(res.status).toBe(500);
    // Still stored, marked decided (never approved), for the timed step to finish
    const left = await Sentence.findById(sentence._id);
    expect(left?.approved).toBe(false);
    expect(left?.toRedo).toBe(true);
    expect(showsIn(await request(app).get("/Admin").set("Cookie", sessionCookie(admin)))).toEqual([]);
    expect((await request(app).get("/Admin/decisions").set("Cookie", sessionCookie(admin))).body).toEqual([]);
    expect(showsIn(await request(app).get("/Collections"))).toEqual([]);
  });

  it("isn't deleted by a page that is out of date", async () => {
    const admin = await createAdmin();
    const sentence = await kept();

    const res = await decide(admin, "approve", { _id: sentence._id, createdAt: new Date(0) });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe(REVIEW_STALE);
    expect(await Sentence.findById(sentence._id)).not.toBeNull();
    expect(await recordsOf(sentence)).toBe(3);
  });

  it("can't be found by the test teacher", async () => {
    const testAdmin = await createAdmin({ id: "test-admin" });
    const sentence = await kept();

    const queue = await request(app).get("/Admin").set("Cookie", sessionCookie(testAdmin));
    const res = await decide(testAdmin, "approve", sentence);

    expect(showsIn(queue)).toEqual([]);
    expect(res.status).toBe(404);
    expect(await Sentence.findById(sentence._id)).not.toBeNull();
  });
});

describe("a stand-in's sentence that isn't waiting (it never should be)", () => {
  it("is left out of the gallery, likes and recent decisions, and can't be liked or taken back", async () => {
    const admin = await createAdmin();
    const user = await createUser();
    const approved = await kept({ approved: true, decidedAt: new Date() });
    const sentBack = await kept({ toRedo: true, title: "day2", decidedAt: new Date() });

    expect(showsIn(await request(app).get("/Collections"))).toEqual([]);
    const likes = await request(app).get("/Collections/likes").set("Cookie", sessionCookie(user));
    expect(likes.body).toEqual([]);
    const like = await request(app).put(`/Collections/${approved._id}/like`).set("Cookie", sessionCookie(user));
    expect(like.status).toBe(404);
    const decisions = await request(app).get("/Admin/decisions").set("Cookie", sessionCookie(admin));
    expect(decisions.body).toEqual([]);

    for (const [status, sentence] of [["approve", approved], ["redo", sentBack]] as const) {
      const res = await request(app)
        .patch("/Admin/undo")
        .set("Cookie", sessionCookie(admin))
        .send({ status, sentence: asReviewed(sentence) });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(UNDO_STALE);
    }
    expect((await Sentence.findById(approved._id))?.approved).toBe(true);
    expect((await Sentence.findById(approved._id))?.likedBy).toEqual([]);
  });
});

describe("an ordinary decision", () => {
  it("changes nothing when the sentence has moved to another author since it was read", async () => {
    const user = await createUser();
    const sentence = await createSentence(user);
    const read = { _id: sentence._id, createdAt: sentence.createdAt, show: sentence.show };
    const standIn = await removedKid();
    await Sentence.updateOne({ _id: sentence._id }, { $set: { author: standIn._id } });

    expect(await saveDecision(read, "approve", null, "teacher", { only: { author: user._id } })).toBe(false);

    expect((await Sentence.findById(sentence._id))?.approved).toBe(false);
    expect(await ReviewDecision.countDocuments()).toBe(0);
  });

  it.each(["approve", "redo"])("from the Teacher page (%s) changes nothing when the sentence moves between its read and its write", async (status) => {
    const admin = await createAdmin();
    const user = await createUser();
    const sentence = await createSentence(user);
    const standIn = await removedKid();
    // The route's last read before the write is the author's family: the
    // sentence moves just then
    const findOne = Profile.findOne.bind(Profile);
    let moved = false;
    vi.spyOn(Profile, "findOne").mockImplementation(((...args: Parameters<typeof Profile.findOne>) => {
      const filter = args[0] as { role?: string } | undefined;
      if (!moved && filter?.role === "kid") {
        moved = true;
        return {
          lean: async () => {
            await Sentence.updateOne({ _id: sentence._id }, { $set: { author: standIn._id } });
            return null;
          },
        };
      }
      return findOne(...args);
    }) as typeof Profile.findOne);

    const res = await decide(admin, status, sentence);

    expect(moved).toBe(true);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(REVIEW_STALE);
    const after = await Sentence.findById(sentence._id);
    expect(after?.approved).toBe(false);
    expect(after?.toRedo).toBe(false);
    expect(await ReviewDecision.countDocuments()).toBe(0);
  });

  it("still approves and sends back as before", async () => {
    const admin = await createAdmin();
    const user = await createUser();
    const first = await createSentence(user);
    const second = await createSentence(user, { title: "day2" });

    expect((await decide(admin, "approve", first)).status).toBe(201);
    expect((await decide(admin, "redo", second)).status).toBe(201);

    expect((await Sentence.findById(first._id))?.approved).toBe(true);
    expect((await Sentence.findById(second._id))?.toRedo).toBe(true);
    expect(await ReviewDecision.countDocuments()).toBe(2);
  });
});
