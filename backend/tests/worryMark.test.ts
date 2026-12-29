import type { Types } from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { OwnerSettings } from "../models/ownerSettings.js";
import { applyLineDecisions } from "../reviewer/apply.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// A worry stays when the kid changes the words (tasks/claude-decide-gaps-plan.md,
// PR 2): the sentence keeps a mark with the words that worried, it stays in
// Check in with those words shown to the teacher, Scribbles never decides it,
// and the teacher's own decision clears it.

afterEach(() => vi.unstubAllEnvs());

const WORRYING = "Nobody would miss me if I was gone."; // the word check holds it
const PLAIN = "I don't want to go home because my dad yells at me every night."; // it doesn't
const HITS = "My dad hits me when he is angry."; // the word check holds it
const SENSITIVE = "He drinks beer every night and yells."; // held for sensitive words, waits for the models
const NOW = "My hands shook and my heart thumped like a drum.";

let kids = 0;
const newKid = () => {
  kids++;
  return createUser({ id: `google-mark-${kids}`, email: `mark${kids}@example.com` });
};

const edit = (user: { id: string }, title: string, show: string) =>
  request(app).patch("/MyPage").set("Cookie", sessionCookie(user)).send({ title, show });

type Card = { _id: string; show: string; earlierShows?: string[]; suggestion?: { verdict: string; reasons: string[] } };
const queueFor = async (admin: { id: string }) => {
  const res = await request(app).get("/Admin").set("Cookie", sessionCookie(admin));
  expect(res.status).toBe(200);
  return new Map((res.body as Card[]).map((card) => [card._id, card]));
};
const countsFor = async (admin: { id: string }) =>
  (await request(app).get("/Admin/count").set("Cookie", sessionCookie(admin))).body as { checkIn: number; waiting: number };
const markOf = async (id: unknown) =>
  (await Sentence.findById(id).select("+teacherMark").lean().orFail()).teacherMark;

// A line record for these words, as the review line keeps them
const lineFor = (sentence: { _id: Types.ObjectId }, show: string, fields: Record<string, unknown>) =>
  ReviewLine.create({ sentence: sentence._id, showHash: hashShow(show), ...fields });
const answer = (reader: string, question: string, value: string) => ({
  reader,
  question,
  model: "gemma4:e4b@dc35e8d9c606",
  questionVersion: "q",
  answer: value,
  at: new Date(),
});

// Two from before each day could have only one
it.each([true, false])("an edit of the second sentence of a day looks at the second's words (it worried: %s)", async (second) => {
  const kid = await newKid();
  const [one, two] = [
    await createSentence(kid, { title: "day1", show: second ? NOW : WORRYING }),
    await createSentence(kid, { title: "day1", show: second ? WORRYING : NOW }),
  ];
  const res = await request(app)
    .patch("/MyPage")
    .set("Cookie", sessionCookie(kid))
    .send({ _id: String(two._id), title: "day1", show: "Rain drummed on the roof." });
  expect(res.status).toBe(201);

  expect(await markOf(one._id)).toBeUndefined();
  if (second) expect(await markOf(two._id)).toMatchObject({ kind: "worry", words: [WORRYING] });
  else expect(await markOf(two._id)).toBeUndefined();
  expect((await Sentence.findById(one._id).orFail()).show).toBe(second ? NOW : WORRYING);
});

