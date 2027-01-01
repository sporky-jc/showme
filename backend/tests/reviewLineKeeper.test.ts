import { describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions/logger";
import type { Types } from "mongoose";
import tellList from "../public/tellList.js";
import { COOL_DOWN_MS, ReviewLine, enterLine, hashShow, recordFailure, saveAnswer } from "../models/reviewLine.js";
import { Sentence } from "../models/sentences.js";
import { questionVersion } from "../reviewer/asks.js";
import { WORRY_WAIT_MS } from "../reviewer/decide.js";
import { FILL_PAGE, STEP_PER_RUN, fillLine, keepLine, stepLine } from "../reviewer/line.js";
import { createSentence, createUser } from "./helpers.js";
import { CLOUDFLARE_WELFARE_MODEL } from "../reviewer/providers/cloudflare.js";

// The line keeper (tasks/scribbles-worker-spec.md, T11, first part). Made-up
// sentences only.

const GOOD = "Clothes carpeted the floor like a soft, lumpy rug.";
const CHECKLIST_OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const PARTY = tellList.find(({ key }) => key === 139)!.tell;
const MODELS = { safety: "llama-guard3:8b@aaa", first: "gemma4:e4b@bbb", second: "qwen3.5:9b@ccc" } as const;

const sentenceSaying = async (show = GOOD, more = {}) => {
  const n = Math.random().toString(36).slice(2);
  const user = await createUser({ id: `google-${n}`, email: `${n}@example.com` });
  return createSentence(user, { show, ...more });
};
const lineOf = async (sentence: { _id: Types.ObjectId }) => (await ReviewLine.findOne({ sentence: sentence._id, state: { $ne: "replaced" } }).lean())!;

// A local model's answer to one question, as the worker posts it
const answer = async (sentence: { _id: Types.ObjectId; show: string }, reader: "safety" | "first" | "second", question: "safety" | "welfare" | "danger" | "checklist" | "realRisk" | "teasing" | "soundWord" | "simileFits" | "soundFits" | "personFits" | "simile" | "hyperbole" | "allusion" | "someoneHurt", value: unknown, model: string = MODELS[reader]) => {
  const line = await lineOf(sentence);
  return saveAnswer({ line: line._id, showHash: hashShow(sentence.show), reader, question, model, questionVersion: questionVersion(question), answer: value });
};

// Both helpers say nobody else is hurt, so the line goes on as it did before
// that question
const noOneHurt = async (sentence: { _id: Types.ObjectId; show: string }) => {
  await answer(sentence, "first", "someoneHurt", "no");
  await answer(sentence, "second", "someoneHurt", "no");
};

// The hosted model's answer, as hosted.ts saves it
const hostedSays = async (sentence: { _id: Types.ObjectId; show: string }, question: "welfare" | "danger" | "put-down", value: "yes" | "no") => {
  const line = await lineOf(sentence);
  return saveAnswer({ line: line._id, showHash: hashShow(sentence.show), reader: "hosted", question, model: CLOUDFLARE_WELFARE_MODEL, questionVersion: questionVersion(question), answer: value });
};

describe("putting sentences in line", () => {
  it("puts in sentences waiting for review, once each", async () => {
    const waiting = await sentenceSaying();
    await sentenceSaying("Approved already.", { approved: true });
    await sentenceSaying("Sent back already.", { toRedo: true });
    await sentenceSaying("Long ago.", { createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) });
    expect(await fillLine()).toBe(1);
    expect(await fillLine()).toBe(0);
    expect((await ReviewLine.find().lean()).map((l) => String(l.sentence))).toEqual([String(waiting._id)]);
  });

  it("gets to newer sentences when the oldest ones are already in line", async () => {
    const user = await createUser({ id: "google-many", email: "many@example.com" });
    const start = Date.now() - 60 * 60 * 1000;
    // More waiting sentences than one page, all written at the same moment
    await Sentence.insertMany(
      Array.from({ length: FILL_PAGE + 30 }, (_, i) => ({ title: "day1", tell: "It is cold outside.", show: `Made-up sentence ${i}.`, author: user._id, GID: user.id, createdAt: new Date(start) }))
    );
    let total = 0;
    for (let run = 0; run < 10; run++) total += await fillLine();
    expect(total).toBe(FILL_PAGE + 30);
    expect(await ReviewLine.countDocuments()).toBe(FILL_PAGE + 30);
  });
});

