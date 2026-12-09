import { afterEach, describe, expect, it, vi } from "vitest";
import type { Types } from "mongoose";
import request from "supertest";
import app from "../app.js";
import { REVIEW_STALE, UNDO_PAUSED } from "../contract/api.js";
import Class from "../models/class.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { Sentence } from "../models/sentences.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { asReviewed, createAdmin, createSentence, createUser, fieldsOf, SENTENCE_FIELDS, sessionCookie, showsIn } from "./helpers.js";

// Task 17: the Teacher page leaves a paused family out. Its sentences wait,
// untouched, where no teacher sees or decides them, until the unpause.

const as = (who: { id: string }) => ({
  queue: () => request(app).get("/Admin").set("Cookie", sessionCookie(who)),
  count: () => request(app).get("/Admin/count").set("Cookie", sessionCookie(who)),
  decisions: () => request(app).get("/Admin/decisions").set("Cookie", sessionCookie(who)),
  decide: (body: object) => request(app).patch("/Admin").set("Cookie", sessionCookie(who)).send(body),
  undo: (body: object) => request(app).patch("/Admin/undo").set("Cookie", sessionCookie(who)).send(body),
});

// A family with one kid, and a Google student with no family
const setUp = async (n = 1, prefix = "") => {
  const parent = await createUser({ id: `${prefix}google-parent-${n}`, email: `parent${n}@example.com`, role: "grownUp" });
  const family = await Class.create({ code: `BCDF234${n}`, owner: parent._id, main: true, kidCount: 1 });
  const kid = await createUser({
    id: `${prefix}kid-0000000${n}-0000-0000-0000-000000000000`,
    firstName: "Brave Otter",
    lastName: undefined,
    email: undefined,
    role: "kid",
    classId: family._id,
  } as never);
  return { family, kid };
};
const pause = (family: { _id: Types.ObjectId }, paused = true) => Class.updateOne({ _id: family._id }, { $set: { paused } });
const worrying = (sentence: { _id: Types.ObjectId; show: string }) =>
  ReviewSuggestion.create({ sentence: sentence._id, show: sentence.show, verdict: "unsure", reasons: ["worrying"], decidedBy: "rules" });

afterEach(() => vi.unstubAllEnvs());

describe.each([["Scribbles' own suggestions", "reviewer"], ["the review line's suggestions", "line"]])(
  "the Teacher page with a paused family (%s)",
  (_what, source) => {
    it("leaves its sentences off the queue and out of both counts, and never hides a Google student's", async () => {
      vi.stubEnv("SUGGESTIONS_FROM", source);
      const admin = await createAdmin();
      const student = await createUser();
      const { family, kid } = await setUp();
      await createSentence(student, { show: "from a student" });
      await worrying(await createSentence(kid, { show: "from the kid" }));
      expect(showsIn(await as(admin).queue()).sort()).toEqual(["from a student", "from the kid"]);
      expect((await as(admin).count()).body.waiting).toBe(2);

      await pause(family);

      expect(showsIn(await as(admin).queue())).toEqual(["from a student"]);
      expect((await as(admin).count()).body).toEqual({ checkIn: 0, waiting: 1 });

      await pause(family, false);

      expect(showsIn(await as(admin).queue()).sort()).toEqual(["from a student", "from the kid"]);
      expect((await as(admin).count()).body.waiting).toBe(2);
    });
  }
);