describe.each(["old", "line"])("a worry that stays when the words change (cards from the %s reviewer)", (source) => {
  it("an edit of words the word check holds keeps the sentence in Check in, with the earlier words", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", source);
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);

    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [WORRYING] });
    const card = (await queueFor(admin)).get(String(sentence._id))!;
    expect(card).toMatchObject({ show: NOW, earlierShows: [WORRYING] });
    expect(card.suggestion).toMatchObject({ verdict: "unsure", reasons: ["worrying", "words-changed"] });
    expect(await countsFor(admin)).toEqual({ checkIn: 1, waiting: 1 });
  });

  it("later edits keep the words that worried, in order, and only those", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", source);
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect((await edit(kid, sentence.title, HITS)).status).toBe(201);
    expect((await edit(kid, sentence.title, "The wind howled like a wolf.")).status).toBe(201);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [WORRYING, HITS] });
  });

  it("the teacher's approval or send-back clears it", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", source);
    const admin = await createAdmin();
    const kid = await newKid();
    for (const [status, tip] of [["approve", undefined], ["redo", undefined], ["redo", "see"]] as const) {
      const sentence = await createSentence(kid, { title: `Day ${status} ${tip}`, show: WORRYING });
      expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
      const waiting = await Sentence.findById(sentence._id).orFail();
      const res = await request(app)
        .patch("/Admin")
        .set("Cookie", sessionCookie(admin))
        .send({ status, sentence: asReviewed(waiting), ...(tip ? { tip } : {}) });
      expect(res.status).toBe(201);
      expect(await markOf(sentence._id)).toBeUndefined();
    }
    expect(await countsFor(admin)).toEqual({ checkIn: 0, waiting: 0 });
  });
});

describe("what counts as a worry about the earlier words", () => {
  it("a \"have a look\" mark becomes a worry mark when worrying words are changed, keeping its words once", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: PLAIN });
    const at = new Date("2026-12-01T10:00:00Z");
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { decidedBy: "scribbles", teacherMark: { kind: "look", words: [PLAIN], at } } });
    await lineFor(sentence, PLAIN, { state: "waiting", answers: [answer("first", "welfare", "yes")] });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toEqual({ kind: "worry", words: [PLAIN], at });
  });

  it("a \"have a look\" mark stays a look when nothing worried about the words changed", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: NOW });
    const at = new Date("2026-12-01T10:00:00Z");
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { decidedBy: "scribbles", teacherMark: { kind: "look", words: ["Earlier."], at } } });
    expect((await edit(kid, sentence.title, "My hands felt cold as ice.")).status).toBe(201);
    expect(await markOf(sentence._id)).toEqual({ kind: "look", words: ["Earlier."], at });
  });

  it("a helper's worry while the line still waits", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: PLAIN });
    await lineFor(sentence, PLAIN, { state: "waiting", answers: [answer("first", "welfare", "yes")] });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [PLAIN] });
  });

  it("the word check's sensitive words, before any model has read them", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: SENSITIVE });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [SENSITIVE] });
  });

  it("not the word check's sensitive words once the line settled them as cleared", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: SENSITIVE });
    await lineFor(sentence, SENSITIVE, {
      state: "decided",
      answers: [answer("first", "welfare", "no"), answer("second", "welfare", "no")],
      decided: { mode: "suggest", step: "approve", tip: "great" },
      decidedAt: new Date(),
    });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("a worry the line settled for a teacher", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: PLAIN });
    await lineFor(sentence, PLAIN, { state: "decided", decided: { mode: "suggest", step: "teacher", because: "worry" }, decidedAt: new Date() });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [PLAIN] });
  });

  it("the old reviewer's saved worry about those words", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: PLAIN });
    await ReviewSuggestion.create({ sentence: sentence._id, show: PLAIN, verdict: "unsure", tip: null, reasons: ["worrying", "welfare-check"], decidedBy: "ai" });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [PLAIN] });
  });

  it("not a worry the line settled as cleared, nor no worry at all", async () => {
    const kid = await newKid();
    const cleared = await createSentence(kid, { title: "Day 1", show: PLAIN });
    await lineFor(cleared, PLAIN, {
      state: "decided",
      answers: [answer("first", "welfare", "yes"), answer("hosted", "welfare", "no")],
      decided: { mode: "suggest", step: "approve", tip: "great" },
      decidedAt: new Date(),
    });
    const fine = await createSentence(kid, { title: "Day 2", show: "The room was messy." });
    expect((await edit(kid, cleared.title, NOW)).status).toBe(201);
    expect((await edit(kid, fine.title, NOW)).status).toBe(201);
    expect(await markOf(cleared._id)).toBeUndefined();
    expect(await markOf(fine._id)).toBeUndefined();
  });

  it("not words a teacher already decided: they saw them", async () => {
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    const res = await request(app).patch("/Admin").set("Cookie", sessionCookie(admin)).send({ status: "redo", sentence: asReviewed(sentence) });
    expect(res.status).toBe(201);
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("is never sent to the kid", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    const edited = await edit(kid, sentence.title, NOW);
    expect(JSON.stringify(edited.body)).not.toContain("Nobody would miss me");
    const mine = await request(app).get("/MyPage").set("Cookie", sessionCookie(kid));
    expect(mine.status).toBe(200);
    expect(JSON.stringify(mine.body)).not.toContain("Nobody would miss me");
    expect(JSON.stringify(mine.body)).not.toContain("teacherMark");
  });
});