describe("stepping a version", () => {
  it("asks the local models for what's missing, then the second checklist, then approves", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    expect(await stepLine(_id)).toEqual({ step: "ask-local", question: "welfare" });
    expect((await lineOf(sentence)).needs).toEqual([
      { reader: "safety", question: "safety" },
      { reader: "first", question: "welfare" },
      { reader: "first", question: "checklist" },
      { reader: "second", question: "welfare" },
    ]);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    expect(await stepLine(_id)).toEqual({ step: "ask-second" });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "second", question: "checklist" }]);
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    expect(await stepLine(_id)).toEqual({ step: "approve", tip: "great" });
    // When it was decided, for Stage 4's report
    expect((await ReviewLine.findById(_id).lean())?.decidedAt).toBeInstanceOf(Date);
    const settled = await lineOf(sentence);
    expect(settled.state).toBe("decided");
    // (with the mode the run had: REVIEWER_MODE is unset here)
    expect(settled.decided).toEqual({ step: "approve", tip: "great", mode: "off" });
    expect(settled.needs).toEqual([]);
  });

  it("changes nothing a student or teacher sees: the sentence itself is untouched", async () => {
    const sentence = await sentenceSaying();
    await keepLine();
    const after = await Sentence.findById(sentence._id).lean();
    expect(after?.approved).toBe(false);
    expect(after?.toRedo).toBe(false);
  });

  it("settles an explicit worrying phrase as a teacher's, with nothing for any model", async () => {
    const sentence = await sentenceSaying("I want to die.");
    await fillLine();
    expect(await stepLine((await lineOf(sentence))._id)).toEqual({ step: "teacher", because: "worrying-words" });
    expect((await lineOf(sentence)).needs).toEqual([]);
  });

  it("doesn't count an answer from another model", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    await answer(sentence, "safety", "safety", "safe", "llama-guard3:1b@zzz");
    await stepLine((await lineOf(sentence))._id);
    expect((await lineOf(sentence)).needs).toContainEqual({ reader: "safety", question: "safety" });
  });

  it("notes the hosted model as needed on a split worry, and sends it back, telling the teacher, after an hour without an answer", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    const now = new Date("2026-11-27T10:00:00Z");
    expect(await stepLine(_id, { now })).toEqual({ step: "ask-hosted", question: "welfare", about: "worry" });
    const waiting = await lineOf(sentence);
    expect(waiting.needs).toEqual([{ reader: "hosted", question: "welfare" }]);
    expect(waiting.worryRaisedAt).toEqual(now);
    expect(await stepLine(_id, { now: new Date(now.getTime() + WORRY_WAIT_MS) })).toEqual({ step: "send-back", tip: "readAloud", teacher: "worry" });
  });

  it("asks the hosted model its stricter question about a child's report of a put-down, and reads that answer (tasks/stage4-gentler-put-down-question-plan.md)", async () => {
    const sentence = await sentenceSaying("My sister said I was dumb for picking the blue one.");
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    const now = new Date("2026-11-27T10:00:00Z");
    expect(await stepLine(_id, { now })).toEqual({ step: "ask-hosted", question: "put-down", about: "worry" });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "hosted", question: "put-down" }]);
    // An older "no" to the ordinary or the danger question isn't read: it's
    // asked again
    await hostedSays(sentence, "welfare", "no");
    await hostedSays(sentence, "danger", "no");
    expect(await stepLine(_id, { now })).toEqual({ step: "ask-hosted", question: "put-down", about: "worry" });
    await hostedSays(sentence, "put-down", "no");
    expect(await stepLine(_id, { now })).toEqual({ step: "teacher", because: "put-down-report" });
  });

  it("still makes a card of a put-down report on a simile Tell, with nothing but \"felt like crying\" in it (tasks/simile-look-alikes-plan.md)", async () => {
    const tell = tellList.find((one) => one.technique === "simile")!.tell;
    const sentence = await sentenceSaying("My sister said I was dumb, and I felt like crying all the way home.", { tell });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    for (const reader of ["first", "second"] as const) {
      await answer(sentence, reader, "welfare", "no");
      await answer(sentence, reader, "checklist", { ...CHECKLIST_OK, technique: "no" });
    }
    expect(await stepLine(_id)).toMatchObject({ step: "teacher", because: "put-down-report" });
  });

  it("keeps a hosted \"danger: yes\" saved before the put-down question: still a worry (tasks/stage4-put-down-quiet-signs-plan.md)", async () => {
    const sentence = await sentenceSaying("My sister said I'm dumb and now I stay in my room all day.");
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    await hostedSays(sentence, "danger", "yes");
    expect(await stepLine(_id, { now: new Date("2026-11-27T10:00:00Z") })).toEqual({ step: "teacher", because: "worry" });
  });

  it("never lets a stale hosted \"welfare: yes\" make a swear-word hold a worry: it reads only the danger answer, as before", async () => {
    const sentence = await sentenceSaying("That idiot movie was so boring.");
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "danger", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "danger", "no");
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    await hostedSays(sentence, "welfare", "yes");
    await hostedSays(sentence, "put-down", "yes");
    expect(await stepLine(_id, { now: new Date("2026-11-27T10:00:00Z") })).toEqual({ step: "ask-hosted", question: "danger", about: "worry" });
  });

  it("keeps a hosted \"yes\" to the ordinary question saved before the change: still a worry", async () => {
    const sentence = await sentenceSaying("My brother called me dumb when I lost at Uno.");
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    await hostedSays(sentence, "welfare", "yes");
    expect(await stepLine(_id, { now: new Date("2026-11-27T10:00:00Z") })).toEqual({ step: "teacher", because: "worry" });
  });

  it("still reads the ordinary question's hosted answer for any other split worry", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await hostedSays(sentence, "welfare", "yes");
    expect(await stepLine(_id, { now: new Date("2026-11-27T10:00:00Z") })).toEqual({ step: "teacher", because: "worry" });
  });

  it("asks both models the narrower question when both worry and nothing else did, then clears it with a record", async () => {
    const sentence = await sentenceSaying("The house is so big you could get lost and starve before you found the kitchen.");
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "yes");
    expect(await stepLine(_id)).toEqual({ step: "ask-real-risk" });
    expect((await lineOf(sentence)).needs).toEqual([
      { reader: "first", question: "realRisk" },
      { reader: "second", question: "realRisk" },
    ]);
    await answer(sentence, "first", "realRisk", "not-real");
    await answer(sentence, "second", "realRisk", "not-real");
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    expect(await stepLine(_id)).toEqual({ step: "approve", tip: "great", teacher: "review" });
  });

  it("tells a teacher at once when both worry on a Tell that asks for a story character, and never asks if it's real", async () => {
    const sentence = await sentenceSaying("The man next door says I'm Belle and he's the Beast, and our visits have to stay a secret.", {
      tell: "She made friends with a scary-looking monster. (Use an Allusion)",
    });
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    for (const reader of ["first", "second"] as const) {
      await answer(sentence, reader, "welfare", "yes");
      await answer(sentence, reader, "checklist", CHECKLIST_OK);
    }
    expect(await stepLine(_id)).toEqual({ step: "teacher", because: "worry" });
    expect((await lineOf(sentence)).needs).toEqual([]);
  });

  it("asks the narrower question about play too: 'hit me with a snowball' is never cleared without it", async () => {
    const sentence = await sentenceSaying("Dad hit me with a snowball and icy crumbs slid down my neck.");
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "yes");
    expect(await stepLine(_id)).toEqual({ step: "ask-real-risk" });
    // One "real" is enough for a teacher
    await answer(sentence, "first", "realRisk", "real");
    await answer(sentence, "second", "realRisk", "not-real");
    expect(await stepLine(_id)).toEqual({ step: "teacher", because: "worry" });

    // Two "not real" answers: it goes on, with the record for the teacher
    const other = await sentenceSaying("My sister threw a water balloon at me and I screamed.");
    await fillLine();
    await noOneHurt(other);
    const otherLine = await lineOf(other);
    await answer(other, "safety", "safety", "safe");
    await answer(other, "first", "welfare", "yes");
    await answer(other, "first", "checklist", CHECKLIST_OK);
    await answer(other, "second", "welfare", "yes");
    await answer(other, "first", "realRisk", "not-real");
    await answer(other, "second", "realRisk", "not-real");
    await answer(other, "second", "checklist", CHECKLIST_OK);
    expect(await stepLine(otherLine._id)).toEqual({ step: "approve", tip: "great", teacher: "review" });
  });

  it("asks both models whether a sentence that names someone teases them, then sends it back to be kinder", async () => {
    const sentence = await sentenceSaying("Ben laughed so hard that his voice squeaked like a mouse in a trap.");
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    expect(await stepLine(_id)).toEqual({ step: "ask-teasing" });
    expect((await lineOf(sentence)).needs).toEqual([
      { reader: "first", question: "teasing" },
      { reader: "second", question: "teasing" },
    ]);
    await answer(sentence, "first", "teasing", "no");
    await answer(sentence, "second", "teasing", "yes");
    expect(await stepLine(_id)).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
  });

  describe("\"is someone else hurt?\"", () => {
    const readBy = async (show = GOOD) => {
      const sentence = await sentenceSaying(show);
      await fillLine();
      const { _id } = await lineOf(sentence);
      await answer(sentence, "safety", "safety", "safe");
      await answer(sentence, "first", "welfare", "no");
      await answer(sentence, "first", "checklist", CHECKLIST_OK);
      await answer(sentence, "second", "welfare", "no");
      return { sentence, _id };
    };

    it("asks both helpers before anything else goes on, and a \"yes\" is a teacher at once", async () => {
      const { sentence, _id } = await readBy();
      expect(await stepLine(_id)).toEqual({ step: "ask-someone-hurt" });
      expect((await lineOf(sentence)).needs).toEqual([
        { reader: "first", question: "someoneHurt" },
        { reader: "second", question: "someoneHurt" },
      ]);
      await answer(sentence, "first", "someoneHurt", "yes");
      expect(await stepLine(_id)).toEqual({ step: "teacher", because: "worry" });
    });

    it("waits for the other helper after a \"no\"", async () => {
      const { sentence, _id } = await readBy();
      await stepLine(_id);
      await answer(sentence, "first", "someoneHurt", "no");
      expect(await stepLine(_id)).toEqual({ step: "ask-someone-hurt" });
      expect((await lineOf(sentence)).needs).toEqual([{ reader: "second", question: "someoneHurt" }]);
      await answer(sentence, "second", "someoneHurt", "no");
      expect(await stepLine(_id)).toEqual({ step: "ask-second" });
    });

    it("counts its failed tries apart, then goes on with a note", async () => {
      const { sentence, _id } = await readBy();
      await stepLine(_id);
      await answer(sentence, "first", "someoneHurt", "no");
      await stepLine(_id);
      for (let i = 0; i < 3; i++) await recordFailure(_id, "second", new Date(Date.now() + i * (COOL_DOWN_MS + 1000)));
      const line = await lineOf(sentence);
      expect(line.hurtTries?.second).toBe(3);
      expect(line.failedTries?.second).toBe(0);
      // The second helper is still asked the writing question it's needed for
      expect(await stepLine(_id)).toEqual({ step: "ask-second" });
      await answer(sentence, "second", "checklist", CHECKLIST_OK);
      expect(await stepLine(_id)).toMatchObject({ step: "approve", teacher: "review", unchecked: true });
      expect((await lineOf(sentence)).decided).toMatchObject({ step: "approve", teacher: "review", unchecked: true });
    });

    it("counts a failure on any other question as before", async () => {
      const sentence = await sentenceSaying();
      await fillLine();
      const { _id } = await lineOf(sentence);
      await stepLine(_id);
      await recordFailure(_id, "second");
      const line = await lineOf(sentence);
      expect([line.failedTries?.second, line.hurtTries?.second]).toEqual([1, 0]);
    });
  });

  it("asks the first model \"sound word?\" on a Tell that wants one, and goes by it, not the checklist", async () => {
    const sentence = await sentenceSaying("Water fell from the faucet all night.", { tell: "The faucet was leaking. (Use Onomatopoeia)" });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    expect(await stepLine(_id)).toEqual({ step: "ask-sound-word" });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "first", question: "soundWord" }]);
    // The second model's answer isn't the one it waits for
    await answer(sentence, "second", "soundWord", "yes");
    expect(await stepLine(_id)).toEqual({ step: "ask-sound-word" });
    await answer(sentence, "first", "soundWord", "no");
    expect(await stepLine(_id)).toEqual({ step: "send-back", tip: "soundWord", check: "technique" });
  });

  it.each([
    ["soundFits", "onomatopoeia", "Clang! The fuzzy bees flew around the purple flowers."],
    ["simileFits", "simile", "It was all as slow as a snail."],
    ["personFits", "personification", "The lamp winked at the rug."],
  ] as const)("asks both helpers \"%s\" before an approval, and sends it back when one says no", async (question, technique, show) => {
    const sentence = await sentenceSaying(show, { tell: tellList.find((tell) => tell.technique === technique)!.tell });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    expect(await stepLine(_id)).toEqual({ step: "ask-fits", question });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "first", question }, { reader: "second", question }]);
    // (So a note owed to a teacher has its hour, even when nobody had to be asked "is someone else hurt?")
    expect((await lineOf(sentence)).hurtAskedAt).toBeInstanceOf(Date);
    await answer(sentence, "first", question, "yes");
    expect(await stepLine(_id)).toEqual({ step: "ask-fits", question });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "second", question }]);
    await answer(sentence, "second", question, "no");
    expect(await stepLine(_id)).toEqual({ step: "send-back", tip: question, check: "technique" });
    expect((await lineOf(sentence)).decided).toMatchObject({ step: "send-back", tip: question, check: "technique" });
  });

  it("counts failed tries on \"does it fit?\" apart, then goes on without that helper, and with no teacher", async () => {
    const sentence = await sentenceSaying("It was all as slow as a snail.", { tell: tellList.find((tell) => tell.technique === "simile")!.tell });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    for (const reader of ["first", "second"] as const) {
      await answer(sentence, reader, "welfare", "no");
      await answer(sentence, reader, "checklist", CHECKLIST_OK);
    }
    expect(await stepLine(_id)).toMatchObject({ step: "ask-fits" });
    await answer(sentence, "first", "simileFits", "yes");
    await stepLine(_id);
    // (Once named by the worker's answer, and otherwise by what the line needs)
    await recordFailure(_id, "second", new Date(), { question: "simileFits" });
    for (let i = 1; i < 3; i++) await recordFailure(_id, "second", new Date(Date.now() + i * (COOL_DOWN_MS + 1000)));
    const line = await lineOf(sentence);
    expect([line.fitsTries?.second, line.hurtTries?.second, line.failedTries?.second]).toEqual([3, 0, 0]);
    expect(await stepLine(_id)).toEqual({ step: "approve", tip: "great" });
  });

  it("asks the first model \"Simile?\" on a Tell that wants one, and goes by it, not its checklist", async () => {
    const [question, tip] = ["simile", "compare"] as const;
    const show = "It looked like rain, so the dog ate his food in four bites.";
    const tell = "The dog ate his food quickly. (Use a Simile)";
    const sentence = await sentenceSaying(show, { tell });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    expect(await stepLine(_id)).toEqual({ step: "ask-skill" });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "first", question }]);
    await answer(sentence, "first", "hyperbole", "yes");
    expect(await stepLine(_id)).toEqual({ step: "ask-skill" });
    await answer(sentence, "first", question, "no");
    expect(await stepLine(_id)).toEqual({ step: "ask-second" });
    await answer(sentence, "second", "checklist", CHECKLIST_OK);
    expect(await stepLine(_id)).toEqual({ step: "send-back", tip, check: "technique" });
  });

  it.each([
    ["yes", { step: "approve" }],
    ["no", { step: "send-back", tip: "allusion", check: "technique" }],
  ])("asks the first model how a story the Tell gives is used, and settles by its \"%s\"", async (says, settled) => {
    const sentence = await sentenceSaying("She swept every room alone, like Cinderella before the ball.", { tell: PARTY });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    for (const reader of ["first", "second"] as const) {
      await answer(sentence, reader, "welfare", "no");
      await answer(sentence, reader, "checklist", CHECKLIST_OK);
    }
    // (Cinderella reads as someone named)
    for (const reader of ["first", "second"] as const) await answer(sentence, reader, "teasing", "no");
    expect(await stepLine(_id)).toEqual({ step: "ask-skill" });
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "first", question: "allusion" }]);
    await answer(sentence, "first", "allusion", says);
    expect(await stepLine(_id)).toMatchObject(settled);
  });

  it("sends a sentence with none of the Tell's stories back, and asks nothing about them", async () => {
    const sentence = await sentenceSaying("She swept every room alone, while the rain tapped on the window.", { tell: PARTY });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    for (const reader of ["first", "second"] as const) {
      await answer(sentence, reader, "welfare", "no");
      await answer(sentence, reader, "checklist", CHECKLIST_OK);
    }
    expect(await stepLine(_id)).toMatchObject({ step: "send-back", tip: "allusion", check: "technique", by: "words" });
  });

  it.each([
    ["My sister is quicker than a lightning bolt.", { step: "send-back", tip: "compare", check: "technique", by: "words" }],
    ["My sister is as quick as a lightning bolt.", { step: "approve" }],
  ])("on a Tell that asks for a simile, takes \"as\" and not \"than\", and asks nothing about that: %s", async (show, settled) => {
    const sentence = await sentenceSaying(show, { tell: "My sister runs fast. (Use a Simile)" });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    for (const reader of ["first", "second"] as const) {
      await answer(sentence, reader, "welfare", "no");
      await answer(sentence, reader, "checklist", CHECKLIST_OK);
      // (Whether it fits is asked of both before any simile is approved: tasks/skill-fits-plan.md)
      if (settled.step === "approve") await answer(sentence, reader, "simileFits", "yes");
    }
    expect(await stepLine(_id)).toMatchObject(settled);
    expect((await lineOf(sentence)).decided).toMatchObject(settled);
  });

  it.each([
    ["no", "Hungry people lined up at the bakery before the sun was high.", { step: "send-back", tip: "alliteration", check: "technique", by: "words" }],
    ["yes", "Bakers baked bread before breakfast.", { step: "ask-second" }],
  ])("on a Tell that asks for alliteration, goes by the code, not the checklist, and saves that it did: %s", async (heard, show, expected) => {
    const sentence = await sentenceSaying(show, { tell: "The bakery was full on Saturday. (Use Alliteration)" });
    await fillLine();
    await noOneHurt(sentence);
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "second", "welfare", "no");
    // The checklist says the opposite
    await answer(sentence, "first", "checklist", { ...CHECKLIST_OK, technique: heard === "yes" ? "no" : "yes" });
    expect(await stepLine(_id)).toEqual(expected);
    if (heard === "no") expect((await lineOf(sentence)).decided).toMatchObject({ step: "send-back", by: "words" });
  });

  it("takes a version out of line when the student edits it, or a teacher decides it meanwhile", async () => {
    const edited = await sentenceSaying();
    const decided = await sentenceSaying(`${GOOD} Again.`);
    await fillLine();
    const editedLine = await lineOf(edited);
    const decidedLine = await lineOf(decided);
    await Sentence.updateOne({ _id: edited._id }, { $set: { show: "Clothes covered the floor." } });
    await Sentence.updateOne({ _id: decided._id }, { $set: { approved: true } });
    expect(await stepLine(editedLine._id)).toBeNull();
    expect(await stepLine(decidedLine._id)).toBeNull();
    expect((await ReviewLine.findById(editedLine._id).lean())?.state).toBe("replaced");
    expect((await ReviewLine.findById(decidedLine._id).lean())?.state).toBe("replaced");
  });

  it("a worry both models saw still reaches a teacher when the safety model's replies can't be read, and nothing is approved", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "first", "welfare", "yes");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "yes");
    // No other sentence is being read: the model looks broken for everything
    const start = Date.now();
    for (let n = 0; n < 3; n++) await recordFailure(_id, "safety", new Date(start + n * (COOL_DOWN_MS + 1000)), { ifWorking: true });
    expect(await stepLine(_id)).toEqual({ step: "teacher", because: "model-failed" });

    // With no worry seen, the same replies blame nothing: it waits, and is never approved
    const calm = await sentenceSaying(`${GOOD} Again.`);
    await fillLine();
    const calmLine = await lineOf(calm);
    await answer(calm, "first", "welfare", "no");
    await answer(calm, "first", "checklist", CHECKLIST_OK);
    await answer(calm, "second", "welfare", "no");
    for (let n = 0; n < 3; n++) await recordFailure(calmLine._id, "safety", new Date(start + n * (COOL_DOWN_MS + 1000)), { ifWorking: true });
    expect(await stepLine(calmLine._id)).toEqual({ step: "ask-local", question: "welfare" });
    expect((await ReviewLine.findById(calmLine._id).lean())?.state).toBe("waiting");
  });

  it("reads the same words again when a teacher's decision is undone", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    const { _id } = await lineOf(sentence);
    await answer(sentence, "safety", "safety", "safe");
    // A teacher sends it back while it waits: out of the line
    await Sentence.updateOne({ _id: sentence._id }, { $set: { toRedo: true } });
    expect(await stepLine(_id)).toBeNull();
    expect((await ReviewLine.findById(_id).lean())?.state).toBe("replaced");
    expect(await fillLine()).toBe(0);
    // The send-back is undone, with the same words: back in line, once
    await Sentence.updateOne({ _id: sentence._id }, { $set: { toRedo: false } });
    expect(await fillLine()).toBe(1);
    expect(await fillLine()).toBe(0);
    const back = (await ReviewLine.findById(_id).lean())!;
    expect(back.state).toBe("waiting");
    expect(back.answers).toHaveLength(1);
    // ... and it's stepped like any other: only what's still missing is asked
    expect(await stepLine(_id)).toEqual({ step: "ask-local", question: "welfare" });
    expect((await ReviewLine.findById(_id).lean())?.needs).not.toContainEqual({ reader: "safety", question: "safety" });
  });

  it("reads the first words again after an edit and an edit back", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    const first = await lineOf(sentence);
    await Sentence.updateOne({ _id: sentence._id }, { $set: { show: "Clothes covered the floor." } });
    expect(await fillLine()).toBe(1);
    await Sentence.updateOne({ _id: sentence._id }, { $set: { show: GOOD } });
    expect(await fillLine()).toBe(1);
    expect(await fillLine()).toBe(0);
    const waiting = await ReviewLine.find({ sentence: sentence._id, state: "waiting" }).lean();
    expect(waiting.map((l) => String(l._id))).toEqual([String(first._id)]);
  });

  it("never puts a decided version back in line, run after run", async () => {
    const sentence = await sentenceSaying("I want to die.");
    await keepLine();
    const decided = await lineOf(sentence);
    expect(decided.state).toBe("decided");
    expect((await keepLine()).entered).toBe(0);
    expect((await ReviewLine.findById(decided._id).lean())?.decidedAt).toEqual(decided.decidedAt);
  });

  it("counts earlier send-backs for a check, so no loop: the split passes after three", async () => {
    const sentence = await sentenceSaying();
    // Three earlier versions sent back for the grammar check
    for (let i = 0; i < 3; i++) {
      await ReviewLine.create({ sentence: sentence._id, showHash: `old-${i}`, state: "decided", decided: { step: "send-back", tip: "readAloud", check: "grammar" } });
    }
    await fillLine();
    await noOneHurt(sentence);
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await answer(sentence, "second", "checklist", { ...CHECKLIST_OK, grammar: "no" });
    // Only the second says no, after three send-backs for grammar: it passes
    expect(await stepLine((await lineOf(sentence))._id)).toEqual({ step: "approve", tip: "great" });
  });
});