describe("the Teacher page with a paused family", () => {
  it("counts a worrying sentence again after the unpause", async () => {
    const admin = await createAdmin();
    const { family, kid } = await setUp();
    await worrying(await createSentence(kid, { show: "from the kid" }));
    expect((await as(admin).count()).body).toEqual({ checkIn: 1, waiting: 1 });

    await pause(family);
    expect((await as(admin).count()).body).toEqual({ checkIn: 0, waiting: 0 });

    await pause(family, false);
    expect((await as(admin).count()).body).toEqual({ checkIn: 1, waiting: 1 });
  });

  it("only leaves out the paused family, not another one", async () => {
    const admin = await createAdmin();
    const { family, kid } = await setUp(1);
    const { kid: other } = await setUp(2);
    await createSentence(kid, { show: "paused" });
    await createSentence(other, { show: "not paused" });

    await pause(family);

    expect(showsIn(await as(admin).queue())).toEqual(["not paused"]);
  });

  it("keeps the test teacher's and a real teacher's lists apart, paused or not", async () => {
    const real = await createAdmin();
    const testTeacher = await createAdmin({ id: `${TEST_ACCOUNT_PREFIX}admin`, email: "qa@example.com" });
    const { family, kid } = await setUp(1);
    const { kid: testKid } = await setUp(2, TEST_ACCOUNT_PREFIX);
    await createSentence(kid, { show: "real" });
    await createSentence(testKid, { show: "test" });

    await pause(family);

    expect(showsIn(await as(real).queue())).toEqual([]);
    expect(showsIn(await as(testTeacher).queue())).toEqual(["test"]);
  });

  it.each([["approve"], ["redo"]])(
    "doesn't let a card loaded before the pause %s the sentence: the page gets 409, and nothing changes",
    async (status) => {
      const admin = await createAdmin();
      const { family, kid } = await setUp();
      const sentence = await createSentence(kid, { show: "from the kid" });
      const before = await Sentence.collection.findOne({ _id: sentence._id });
      await pause(family);

      const res = await as(admin).decide({ status, sentence: asReviewed(sentence), ...(status === "redo" ? { tip: "hear" } : {}) });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: REVIEW_STALE });
      expect(await Sentence.collection.findOne({ _id: sentence._id })).toEqual(before);
    }
  );

  it("still decides a Google student's sentence while a family is paused, and the list that comes back leaves the family out", async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const { family, kid } = await setUp();
    const theirs = await createSentence(student, { show: "from a student" });
    await createSentence(kid, { show: "from the kid" });
    await pause(family);

    const res = await as(admin).decide({ status: "approve", sentence: asReviewed(theirs) });

    expect(res.status).toBe(201);
    expect(res.body).toEqual([]);
    expect((await Sentence.findById(theirs._id).lean())?.approved).toBe(true);
  });

  it.each([["approve", { approved: true }], ["redo", { toRedo: true, tip: "hear" as const }]])(
    "doesn't take back a decision (%s) about a paused family's sentence, and says why",
    async (status, decided) => {
      const admin = await createAdmin();
      const { family, kid } = await setUp();
      const sentence = await createSentence(kid, { show: "from the kid", ...decided });
      const before = await Sentence.collection.findOne({ _id: sentence._id });
      await pause(family);

      const res = await as(admin).undo({ status, sentence: asReviewed(sentence) });

      expect(res.status).toBe(409);
      expect(res.body).toEqual({ message: UNDO_PAUSED, paused: true });
      expect(await Sentence.collection.findOne({ _id: sentence._id })).toEqual(before);
      // It is still among the decisions, to take back after the unpause
      expect(showsIn(await as(admin).decisions())).toEqual(["from the kid"]);

      await pause(family, false);
      expect((await as(admin).undo({ status, sentence: asReviewed(sentence) })).status).toBe(201);
    }
  );

  it("leaves the paused family out of the queue an undo sends back", async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const { family, kid } = await setUp();
    const theirs = await createSentence(student, { show: "from a student", approved: true });
    await createSentence(kid, { show: "from the kid" });
    await pause(family);

    const res = await as(admin).undo({ status: "approve", sentence: asReviewed(theirs) });

    expect(res.status).toBe(201);
    expect(res.body.queue.map((each: { show: string }) => each.show)).toEqual(["from a student"]);
  });

  it("leaves a paused family's sentence byte for byte the same, whatever a teacher presses meanwhile", async () => {
    const admin = await createAdmin();
    const { family, kid } = await setUp();
    const waiting = await createSentence(kid, { show: "waiting", title: "day1" });
    const approved = await createSentence(kid, { show: "approved", title: "day2", approved: true });
    const stored = () => Sentence.collection.find({ GID: kid.id }).sort({ _id: 1 }).toArray();
    const before = await stored();

    await pause(family);
    await as(admin).decide({ status: "approve", sentence: asReviewed(waiting) });
    await as(admin).decide({ status: "redo", sentence: asReviewed(waiting), tip: "hear" });
    await as(admin).undo({ status: "approve", sentence: asReviewed(approved) });
    await pause(family, false);

    expect(await stored()).toEqual(before);
  });
});

describe("the family tag on a waiting sentence", () => {
  it("is the same for one family's sentences, differs between families, and a Google student's has none", async () => {
    const admin = await createAdmin();
    const student = await createUser();
    const { kid } = await setUp(1);
    const { kid: other } = await setUp(2);
    await createSentence(student, { show: "student" });
    await createSentence(kid, { show: "one", title: "day1" });
    await createSentence(kid, { show: "two", title: "day2" });
    await createSentence(other, { show: "other" });

    const res = await as(admin).queue();

    const tagOf = Object.fromEntries(res.body.map((each: { show: string; familyTag?: string }) => [each.show, each.familyTag]));
    expect(tagOf.one).toMatch(/^Family [BCDFGHJKMNPQRSTVWXYZ2-9]{4}$/);
    expect(tagOf.two).toBe(tagOf.one);
    expect(tagOf.other).toMatch(/^Family [BCDFGHJKMNPQRSTVWXYZ2-9]{4}$/);
    expect(tagOf.other).not.toBe(tagOf.one);
    expect(tagOf.student).toBeUndefined();
    // Nothing else about the family: not its id, its code or its grown-up
    const fromKid = res.body.find((each: { show: string }) => each.show === "one");
    expect(fieldsOf(fromKid)).toEqual([...SENTENCE_FIELDS, "author", "familyTag"].sort());
    expect(JSON.stringify(res.body)).not.toMatch(/BCDF234|parent|classId/);
  });

  it("comes with the review line's suggestions too", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    const admin = await createAdmin();
    const { kid } = await setUp();
    await createSentence(kid, { show: "one" });

    expect((await as(admin).queue()).body[0].familyTag).toMatch(/^Family /);
  });

  it("only counts a kid as a family's: a student who somehow has a family is never hidden, refused or tagged", async () => {
    const admin = await createAdmin();
    const { family } = await setUp();
    const student = await createUser({ classId: family._id } as never);
    const sentence = await createSentence(student, { show: "from a student" });
    await pause(family);

    const res = await as(admin).queue();

    expect(showsIn(res)).toEqual(["from a student"]);
    expect(res.body[0]).not.toHaveProperty("familyTag");
    expect((await as(admin).decide({ status: "approve", sentence: asReviewed(sentence) })).status).toBe(201);
  });

  it("is never on a recent decision; back in the queue after an undo, it has its tag again", async () => {
    const admin = await createAdmin();
    const { kid } = await setUp();
    const sentence = await createSentence(kid, { show: "one", approved: true });

    expect((await as(admin).decisions()).body[0]).not.toHaveProperty("familyTag");
    const undone = await as(admin).undo({ status: "approve", sentence: asReviewed(sentence) });
    expect(undone.body.decisions).toEqual([]);
    // Back in the queue, it has its tag again
    expect(undone.body.queue[0].familyTag).toMatch(/^Family /);
  });
});