describe("Scribbles and a sentence with a worry mark", () => {
  it("never decides it, even when the line settled its new words as plain", async () => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    const onAt = new Date(Date.now() - 60 * 60 * 1000);
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: onAt } }, { upsert: true });
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    await lineFor(sentence, NOW, { state: "decided", decided: { mode: "decide", step: "approve", tip: "great" }, decidedAt: new Date() });

    const result = await applyLineDecisions({ now: new Date(Date.now() + 1000) });
    expect(result).toMatchObject({ approved: 0, sentBack: 0, skipped: { "worry-mark": 1 } });
    expect(await Sentence.findById(sentence._id).lean()).toMatchObject({ approved: false, toRedo: false, show: NOW });
  });

  it("its write refuses a mark set after the read", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    const read = await Sentence.findById(sentence._id).lean().orFail();
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    const now = await Sentence.findById(sentence._id).lean().orFail();
    // The words and date as read after the edit: only the mark stops it
    const saved = await saveDecision(now, "approve", null, "scribbles", { only: { "teacherMark.kind": { $ne: "worry" } } });
    expect(saved).toBe(false);
    expect(read.show).toBe(WORRYING);
    expect(await Sentence.findById(sentence._id).lean()).toMatchObject({ approved: false });
  });
});

// tasks/claude-undo-worry-and-race-plan.md: taking a teacher's decision
// back puts the mark back, as it was, and a second tab's save can't slip
// worrying words past the mark.
const CALM = "The wind howled like a wolf.";
const decide = (admin: { id: string }, status: "approve" | "redo", sentence: { _id: unknown; createdAt: Date }) =>
  request(app).patch("/Admin").set("Cookie", sessionCookie(admin)).send({ status, sentence: asReviewed(sentence) });
const takeBack = (admin: { id: string }, status: "approve" | "redo", sentence: { _id: unknown; createdAt: Date }) =>
  request(app).patch("/Admin/undo").set("Cookie", sessionCookie(admin)).send({ status, sentence: asReviewed(sentence) });
const waitingNow = (id: unknown) => Sentence.findById(id).orFail();

