import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { Types } from "mongoose";
import { logger } from "firebase-functions/logger";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { editWords } from "../reviewer/worryMark.js";
import { createAdmin, createSentence, createUser, sessionCookie, showsIn } from "./helpers.js";

// The whole-app review of Jan 1, 2027: one sentence with no Tell, or whose
// author's record was gone, made the whole queue, Recent decisions and the
// Gallery answer 500, worries and all
const get = async (path: string, admin: Awaited<ReturnType<typeof createAdmin>>) => request(app).get(path).set("Cookie", sessionCookie(admin));
const breakIt = (_id: Types.ObjectId, update: object) => Sentence.collection.updateOne({ _id }, update);
const suggest = (sentence: { _id: Types.ObjectId; show: string }, note: object) =>
  ReviewSuggestion.collection.insertOne({ sentence: sentence._id, show: sentence.show, createdAt: new Date(), ...note });

const errors = vi.spyOn(logger, "error");
beforeEach(() => void errors.mockClear());

describe("one broken record never hides the rest", () => {
  it("the queue shows a sentence with no author and no Tell beside the others, and the count agrees", async () => {
    const admin = await createAdmin();
    const ada = await createUser();
    await createSentence(ada, { show: "Snow fell softly." });
    const broken = await createSentence(ada, { show: "Ice cracked." });
    await breakIt(broken._id, { $unset: { tell: "" }, $set: { author: new Types.ObjectId() } });

    const res = await get("/Admin", admin);

    expect(res.status).toBe(200);
    expect([...showsIn(res)].sort()).toEqual(["Ice cracked.", "Snow fell softly."]);
    const row = res.body.find((s: { show: string }) => s.show === "Ice cracked.");
    expect(row).toMatchObject({ _id: String(broken._id), tell: "", author: { firstName: "No name" } });
    expect((await get("/Admin/count", admin)).body.waiting).toBe(2);
  });

  // With the date the page got, as the page sends it back
  it.each([
    ["no Tell", { $unset: { tell: "" } }],
    ["no words", { $unset: { show: "" } }],
    ["a null date", { $set: { createdAt: null } }],
    ["no date", { $unset: { createdAt: "" } }],
    ["a date that can't be read", { $set: { createdAt: "one day" } }],
  ])("a teacher can decide one with %s, and take it back", async (_what, update) => {
    const admin = await createAdmin();
    const broken = await createSentence(await createUser(), { show: "Ice cracked." });
    await breakIt(broken._id, update);
    const send = (path: string, row: { _id: string; createdAt: string }) =>
      request(app).patch(path).set("Cookie", sessionCookie(admin)).send({ status: "redo", sentence: { _id: row._id, createdAt: row.createdAt } });

    const [waiting] = (await get("/Admin", admin)).body;
    expect((await send("/Admin", waiting)).status).toBe(201);
    expect((await Sentence.findById(broken._id).lean())?.toRedo).toBe(true);

    const [decided] = (await get("/Admin/decisions", admin)).body;
    expect((await send("/Admin/undo", decided)).status).toBe(201);
    expect((await Sentence.findById(broken._id).lean())?.toRedo).toBe(false);
  });

  it("a sentence with a null date can be marked Seen", async () => {
    const admin = await createAdmin();
    const broken = await createSentence(await createUser(), { show: "Ice cracked.", approved: true });
    await breakIt(broken._id, { $set: { createdAt: null, teacherMark: { kind: "look", words: ["Ice cracked."] } } });
    const [row] = (await get("/Admin/looks", admin)).body;
    const res = await request(app).patch("/Admin/seen").set("Cookie", sessionCookie(admin)).send({ sentence: { _id: row._id, createdAt: row.createdAt } });
    expect(res.status).toBe(201);
    expect(res.body).toEqual([]);
  });

  it.each([null, "one day"])("one whose date was %j can't be decided by an old page once the kid has edited it", async (createdAt) => {
    const admin = await createAdmin();
    const sentence = await createSentence(await createUser(), { show: "Ice cracked." });
    await breakIt(sentence._id, { $set: { createdAt } });
    const [oldPage] = (await get("/Admin", admin)).body;
    await editWords({ GID: sentence.GID!, title: sentence.title! }, "The lake groaned.", undefined);
    const res = await request(app)
      .patch("/Admin")
      .set("Cookie", sessionCookie(admin))
      .send({ status: "redo", sentence: { _id: oldPage._id, createdAt: oldPage.createdAt } });
    expect(res.status).toBe(409);
  });

  // While the line still reads the words: a worry it can or can't read there
  // must outlive the kid's edit
  const yes = { reader: "first", question: "welfare", answer: "yes", model: "m" };
  it.each([
    ["one beside a broken answer", [yes, null]],
    ["one with no model's name", [{ ...yes, model: undefined }]],
    ["answers that aren't a list", null],
  ])("a kid's edit keeps a worry: %s", async (_what, answers) => {
    const sentence = await createSentence(await createUser(), { show: "Ice cracked." });
    await ReviewLine.collection.insertOne({ sentence: sentence._id, showHash: hashShow(sentence.show), state: "waiting", answers } as never);
    await editWords({ GID: sentence.GID!, title: sentence.title! }, "The lake groaned.", undefined);
    const after = await Sentence.findById(sentence._id).select("+teacherMark").lean<{ teacherMark?: { kind: string; words: string[] } }>();
    expect(after?.teacherMark).toMatchObject({ kind: "worry", words: ["Ice cracked."] });
  });

  it("a Try again with no reasons, past the limit, doesn't hide the rest", async () => {
    const admin = await createAdmin();
    const ada = await createUser();
    await createSentence(ada, { show: "Snow fell softly." });
    const broken = await createSentence(ada, { show: "Ice cracked." });
    await breakIt(broken._id, { $set: { redoCount: 2 } });
    await suggest(broken, { verdict: "redo", tip: "see" });
    const res = await get("/Admin", admin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  // Earlier words that worried: those that can be read are still shown
  it.each([
    [["I hurt", null], { earlierShows: ["I hurt"], reasons: ["worrying", "words-changed"] }],
    [[null], { reasons: ["worrying"] }],
    [undefined, { reasons: ["worrying"] }],
  ])("a worry mark with the words %j is still a Check in, as the count says", async (words, { reasons, ...shown }) => {
    const admin = await createAdmin();
    const broken = await createSentence(await createUser(), { show: "Ice cracked." });
    await breakIt(broken._id, { $set: { teacherMark: { kind: "worry", at: new Date(), ...(words ? { words } : {}) } } });
    const [row] = (await get("/Admin", admin)).body;
    expect(row).toMatchObject({ ...shown, suggestion: { verdict: "unsure", reasons } });
    expect("earlierShows" in row).toBe("earlierShows" in shown);
    expect((await get("/Admin/count", admin)).body).toEqual({ checkIn: 1, waiting: 1 });
  });

  it("Have a look still shows the earlier words that can be read", async () => {
    const admin = await createAdmin();
    const broken = await createSentence(await createUser(), { show: "Ice cracked.", approved: true });
    await breakIt(broken._id, { $set: { teacherMark: { kind: "look", words: ["I hurt", null] } } });
    expect((await get("/Admin/looks", admin)).body[0].earlierShows).toEqual(["I hurt"]);
  });

  it("logs which sentence and which fields, never words or names", async () => {
    const admin = await createAdmin();
    const broken = await createSentence(await createUser(), { show: "Ice cracked." });
    await breakIt(broken._id, { $unset: { tell: "" } });
    await get("/Admin", admin);

    expect(errors).toHaveBeenCalledWith(expect.stringContaining("mended"), { sentence: String(broken._id), fields: "tell" });
    expect(JSON.stringify(errors.mock.calls)).not.toMatch(/Ice|Ada|Lovelace/);
  });

  // A tip Scribbles' list no longer has, or a check's step it doesn't know
  it.each([
    ["an unknown tip", { verdict: "unsure", tip: "gone", reasons: ["worrying", "not-a-reason"] }],
    ["a broken trail", { verdict: "unsure", tip: null, reasons: ["worrying"], trail: [{ check: "nope" }] }],
  ])("a worry whose note has %s still comes as a Check in", async (_what, note) => {
    const admin = await createAdmin();
    const worry = await createSentence(await createUser(), { show: "Nobody talks to me." });
    await suggest(worry, note);

    const res = await get("/Admin", admin);

    expect(res.status).toBe(200);
    expect(res.body[0].suggestion).toEqual({ verdict: "unsure", tip: null, reasons: ["worrying"] });
  });

  it("any other note that doesn't fit is dropped, and the sentence stays", async () => {
    const admin = await createAdmin();
    const plain = await createSentence(await createUser(), { show: "Snow fell softly." });
    await suggest(plain, { verdict: "approve", tip: "gone", reasons: ["ai"] });
    const res = await get("/Admin", admin);
    expect(showsIn(res)).toEqual(["Snow fell softly."]);
    expect(res.body[0]).not.toHaveProperty("suggestion");
  });

  // The review line's notes read the Tell and the words themselves
  it.each(["tell", "show"])("with the review line's notes, a sentence with no %s doesn't hide the rest either", async (field) => {
    const admin = await createAdmin();
    const ada = await createUser();
    await createSentence(ada, { show: "Snow fell softly." });
    const broken = await createSentence(ada, { show: "Ice cracked." });
    await breakIt(broken._id, { $unset: { [field]: "" } });
    await request(app).patch("/Admin/reviewer").set("Cookie", sessionCookie(admin)).send({ suggestionsFrom: "line" }).expect(200);

    const res = await get("/Admin", admin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect((await get("/Admin/count", admin)).body.waiting).toBe(2);
  });

  // A line record: a send-back Scribbles would still tell the teacher about,
  // and a worry, each with something broken
  it.each([
    ["an unknown tip", { step: "send-back", by: "first", tip: "gone", teacher: "worry" }, [], { teacher: "worry" }, 0],
    ["no answers", { step: "teacher", by: "first", because: "worry" }, null, { reasons: ["worrying", "welfare-check"] }, 1],
  ])("a line worry with %s still says so, beside the rest", async (_what, decided, answers, note, checkIn) => {
    const admin = await createAdmin();
    const ada = await createUser();
    await createSentence(ada, { show: "Snow fell softly." });
    const broken = await createSentence(ada, { show: "Ice cracked." });
    await ReviewLine.collection.insertOne({ sentence: broken._id, showHash: hashShow(broken.show), state: "decided", decided, answers } as never);
    await request(app).patch("/Admin/reviewer").set("Cookie", sessionCookie(admin)).send({ suggestionsFrom: "line" }).expect(200);

    const res = await get("/Admin", admin);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body.find((s: { show: string }) => s.show === "Ice cracked.").suggestion).toMatchObject({ verdict: "unsure", tip: null, ...note });
    expect((await get("/Admin/count", admin)).body).toEqual({ checkIn, waiting: 2 });
  });

  it("the gallery shows one whose highlights are broken, without them", async () => {
    const broken = await createSentence(await createUser(), { show: "Ice cracked.", approved: true });
    await breakIt(broken._id, { $set: { senseTags: [{ word: "Ice", sense: "nope" }], taggedShow: "Ice cracked." } });
    const res = await request(app).get("/Collections");
    expect(showsIn(res)).toEqual(["Ice cracked."]);
    expect(res.body[0]).not.toHaveProperty("senseTags");
  });

  it("recent decisions keep a broken one, mended", async () => {
    const admin = await createAdmin();
    const ada = await createUser();
    const broken = await createSentence(ada, { show: "Ice cracked.", approved: true });
    await breakIt(broken._id, { $set: { author: null } });
    const res = await get("/Admin/decisions", admin);
    expect(res.status).toBe(200);
    expect(res.body[0].author).toEqual({ firstName: "No name" });
  });

  it("Have a look keeps a broken one", async () => {
    const admin = await createAdmin();
    const broken = await createSentence(await createUser(), { show: "Ice cracked.", approved: true });
    await breakIt(broken._id, { $unset: { tell: "" }, $set: { teacherMark: { kind: "look", words: ["Ice cracked."] } } });
    const res = await get("/Admin/looks", admin);
    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["Ice cracked."]);
  });

  it("the gallery leaves a broken one out, and shows the rest", async () => {
    const ada = await createUser();
    await createSentence(ada, { show: "Snow fell softly.", approved: true });
    const broken = await createSentence(ada, { show: "Ice cracked.", approved: true });
    await breakIt(broken._id, { $unset: { tell: "" } });

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["Snow fell softly."]);
    expect(res.body[0].author).toEqual({ firstName: "Ada", lastName: "L" });
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("left out"), { sentence: String(broken._id), fields: "tell" });
  });
});
