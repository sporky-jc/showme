import { describe, expect, it } from "vitest";
import request from "supertest";
import type { Types } from "mongoose";
import app from "../app.js";
import { SEEN_STALE } from "../contract/api.js";
import Class from "../models/class.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { Sentence } from "../models/sentences.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// Decide gaps PR 4 (tasks/claude-decide-gaps-plan.md): the Teacher page's
// "Have a look" list (GET /Admin/looks) of sentences Scribbles decided after
// the big helper cleared a helper's worry (teacherMark kind "look", set by
// reviewer/apply.ts), and "Seen" (PATCH /Admin/seen), which clears the mark.

const AT = new Date("2026-12-01T10:00:00Z");
const looks = (who: { id: string }) => request(app).get("/Admin/looks").set("Cookie", sessionCookie(who));
const seen = (who: { id: string }, body: object) => request(app).patch("/Admin/seen").set("Cookie", sessionCookie(who)).send(body);
// A mark as Scribbles' decision sets it: on the words he decided (or, with
// `words`, on words the kid has changed since)
const mark = async (id: Types.ObjectId, kind = "look", words?: string[]) => {
  const { show } = await Sentence.findById(id).lean().orFail();
  return Sentence.collection.updateOne(
    { _id: id },
    { $set: { teacherMark: { kind, words: words ?? [show], at: AT }, decidedBy: "scribbles", decidedAt: AT } }
  );
};
const markOf = async (id: unknown) => (await Sentence.findById(id).select("+teacherMark").lean().orFail()).teacherMark;

describe("/Admin/looks and /Admin/seen access", () => {
  it.each([
    ["get", "/Admin/looks"],
    ["patch", "/Admin/seen"],
  ] as const)("%s %s without a login is 401, and 403 for a kid", async (method, path) => {
    expect((await request(app)[method](path)).status).toBe(401);
    const kid = await createUser();
    expect((await request(app)[method](path).set("Cookie", sessionCookie(kid))).status).toBe(403);
  });
});

describe("GET /Admin/looks", () => {
  it("lists the decided sentences with a look mark, newest decision first, and never the mark itself", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const inGallery = await createSentence(kid, { show: "in the gallery", approved: true, title: "d1" });
    const sentBack = await createSentence(kid, { show: "sent back", toRedo: true, title: "d2" });
    const plain = await createSentence(kid, { show: "plain", approved: true, title: "d3" });
    const worry = await createSentence(kid, { show: "worry", title: "d4" });
    const waiting = await createSentence(kid, { show: "waiting again", title: "d5" });
    await mark(inGallery._id);
    await mark(sentBack._id);
    await Sentence.collection.updateOne({ _id: sentBack._id }, { $set: { decidedAt: new Date(AT.getTime() + 1000) } });
    await mark(worry._id, "worry");
    // Taken back since (it waits in the queue): not in the list
    await mark(waiting._id);
    void plain;

    const res = await looks(teacher);
    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["sent back", "in the gallery"]);
    expect(JSON.stringify(res.body)).not.toContain("teacherMark");
    expect(res.body[0].earlierShows).toBeUndefined();
    expect(res.body[0]).toMatchObject({ toRedo: true, decidedBy: "scribbles", author: { firstName: kid.firstName } });
  });

  it("shows the test admin only test accounts' sentences, and a real teacher only the others", async () => {
    const teacher = await createAdmin();
    const testAdmin = await createAdmin({ id: "test-admin", email: "test-admin@example.com" });
    const kid = await createUser();
    const testKid = await createUser({ id: "test-student", email: "test-student@example.com" });
    await mark((await createSentence(kid, { show: "real", approved: true }))._id);
    await mark((await createSentence(testKid, { show: "test", approved: true }))._id);

    expect(showsIn(await looks(teacher))).toEqual(["real"]);
    expect(showsIn(await looks(testAdmin))).toEqual(["test"]);
  });

  it("sends the words that worried when the kid has changed them since, once each", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const edited = await createSentence(kid, { show: "The new words.", approved: true });
    await mark(edited._id, "look", ["The first words.", "The first words.", "The new words."]);

    const [row] = (await looks(teacher)).body;
    expect(row.show).toBe("The new words.");
    expect(row.earlierShows).toEqual(["The first words."]);
  });

  it("lists an early sentence with no stored date, and Seen clears it", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const sentence = await createSentence(kid, { show: "no date", approved: true });
    await mark(sentence._id);
    await Sentence.collection.updateOne({ _id: sentence._id }, { $unset: { createdAt: "" } });

    const res = await looks(teacher);
    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["no date"]);
    const cleared = await seen(teacher, { sentence: { _id: String(sentence._id), createdAt: res.body[0].createdAt } });
    expect(cleared.status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("never lists the removed kid's stand-in, and Seen can't find it", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const sentence = await createSentence(kid, { show: "stand-in", approved: true });
    await mark(sentence._id);
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { GID: REMOVED_KID_ID } });

    expect(showsIn(await looks(teacher))).toEqual([]);
    expect((await seen(teacher, { sentence: asReviewed(sentence) })).status).toBe(404);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "look" });
  });

  it("leaves out a paused family's sentences", async () => {
    const teacher = await createAdmin();
    const parent = await createUser({ id: "google-parent-look", email: "look-parent@example.com", role: "grownUp" });
    const family = await Class.create({ code: "LOOKS234", owner: parent._id, main: true, kidCount: 1, paused: true });
    const kid = await createUser({ id: "kid-0000000b-0000-0000-0000-00000000000b", firstName: "Brave Otter", lastName: undefined, email: undefined, role: "kid", classId: family._id } as never);
    const sentence = await createSentence(kid, { show: "paused", approved: true });
    await mark(sentence._id);

    expect(showsIn(await looks(teacher))).toEqual([]);
    expect((await seen(teacher, { sentence: asReviewed(sentence) })).status).toBe(409);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "look" });
  });
});