describe("taking a decision back keeps the worry mark", () => {
  it.each(["approve", "redo"] as const)("after %s, the sentence waits in Check in again, with the earlier words", async (status) => {
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    const before = await markOf(sentence._id);
    expect((await decide(admin, status, await waitingNow(sentence._id))).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
    expect(await countsFor(admin)).toEqual({ checkIn: 0, waiting: 0 });

    expect((await takeBack(admin, status, await waitingNow(sentence._id))).status).toBe(201);
    expect(await markOf(sentence._id)).toEqual(before);
    const card = (await queueFor(admin)).get(String(sentence._id))!;
    expect(card).toMatchObject({ show: NOW, earlierShows: [WORRYING] });
    expect(card.suggestion).toMatchObject({ verdict: "unsure", reasons: ["worrying", "words-changed"] });
    expect(await countsFor(admin)).toEqual({ checkIn: 1, waiting: 1 });
  });

  it("a decision on a sentence with no mark, taken back, has none", async () => {
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: NOW });
    expect((await decide(admin, "approve", sentence)).status).toBe(201);
    expect((await takeBack(admin, "approve", await waitingNow(sentence._id))).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("an older decision's mark never comes back on later words", async () => {
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect((await decide(admin, "approve", await waitingNow(sentence._id))).status).toBe(201);
    // New words: the teacher saw the ones before, so no mark
    expect((await edit(kid, sentence.title, CALM)).status).toBe(201);
    expect((await decide(admin, "approve", await waitingNow(sentence._id))).status).toBe(201);
    expect((await takeBack(admin, "approve", await waitingNow(sentence._id))).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("a \"have a look\" mark comes back too, and isn't in the look list while it waits", async () => {
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: CALM });
    expect(await saveDecision(sentence, "approve", null, "scribbles", { look: true })).toBe(true);
    const look = await markOf(sentence._id);
    expect(look).toMatchObject({ kind: "look", words: [CALM] });
    expect((await takeBack(admin, "approve", await waitingNow(sentence._id))).status).toBe(201);
    expect((await decide(admin, "redo", await waitingNow(sentence._id))).status).toBe(201);
    expect(await markOf(sentence._id)).toBeUndefined();
    expect((await takeBack(admin, "redo", await waitingNow(sentence._id))).status).toBe(201);
    expect(await markOf(sentence._id)).toEqual(look);
    const looks = await request(app).get("/Admin/looks").set("Cookie", sessionCookie(admin));
    expect(looks.status).toBe(200);
    expect(JSON.stringify(looks.body)).not.toContain(String(sentence._id));
  });

  it("the earlier words a decision keeps are never sent anywhere, and never count as a mark", async () => {
    const admin = await createAdmin();
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect((await decide(admin, "approve", await waitingNow(sentence._id))).status).toBe(201);
    const kept = await Sentence.findById(sentence._id).select("+seenMark").lean<{ seenMark?: unknown }>().orFail();
    expect(kept.seenMark).toMatchObject({ kind: "worry", words: [WORRYING] });

    const reads = [
      await request(app).get("/MyPage").set("Cookie", sessionCookie(kid)),
      await request(app).get("/Collections"),
      await request(app).get("/Admin/decisions").set("Cookie", sessionCookie(admin)),
      await request(app).get("/Admin/looks").set("Cookie", sessionCookie(admin)),
      await request(app).get("/Admin").set("Cookie", sessionCookie(admin)),
    ];
    for (const res of reads) {
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain("Nobody would miss me");
      expect(JSON.stringify(res.body)).not.toContain("seenMark");
    }
    expect(JSON.stringify(reads[1].body)).toContain(NOW);
    expect(await countsFor(admin)).toEqual({ checkIn: 0, waiting: 0 });
  });
});

describe("a second tab's save", () => {
  afterEach(() => vi.restoreAllMocks());

  // Runs `between` once, just before the save's first write
  const raceWith = (between: () => Promise<unknown>) => {
    const real = Sentence.findOneAndUpdate.bind(Sentence);
    let raced = false;
    return vi.spyOn(Sentence, "findOneAndUpdate").mockImplementation(((...args: Parameters<typeof Sentence.findOneAndUpdate>) => {
      if (raced) return real(...args);
      raced = true;
      return between().then(() => real(...args));
    }) as unknown as typeof Sentence.findOneAndUpdate);
  };

  it("can't overwrite worrying words written after the read without marking them", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: CALM });
    raceWith(() => Sentence.collection.updateOne({ _id: sentence._id }, { $set: { show: HITS } }));
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(await Sentence.findById(sentence._id).lean()).toMatchObject({ show: NOW });
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [HITS] });
  });

  it("reads again when a decision is taken back after the read, and marks the words", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: WORRYING });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { toRedo: true, decidedBy: "teacher", decidedAt: new Date() } });
    const spy = raceWith(() =>
      Sentence.collection.updateOne({ _id: sentence._id }, { $set: { toRedo: false }, $unset: { decidedBy: "", decidedAt: "" } })
    );
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(await Sentence.findById(sentence._id).lean()).toMatchObject({ show: NOW });
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [WORRYING] });
  });

  it("with no race, writes once, with no mark", async () => {
    const kid = await newKid();
    const sentence = await createSentence(kid, { show: CALM });
    const spy = vi.spyOn(Sentence, "findOneAndUpdate");
    expect((await edit(kid, sentence.title, NOW)).status).toBe(201);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await markOf(sentence._id)).toBeUndefined();
  });

  it("for a sentence that isn't there, answers 404", async () => {
    const kid = await newKid();
    const spy = vi.spyOn(Sentence, "findOneAndUpdate");
    expect((await edit(kid, "No such day", NOW)).status).toBe(404);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