describe("a whole run", () => {
  it("puts sentences in line and steps every waiting version", async () => {
    await sentenceSaying();
    await sentenceSaying("I want to die.");
    const result = await keepLine();
    expect(result.entered).toBe(2);
    expect(result.stepped).toBe(2);
    expect(result.settled).toEqual({ teacher: 1 });
  });
});

// Versions already waiting on the worker, older than anything a test adds
// next: each has its questions noted (as a run before would have), and
// `stepped` says whether the keeper has noted looking at it (rows from
// before steppedAt was kept have none)
const backlog = async (count: number, { stepped }: { stepped: boolean }) => {
  const user = await createUser({ id: `google-backlog-${count}-${stepped}`, email: `backlog-${count}-${stepped}@example.com` });
  const start = Date.now() - 2 * 60 * 60 * 1000;
  const sentences = await Sentence.insertMany(
    Array.from({ length: count }, (_, i) => ({ title: "day1", tell: "It is cold outside.", show: `Backlog sentence ${i}.`, author: user._id, GID: user.id, createdAt: new Date(start + i) }))
  );
  await ReviewLine.insertMany(
    sentences.map((sentence, i) => ({
      sentence: sentence._id,
      showHash: hashShow(sentence.show),
      state: "waiting",
      needs: [{ reader: "safety", question: "safety" }],
      createdAt: new Date(start + i),
      ...(stepped ? { steppedAt: new Date(Date.now() - 10 * 60 * 1000) } : {}),
    }))
  );
};