describe("PATCH /Admin/seen", () => {
  it("clears the look mark, leaves the decision as it is, and answers the list", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const one = await createSentence(kid, { show: "one", approved: true, title: "s1" });
    const two = await createSentence(kid, { show: "two", toRedo: true, title: "s2" });
    await mark(one._id);
    await mark(two._id);

    const res = await seen(teacher, { sentence: asReviewed(one) });
    expect(res.status).toBe(201);
    expect(showsIn(res)).toEqual(["two"]);
    expect(await markOf(one._id)).toBeUndefined();
    expect(await Sentence.findById(one._id).lean()).toMatchObject({ approved: true, decidedBy: "scribbles" });
  });

  it("never clears a worry mark: Check in still holds the sentence", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const sentence = await createSentence(kid, { show: "worry" });
    await mark(sentence._id, "worry");

    const res = await seen(teacher, { sentence: asReviewed(sentence) });
    expect(res.status).toBe(409);
    expect(res.body.message).toBe(SEEN_STALE);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry" });
  });

  it("refuses words that changed since the page showed them", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const sentence = await createSentence(kid, { show: "one", approved: true });
    await mark(sentence._id);

    const res = await seen(teacher, { sentence: { ...asReviewed(sentence), createdAt: new Date(0).toISOString() } });
    expect(res.status).toBe(409);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "look" });
  });

  it("lets the test admin see only test accounts' sentences", async () => {
    const testAdmin = await createAdmin({ id: "test-admin", email: "test-admin@example.com" });
    const kid = await createUser();
    const real = await createSentence(kid, { show: "real", approved: true });
    await mark(real._id);

    expect((await seen(testAdmin, { sentence: asReviewed(real) })).status).toBe(404);
    expect(await markOf(real._id)).toMatchObject({ kind: "look" });
  });

  it("refuses a sentence that was taken back and waits again, and keeps its mark", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const sentence = await createSentence(kid, { show: "waiting" });
    await mark(sentence._id);

    expect((await seen(teacher, { sentence: asReviewed(sentence) })).status).toBe(409);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "look" });
  });

  it("lets a real teacher clear a test account's mark, as PATCH /Admin/undo lets them take it back", async () => {
    const teacher = await createAdmin();
    const testKid = await createUser({ id: "test-student", email: "test-student@example.com" });
    const sentence = await createSentence(testKid, { show: "test", approved: true });
    await mark(sentence._id);

    expect((await seen(teacher, { sentence: asReviewed(sentence) })).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("refuses a body that isn't one sentence's id and date", async () => {
    const teacher = await createAdmin();
    for (const body of [{}, { sentence: { _id: { $ne: null }, createdAt: AT.toISOString() } }, { sentence: { _id: "x" } }]) {
      expect((await seen(teacher, body)).status).toBe(400);
    }
  });
});

// tasks/claude-look-note-plan.md: the card says when a helper also worried
// about the words shown now (they're in the look mark too)
describe("GET /Admin/looks, worried about the words now", () => {
  it.each([
    ["the words now and earlier ones", ["A.", "B."], "B.", ["A."], true],
    ["only earlier words", ["A."], "B.", ["A."], undefined],
    ["only the words now", ["B."], "B.", undefined, undefined],
    ["the kid went back to earlier words", ["A.", "B."], "A.", ["B."], true],
    ["the same words twice", ["A.", "B.", "B."], "B.", ["A."], true],
  ] as const)("%s", async (_, words, show, earlier, now) => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const sentence = await createSentence(kid, { show, approved: true });
    await mark(sentence._id, "look", [...words]);
    const [row] = (await looks(teacher)).body;
    expect(row.earlierShows).toEqual(earlier);
    expect(row.worriedNow).toBe(now);
  });

  it("is in Seen's answer too, for the cards left", async () => {
    const teacher = await createAdmin();
    const kid = await createUser();
    const left = await createSentence(kid, { show: "B.", approved: true, title: "left" });
    const done = await createSentence(kid, { show: "C.", approved: true, title: "done" });
    await mark(left._id, "look", ["A.", "B."]);
    await mark(done._id);
    const res = await seen(teacher, { sentence: asReviewed(done) });
    expect(res.status).toBe(201);
    expect(res.body).toEqual([expect.objectContaining({ show: "B.", earlierShows: ["A."], worriedNow: true })]);
  });

  it("is never sent to the kid or the gallery", async () => {
    const kid = await createUser();
    const sentence = await createSentence(kid, { show: "B.", approved: true });
    await mark(sentence._id, "look", ["A.", "B."]);
    for (const res of [await request(app).get("/MyPage").set("Cookie", sessionCookie(kid)), await request(app).get("/Collections")]) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain("worriedNow");
      expect(JSON.stringify(res.body)).not.toContain("A.");
    }
  });
});