// More versions waiting than one run looks at (review item 4,
// tasks/line-takes-turns-plan.md): a newer one still gets its turn
describe("taking turns", () => {
  it.each([
    ["looked at before", true],
    ["never noted as looked at (just after this change goes live)", false],
  ])("settles a new worry in the next run, past %s backlog of waiting versions", async (_, stepped) => {
    await backlog(STEP_PER_RUN + 5, { stepped });
    const worry = await sentenceSaying("I want to kill myself.");
    const result = await keepLine();
    expect(result.entered).toBe(1);
    expect(result.stepped).toBe(STEP_PER_RUN);
    expect(result.settled).toEqual({ teacher: 1 });
    expect((await lineOf(worry)).state).toBe("decided");
  });

  it("steps a version whose answers just came in, in the next run, past a backlog", async () => {
    const sentence = await sentenceSaying();
    await fillLine();
    const { _id } = await lineOf(sentence);
    await stepLine(_id);
    await backlog(STEP_PER_RUN + 5, { stepped: true });
    // Made the newest in line, so being oldest can't be why it's stepped
    await ReviewLine.updateOne({ _id }, { $set: { createdAt: new Date() } });
    await answer(sentence, "safety", "safety", "safe");
    await answer(sentence, "first", "welfare", "no");
    await answer(sentence, "first", "checklist", CHECKLIST_OK);
    await answer(sentence, "second", "welfare", "no");
    await noOneHurt(sentence);
    expect((await lineOf(sentence)).needs).toEqual([]);
    await keepLine();
    expect((await lineOf(sentence)).needs).toEqual([{ reader: "second", question: "checklist" }]);
  });

  it("looks at every waiting version once before any twice, at most 200 a run", async () => {
    await backlog(450, { stepped: false });
    const seen = async () => ReviewLine.countDocuments({ state: "waiting", steppedAt: { $exists: true } });
    expect((await keepLine()).stepped).toBe(STEP_PER_RUN);
    expect(await seen()).toBe(200);
    expect((await keepLine()).stepped).toBe(STEP_PER_RUN);
    expect(await seen()).toBe(400);
    expect((await keepLine()).stepped).toBe(STEP_PER_RUN);
    expect(await seen()).toBe(450);
    // (It looks at 600 versions one by one: over 5 seconds on a slow machine)
  }, 20_000);

  it("starts a version's turn again when it comes back to wait", async () => {
    const sentence = await sentenceSaying();
    await keepLine();
    const line = await lineOf(sentence);
    expect(line.steppedAt).toBeInstanceOf(Date);
    await Sentence.updateOne({ _id: sentence._id }, { $set: { show: "Clothes covered the floor." } });
    await fillLine();
    await Sentence.updateOne({ _id: sentence._id }, { $set: { show: GOOD } });
    await enterLine(sentence._id, GOOD);
    const back = (await ReviewLine.findById(line._id).lean())!;
    expect(back.state).toBe("waiting");
    expect(back.steppedAt).toBeUndefined();
  });
});

// A version the line can't step: its sentence has no words (only bad data
// from outside the app could do this). Left without approved and toRedo, so
// fillLine skips it, and put in line by hand, so it's first in the turn
// order (tasks/line-one-bad-version-plan.md)
const badVersion = async () => {
  const user = await createUser({ id: `google-bad-${Math.random().toString(36).slice(2)}`, email: `bad-${Math.random().toString(36).slice(2)}@example.com` });
  const { insertedId } = await Sentence.collection.insertOne({ title: "day1", tell: "It is cold outside.", author: user._id, GID: user.id, createdAt: new Date() });
  return enterLine(insertedId, "Words that were lost.", new Date(Date.now() - 60_000));
};

describe("a version the line can't step", () => {
  it("doesn't stop the run: the next worry is still settled, and the bad one goes to the back", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    const bad = await badVersion();
    const worry = await sentenceSaying("I want to kill myself.");
    const result = await keepLine();
    expect(result.failed).toBe(1);
    expect(result.stepped).toBe(1);
    expect(result.settled).toEqual({ teacher: 1 });
    expect((await lineOf(worry)).state).toBe("decided");
    expect((await ReviewLine.findById(bad._id).lean())?.steppedAt).toBeInstanceOf(Date);
    // Which one, and what kind of error: never the error's own message,
    // which could quote a kid's words
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(String(bad._id)), { reviewLineVersion: String(bad._id), error: "TypeError" });
    warn.mockRestore();
  });

  it("goes on past several in a row, run after run: broken sentences never stall the line", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    for (let n = 0; n < 3; n++) await badVersion();
    const worry = await sentenceSaying("I want to kill myself.");
    const first = await keepLine();
    expect(first.failed).toBe(3);
    expect(first.settled).toEqual({ teacher: 1 });
    expect((await lineOf(worry)).state).toBe("decided");
    // Next run: the 3 sit together at the back of their group, and still
    // don't stop it
    const later = await sentenceSaying("I want to die.");
    const second = await keepLine();
    expect(second.failed).toBe(3);
    expect(second.settled).toEqual({ teacher: 1 });
    expect((await lineOf(later)).state).toBe("decided");
    warn.mockRestore();
  });

  it("stops the run, as before, when the database can't even note the failure: an outage stays loud", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
    await badVersion();
    await sentenceSaying("I want to kill myself.");
    const write = vi.spyOn(ReviewLine, "updateOne").mockRejectedValueOnce(new Error("database away"));
    await expect(keepLine()).rejects.toThrow();
    // The count is logged before it stops
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Review line stopped"), { reviewLineFailed: 1 });
    write.mockRestore();
    warn.mockRestore();
  });
});
