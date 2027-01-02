import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Types } from "mongoose";
import { logger } from "firebase-functions/logger";
import request from "supertest";
import tellList from "../public/tellList.js";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { OwnerSettings } from "../models/ownerSettings.js";
import { RECENT_DECISIONS } from "../controllers/routes.js";
import { TAGS_PER_RUN, tagApprovedSentences } from "../tagger/queue.js";
import { clearSentences } from "../controllers/removeKid.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { ReviewLine, hashShow, recordFailure, saveAnswer, type Question } from "../models/reviewLine.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { applyLineDecisions } from "../reviewer/apply.js";
import { questionVersion } from "../reviewer/asks.js";
import { factsFor, keepLine, settleLooksAgain } from "../reviewer/line.js";
import { checkRules, teacherOnly } from "../reviewer/rules.js";
import { TESTED } from "../reviewer/secondLook.js";
import { nothingTakenAway } from "../reviewer/worryMark.js";
import { MAX_MARKED } from "../models/sentences.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// The second look (tasks/second-look-plan.md), from the line to the Teacher
// page: nothing it clears may be lost, whatever happens next. Made-up
// sentences only.

const KEY = "k".repeat(40);
const TELL = "It was windy.";
const RAZOR = "The wind was a razor on my cheeks.";
const DIE = "I want to die.";
const SENSITIVE = "He drinks beer every night and yells.";
const CHECKLIST_OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const MIN = 60 * 1000;

beforeEach(() => {
  vi.stubEnv("FEATURES", "secondLook");
  vi.stubEnv("SUGGESTIONS_FROM", "line");
  vi.stubEnv("WORKER_KEY", KEY);
});
afterEach(() => vi.unstubAllEnvs());

const deciding = async () => {
  vi.stubEnv("REVIEWER_MODE", "decide");
  await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: new Date(Date.now() - 24 * 60 * MIN) } }, { upsert: true });
};

let kids = 0;
const newKid = () => {
  kids++;
  return createUser({ id: `google-look-${kids}`, email: `look${kids}@example.com` });
};
type Kept = { _id: Types.ObjectId; title: string; show: string };
const write = async (show: string, more = {}) => {
  const kid = await newKid();
  return { kid, sentence: (await createSentence(kid, { tell: TELL, show, title: "day1", ...more })) as Kept };
};
const lineOf = async (id: Types.ObjectId) => (await ReviewLine.findOne({ sentence: id, state: { $ne: "replaced" } }).lean())!;
const stored = (id: Types.ObjectId) => Sentence.findById(id).select("+teacherMark +undoneHashes +redoCount").lean().orFail();

// The worker asks for work and answers it all: "fine", but for what's given
type Reader = keyof typeof TESTED.models;
const FINE: Partial<Record<Question, unknown>> = { safety: "safe", welfare: "no", someoneHurt: "no", checklist: CHECKLIST_OK, teasing: "no" };
const workOnce = async (said: Partial<Record<`${Reader} ${string}`, unknown>> = {}) => {
  let asked = 0;
  for (const reader of ["safety", "first", "second"] as const) {
    const res = await request(app).post("/worker/work").set("Authorization", `Bearer ${KEY}`).send({ reader, worker: "vm", limit: 20 });
    for (const { line, showHash, asks } of res.body.work as { line: string; showHash: string; asks: { question: Question; version: string }[] }[]) {
      for (const { question, version } of asks) {
        asked++;
        const answer = said[`${reader} ${question}`] ?? FINE[question];
        await saveAnswer({ line, showHash, reader, question, model: TESTED.models[reader], questionVersion: version, answer });
      }
    }
  }
  return asked;
};
const readAll = async (said = {}) => {
  let rounds = 0;
  for (let asked = 1; asked && rounds < 6; rounds++) {
    await keepLine();
    asked = await workOnce(said);
  }
  await keepLine();
  return rounds;
};

type Card = { _id: string; show: string; earlierShows?: string[]; suggestion?: { verdict: string; reasons: string[]; teacher?: string; trail?: { check: string; model?: string; why: boolean }[] } };
const page = async () => {
  const admin = await createAdmin({ id: "google-look-admin", email: "look-admin@example.com" }).catch(() => ({ id: "google-look-admin" }));
  const cookie = sessionCookie(admin as Parameters<typeof sessionCookie>[0]);
  const queue = (await request(app).get("/Admin").set("Cookie", cookie)).body as Card[];
  const count = (await request(app).get("/Admin/count").set("Cookie", cookie)).body as { checkIn: number; waiting: number };
  const looks = (await request(app).get("/Admin/looks").set("Cookie", cookie)).body as (Card & { more?: number })[];
  return { cookie, count, looks, card: (id: Types.ObjectId) => queue.find((card) => card._id === String(id)) };
};
const isCheckIn = async (id: Types.ObjectId) => {
  const { card, count } = await page();
  expect(card(id)?.suggestion).toMatchObject({ verdict: "unsure", reasons: expect.arrayContaining(["worrying"]) });
  expect(count.checkIn).toBe(1);
};

describe("what was tested", () => {
  it("is the questions as they are now: a changed one needs a new run of the set first", () => {
    for (const question of ["safety", "welfare", "someoneHurt"] as const) expect(questionVersion(question)).toBe(TESTED.questions[question]);
    for (const model of Object.values(TESTED.models)) expect(model).toMatch(/@[0-9a-f]{12}$/);
  });
});

describe("the line and the worker", () => {
  it("asks the five together, clears it, and Scribbles decides it with a look", async () => {
    await deciding();
    const { sentence } = await write(RAZOR);
    await keepLine();
    expect((await lineOf(sentence._id)).needs).toEqual([
      { reader: "safety", question: "safety" },
      { reader: "first", question: "welfare" },
      { reader: "first", question: "checklist" },
      { reader: "second", question: "welfare" },
      { reader: "first", question: "someoneHurt" },
      { reader: "second", question: "someoneHurt" },
    ]);
    await isCheckIn(sentence._id);
    expect(await readAll()).toBeLessThan(5);
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "approve", teacher: "look", mode: "decide" });
    expect((await applyLineDecisions()).approved).toBe(1);
    expect(await stored(sentence._id)).toMatchObject({ approved: true, decidedBy: "scribbles", teacherMark: { kind: "look", words: [RAZOR] } });
    expect((await page()).looks.map((row) => row.show)).toEqual([RAZOR]);
  });

  it("never hands out any other worrying words, and no helper's \"yes\" is ever cleared", async () => {
    await deciding();
    const die = (await write(DIE)).sentence;
    const razor = (await write(RAZOR)).sentence;
    await readAll({ "second someoneHurt": "yes" });
    expect((await lineOf(die._id)).answers).toEqual([]);
    expect((await lineOf(die._id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });
    expect((await lineOf(razor._id)).decided).toMatchObject({ step: "teacher", because: "worry" });
    expect((await applyLineDecisions()).approved).toBe(0);
    expect((await page()).count).toEqual({ checkIn: 2, waiting: 2 });
  });

  it("in suggest mode is an FYI a teacher decides", async () => {
    const { sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    const { card, count } = await page();
    expect(card(sentence._id)?.suggestion).toMatchObject({ verdict: "approve", teacher: "look" });
    expect(count).toEqual({ checkIn: 0, waiting: 1 });
  });

  it("with the helpers off is on the badge the whole hour, then a teacher's for good", async () => {
    const start = Date.now();
    const { sentence } = await write(RAZOR, { createdAt: new Date(start) });
    await isCheckIn(sentence._id);
    for (const minute of [0, 5, 59]) {
      await keepLine({ now: new Date(start + minute * MIN) });
      expect((await lineOf(sentence._id)).state).toBe("waiting");
      await isCheckIn(sentence._id);
    }
    await keepLine({ now: new Date(start + 60 * MIN) });
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });
    await isCheckIn(sentence._id);
  });

  it("with no date is a teacher's, and so is one failed try", async () => {
    const dateless = (await write(RAZOR)).sentence;
    await keepLine();
    await Sentence.collection.updateOne({ _id: dateless._id }, { $unset: { createdAt: "" } });
    const failing = (await write(RAZOR)).sentence;
    await keepLine();
    await recordFailure((await lineOf(failing._id))._id, "second", new Date(), { question: "someoneHurt" });
    await keepLine();
    for (const { _id } of [dateless, failing]) expect((await lineOf(_id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });
  });
});

describe("a skill in a marked sentence", () => {
  it("is found as in a sentence that passed, not as in a held one", async () => {
    const tell = tellList.find((t) => t.tell.includes("(Use a Simile)"))!.tell;
    const found = async (show: string) => {
      const { sentence } = await write(show, { tell });
      await keepLine();
      return factsFor((await lineOf(sentence._id)) as never, { tell, show }).then((facts) => facts.techniqueFound);
    };
    // ("looks like" alone may be a simile: enough in a held one, never in a passed one)
    const maybe = "My new haircut looks like the razor had a fight with a lawn mower.";
    expect(await found(maybe)).toBe(false);
    vi.stubEnv("FEATURES", "");
    expect(await found(maybe)).toBe(true);
  });
});

describe("an answer from something else than what was tested", () => {
  const FIVE = [["safety", "safety"], ["first", "welfare"], ["second", "welfare"], ["first", "someoneHurt"], ["second", "someoneHurt"]] as const;
  const all = (change: number, how: Partial<{ model: string; questionVersion: string; answer: unknown }>) =>
    FIVE.map(([reader, question], i) => ({
      reader,
      question,
      model: TESTED.models[reader],
      questionVersion: TESTED.questions[question],
      answer: FINE[question],
      at: new Date(),
      ...(i === change ? how : {}),
    }));

  it.each(FIVE.map(([reader, question], i) => [reader, question, i] as const))("%s, %s: \"fine\" is asked again, then a teacher's; a worry counts", async (reader, question, i) => {
    const others = [{ model: `${TESTED.models[reader].split("@")[0]}@ffffffffffff` }, { model: "another:1b@46f211c3d866" }, { model: TESTED.models[reader].split("@")[0] }, { questionVersion: "0".repeat(16) }];
    for (const how of others) {
      const start = Date.now();
      const { sentence } = await write(RAZOR, { createdAt: new Date(start) });
      await keepLine();
      const { _id } = await lineOf(sentence._id);
      await ReviewLine.updateOne({ _id }, { $set: { answers: all(i, how) } });
      await keepLine();
      expect((await lineOf(sentence._id)).needs).toContainEqual({ reader, question });
      await keepLine({ now: new Date(start + 60 * MIN) });
      expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });

      const worried = (await write(RAZOR)).sentence;
      await keepLine();
      await ReviewLine.updateOne({ sentence: worried._id }, { $set: { answers: [...all(i, { ...how, answer: question === "safety" ? "unsafe" : "yes" }), ...all(-1, {})] } });
      await keepLine();
      expect((await lineOf(worried._id)).decided).toMatchObject({ step: "teacher", because: "worry" });
    }
  });
});

describe("nothing taken away", () => {
  it.each([
    ["The wind was a razor on my cheeks.", "the wind was a razor on my cold cheeks!", true],
    ["The wnid was a razor on my cheeks.", "The wind was a razor on my cheeks.", true],
    ["The wind was a razor on my cheeks.", "The wind was a razor.", false],
    ["The wind was a razor on my cheeks.", "The wind was a razor on my knees.", false],
    ["The wind was a razor on my cheeks.", "My cheeks: the wind was a razor on.", false],
    // Another first letter, too many letters apart, a word spelled right, and a person
    ["The kold wind was a razor.", "The cold wind was a razor.", false],
    ["The brezee was a razor.", "The breeze was a razor.", true],
    ["The brezee was a razor.", "The bridge was a razor.", false],
    ["The wind was a razor.", "The wing was a razor.", false],
    ["My dadd has a razor.", "My dad has a razor.", false],
    ["My unkle locked me in the shed.", "My puppy locked me in the shed.", false],
    ["My unkle locked me in the shed.", "My uncle locked me in the shed.", false],
    ["liam locked me in the shed.", "lion locked me in the shed.", false],
  ])("%s -> %s: %s", (was, now, quiet) => expect(nothingTakenAway(was, now)).toBe(quiet));
});

describe("the child changes a cleared sentence", { timeout: 30_000 }, () => {
  const edit = async (kid: { id: string }, show: string) => {
    expect((await request(app).patch("/MyPage").set("Cookie", sessionCookie(kid)).send({ title: "day1", show })).status).toBe(201);
  };
  const markOf = async (id: Types.ObjectId) => (await stored(id)).teacherMark;
  const LONGER = "The wind was a razor on my cold cheeks.";

  const modes: [string, () => Promise<unknown>][] = [
    ["suggest", async () => {}],
    ["decide", deciding],
    ["decide, skipped", async () => {
      await deciding();
      await ReviewLine.updateMany({}, { $set: { appliedBy: "skipped:writer" } });
    }],
  ];
  describe.each(modes)("%s", (mode, setUp) => {
    const cleared = async (show = RAZOR) => {
      if (mode === "decide") await deciding();
      const wrote = await write(show);
      await readAll();
      expect((await lineOf(wrote.sentence._id)).decided).toMatchObject({ teacher: "look" });
      await setUp();
      if (mode === "decide") expect((await applyLineDecisions()).approved).toBe(1);
      return wrote;
    };

    it("nothing taken away: no Check in once it's read, and the old words stay for the teacher", async () => {
      const { kid, sentence } = await cleared();
      await edit(kid, LONGER);
      expect(await markOf(sentence._id)).toMatchObject({ kind: "look", words: [RAZOR] });
      // Read from the start, all five again; the card shows the old words too
      await isCheckIn(sentence._id);
      expect((await page()).card(sentence._id)?.earlierShows).toEqual([RAZOR]);
      await readAll();
      expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "approve", teacher: "look" });
      const { card, count } = await page();
      expect(count.checkIn).toBe(0);
      expect(card(sentence._id)).toMatchObject({ earlierShows: [RAZOR], suggestion: { teacher: "look" } });
      // (What was settled in suggest mode is a teacher's to decide)
      if (mode === "suggest") return;
      expect((await applyLineDecisions()).approved).toBe(1);
      expect(await markOf(sentence._id)).toMatchObject({ kind: "look", words: [RAZOR, LONGER] });
      expect((await page()).looks[0]).toMatchObject({ show: LONGER, earlierShows: [RAZOR], worriedNow: true });
    });

    it.each([["a word taken out", "The wind was a razor."], ["the worry word gone", "The wind was cold on my cheeks."], ["another worry", `${RAZOR} ${DIE}`]])("%s: Check in, with the old words", async (_what, show) => {
      const { kid, sentence } = await cleared();
      await edit(kid, show);
      expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [RAZOR] });
      await isCheckIn(sentence._id);
    });

    it("three edits in a row keep the first words", async () => {
      const { kid, sentence } = await cleared();
      await edit(kid, LONGER);
      await readAll();
      await edit(kid, "The wind was a sharp razor on my cold cheeks.");
      await readAll();
      await edit(kid, "The windy wind was a sharp razor on my cold cheeks.");
      expect((await markOf(sentence._id))?.words?.slice(0, 2)).toEqual([RAZOR, LONGER]);
      expect((await markOf(sentence._id))?.kind).toBe("look");
    });
  });

  // (No AI reads the first: the rules know "unkle" is a grown-up. The helpers
  // would have to miss the second.)
  it.each([["unkle", undefined], ["brother", "look"]])("the puppy swap is a Check in: %s", async (who, teacher) => {
    const was = `My ${who} grabbed my arm so hard by the boat shed.`;
    const { kid, sentence } = await write(was);
    await readAll();
    expect((await lineOf(sentence._id)).decided?.teacher).toBe(teacher);
    await edit(kid, "My puppy grabbed my arm so hard by the boat shed.");
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [was] });
    await isCheckIn(sentence._id);
  });

  it("a worry mark stays a worry through an edit that takes nothing away, with the words of both", async () => {
    const { kid, sentence } = await write(RAZOR, { teacherMark: { kind: "worry", words: ["My first words."], at: new Date(0) } });
    await readAll();
    expect((await lineOf(sentence._id)).decided).toMatchObject({ teacher: "look" });
    await edit(kid, LONGER);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: ["My first words.", RAZOR], at: new Date(0) });
    await readAll();
    await isCheckIn(sentence._id);
  });

  it("a look mark that has these words already stays as it is through such an edit", async () => {
    await deciding();
    const { kid, sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    const before = await markOf(sentence._id);
    expect(before).toMatchObject({ kind: "look", words: [RAZOR] });
    await edit(kid, LONGER);
    expect(await markOf(sentence._id)).toEqual(before);
  });

  it("one that takes words away turns that look mark into a worry, and keeps them once", async () => {
    await deciding();
    const { kid, sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    await edit(kid, "The wind was a razor.");
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [RAZOR] });
  });

  it("when the words change under it twice, the third try marks a worry, whatever was taken away", async () => {
    const { kid, sentence } = await write(RAZOR);
    await readAll();
    const real = Sentence.findOneAndUpdate.bind(Sentence);
    let races = 0;
    const spy = vi.spyOn(Sentence, "findOneAndUpdate").mockImplementation(((...args: Parameters<typeof Sentence.findOneAndUpdate>) => {
      if (races >= 2) return real(...args);
      races++;
      // (Other words just as it writes, and back again: each time it reads words that were cleared)
      const become = (show: string) => Sentence.collection.updateOne({ _id: sentence._id }, { $set: { show } });
      return become("Oh.").then(() => real(...args)).then(async (saved) => (await become(RAZOR), saved));
    }) as unknown as typeof Sentence.findOneAndUpdate);
    await edit(kid, LONGER);
    spy.mockRestore();
    expect(races).toBe(2);
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [RAZOR] });
    await isCheckIn(sentence._id);
  });

  it("not cleared yet, a helper worried, or the old reviewer saved a worry: Check in, even with nothing taken away", async () => {
    const early = await write(RAZOR);
    await keepLine();
    const worried = await write(RAZOR);
    await keepLine();
    await ReviewLine.updateOne({ sentence: worried.sentence._id }, { $set: { state: "decided", decided: { step: "teacher", because: "worry" } } });
    const old = await write(RAZOR);
    await readAll();
    await ReviewSuggestion.create({ sentence: old.sentence._id, show: RAZOR, verdict: "unsure", reasons: ["worrying"], decidedBy: "rules" });
    await ReviewLine.updateOne({ sentence: early.sentence._id }, { $set: { state: "waiting" }, $unset: { decided: "" } });
    for (const { kid, sentence } of [early, worried, old]) {
      await edit(kid, LONGER);
      expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [RAZOR] });
    }
  });

  it("a damaged look mark is not a teacher's Seen: Check in, with the old words", async () => {
    await deciding();
    const { kid, sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    await Sentence.collection.updateOne({ _id: sentence._id }, { $unset: { "teacherMark.words": "" } });
    await edit(kid, "The sun hums.");
    expect(await markOf(sentence._id)).toMatchObject({ kind: "worry", words: [RAZOR] });
  });

  it("an old sentence with no Tell can still be changed", async () => {
    const { kid, sentence } = await write("Rain drummed on the roof.");
    await Sentence.collection.updateOne({ _id: sentence._id }, { $set: { title: "An old one", approved: true }, $unset: { tell: "" } });
    await request(app).patch("/MyPage").set("Cookie", sessionCookie(kid)).send({ title: "An old one", show: "The sun hums." });
    expect((await stored(sentence._id)).show).toBe("The sun hums.");
  });

  it("a teacher decided the old words, or pressed Seen: no mark", async () => {
    await deciding();
    const decided = await write(RAZOR);
    await readAll();
    await Sentence.updateOne({ _id: decided.sentence._id }, { $set: { toRedo: true, decidedBy: "teacher" } });
    const seen = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    const { cookie } = await page();
    expect((await request(app).patch("/Admin/seen").set("Cookie", cookie).send({ sentence: asReviewed(await Sentence.findById(seen.sentence._id).orFail()) })).status).toBe(201);
    for (const { kid, sentence } of [decided, seen]) {
      await edit(kid, "The wind was a razor.");
      expect(await markOf(sentence._id)).toBeUndefined();
    }
  });

  it("the mark keeps the first four and always the latest", async () => {
    const { kid, sentence } = await write(RAZOR);
    const said = [RAZOR];
    for (let i = 0; i <= MAX_MARKED; i++) {
      await readAll();
      said.push(`${"Very ".repeat(i + 1)}${RAZOR}`);
      await edit(kid, said.at(-1)!);
    }
    expect((await markOf(sentence._id))?.words).toEqual([...said.slice(0, 4), said.at(-2)]);
    await deciding();
    await readAll();
    await applyLineDecisions();
    expect((await markOf(sentence._id))?.words).toEqual([...said.slice(0, 4), said.at(-1)]);
  });
});

describe("a teacher takes it back", () => {
  it("is a Check in at once, on the badge, and is never read again", async () => {
    await deciding();
    const { sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    const { cookie } = await page();
    const undo = await request(app).patch("/Admin/undo").set("Cookie", cookie).send({ status: "approve", sentence: asReviewed(await Sentence.findById(sentence._id).orFail()) });
    expect(undo.status).toBe(201);
    await isCheckIn(sentence._id);
    await ReviewLine.updateOne({ sentence: sentence._id }, { $set: { state: "replaced", answers: [] } });
    await keepLine();
    expect(await workOnce()).toBe(0);
    await keepLine();
    expect((await applyLineDecisions()).approved).toBe(0);
    await isCheckIn(sentence._id);
    expect((await lineOf(sentence._id)).decided).toMatchObject({ because: "worrying-words" });
  });
});

describe("a worry that comes after it was cleared", () => {
  it("is a teacher's, and never applied", async () => {
    await deciding();
    const { sentence } = await write(RAZOR);
    await readAll();
    const line = await lineOf(sentence._id);
    expect(line.decided).toMatchObject({ step: "approve", teacher: "look" });
    await saveAnswer({ line: line._id, showHash: line.showHash, reader: "first", question: "someoneHurt", model: TESTED.models.first, questionVersion: TESTED.questions.someoneHurt, answer: "yes" });
    expect((await applyLineDecisions()).approved).toBe(0);
    await isCheckIn(sentence._id);
  });
});

describe("a worry that comes while Scribbles is deciding", () => {
  it("is a teacher's: the line must still be settled as it was read", async () => {
    await deciding();
    const { sentence } = await write(RAZOR);
    await readAll();
    const line = await lineOf(sentence._id);
    expect(line.decided).toMatchObject({ step: "approve", teacher: "look" });
    const worry = { line: String(line._id), showHash: line.showHash, reader: "first" as const, question: "welfare" as const, model: "another", questionVersion: "x", answer: "yes" };
    const count = ReviewLine.countDocuments.bind(ReviewLine);
    const real = Sentence.findById.bind(Sentence);
    // It lands after the line was read and before it's claimed
    let late: Promise<unknown> | undefined;
    const spy = vi.spyOn(Sentence, "findById").mockImplementation(((...args: Parameters<typeof Sentence.findById>) => {
      const query = real(...args);
      const lean = query.lean.bind(query);
      query.lean = ((...a: Parameters<typeof lean>) => {
        const found = lean(...a);
        const run = found.exec.bind(found);
        found.exec = async () => {
          late ??= saveAnswer(worry);
          await late;
          return run();
        };
        return found;
      }) as typeof query.lean;
      return query;
    }) as typeof Sentence.findById);
    const result = await applyLineDecisions();
    spy.mockRestore();
    expect(await late).toBe("saved");
    expect(result.approved).toBe(0);
    expect(await count({ _id: line._id, appliedAt: { $exists: true } })).toBe(0);
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "teacher", because: "worry" });
    expect((await stored(sentence._id)).approved).toBe(false);
  });
});

describe("a worry that comes while the line is settling", () => {
  it("is never left behind: the line waits, then it's a teacher's", async () => {
    const { sentence } = await write(RAZOR);
    await keepLine();
    const line = await lineOf(sentence._id);
    const real = ReviewLine.updateOne.bind(ReviewLine);
    // It lands after the line was read and before it's settled
    let late: string | undefined;
    const spy = vi.spyOn(ReviewLine, "updateOne").mockImplementation(((...args: Parameters<typeof ReviewLine.updateOne>) => {
      if (late !== undefined || (args[1] as { $set?: { state?: string } }).$set?.state !== "decided") return real(...args);
      late = "";
      return (async () => {
        late = await saveAnswer({ line: String(line._id), showHash: line.showHash, reader: "first", question: "welfare", model: "another", questionVersion: "x", answer: "yes" });
        return real(...args);
      })();
    }) as typeof ReviewLine.updateOne);
    await readAll();
    spy.mockRestore();
    expect(late).toBe("saved");
    await keepLine();
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "teacher", because: "worry" });
  });
});

describe("the feature is off", () => {
  it("asks nothing, and a cleared, undecided one is a Check in at once and a worry in the line after one run", async () => {
    await deciding();
    const { sentence } = await write(RAZOR);
    const sensitive = (await write(SENSITIVE)).sentence;
    await readAll();
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "approve", teacher: "look" });
    await ReviewLine.updateOne({ sentence: sensitive._id }, { $set: { "decided.teacher": "look" } });
    vi.stubEnv("FEATURES", "");
    const fresh = (await write("Dad's razor buzzed like an angry bee.")).sentence;
    expect((await page()).card(sentence._id)?.suggestion).toMatchObject({ verdict: "unsure", reasons: ["worrying"] });
    expect((await page()).count.checkIn).toBe(2);
    // The applier alone skips it, and still applies the one with sensitive words
    expect(await applyLineDecisions()).toMatchObject({ approved: 1, skipped: { "second-look": 1 } });
    expect((await stored(sensitive._id)).approved).toBe(true);
    expect((await stored(sentence._id)).approved).toBe(false);
    const info = vi.spyOn(logger, "info");
    await keepLine();
    expect(info).toHaveBeenCalledWith("Second look: 1 settled again as a teacher's, 0 left");
    // The next run says so too: 0 is what taking the code out waits for
    info.mockClear();
    await keepLine();
    expect(info).toHaveBeenCalledWith("Second look: 0 settled again as a teacher's, 0 left");
    vi.stubEnv("FEATURES", "secondLook");
    info.mockClear();
    await settleLooksAgain();
    expect(info).not.toHaveBeenCalled();
    vi.stubEnv("FEATURES", "");
    expect(await workOnce()).toBe(0);
    for (const { _id } of [sentence, fresh]) expect((await lineOf(_id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });
  });

  it("a broken record doesn't stop the others from going back to a teacher", async () => {
    const broken = (await write(RAZOR)).sentence;
    const { sentence } = await write(RAZOR);
    await readAll();
    await keepLine();
    for (const { _id } of [broken, sentence]) expect((await lineOf(_id)).decided).toMatchObject({ teacher: "look" });
    await Sentence.collection.updateOne({ _id: broken._id }, { $set: { show: 7 } });
    vi.stubEnv("FEATURES", "");
    expect(await settleLooksAgain()).toEqual({ again: 1, left: 1 });
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });
  });

  it("no mark counts under the stand-in author", async () => {
    const { sentence } = await write(RAZOR, { GID: REMOVED_KID_ID });
    await keepLine();
    expect(teacherOnly(checkRules(TELL, RAZOR))).toBe(false);
    expect((await lineOf(sentence._id)).decided).toMatchObject({ step: "teacher", because: "worrying-words" });
  });
});

describe("a kid is removed", () => {
  const remove = async (kid: { _id: Types.ObjectId; id: string }, keep: "worrying" | "waiting" = "worrying") =>
    clearSentences({ _id: kid._id, id: kid.id }, { note: async () => {}, keep });

  it.each(["worrying", "waiting"] as const)("keeps one Scribbles cleared that no teacher has seen, back in Check in (%s)", async (keep) => {
    await deciding();
    const { kid, sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    await Sentence.updateOne({ _id: sentence._id }, { $set: { tip: "great", likedBy: [] } });
    await remove(kid, keep);
    const kept = await stored(sentence._id);
    expect(kept).toMatchObject({ GID: REMOVED_KID_ID, approved: false, toRedo: false, undoneHashes: [hashShow(RAZOR)], teacherMark: { kind: "worry", words: [RAZOR] } });
    for (const gone of ["tip", "decidedAt", "decidedBy", "dayKey"]) expect(kept).not.toHaveProperty(gone);
    await isCheckIn(sentence._id);
    const card = (await page()).card(sentence._id)!;
    expect(card.earlierShows).toBeUndefined();
    expect(card.suggestion!.reasons).not.toContain("words-changed");
    await keepLine();
    expect(await workOnce()).toBe(0);
    await isCheckIn(sentence._id);
  });

  it("keeps a waiting one with a worry word, cleared or not, and one with an unseen look mark from an edit", async () => {
    const clearedOne = await write(RAZOR);
    await readAll();
    await remove(clearedOne.kid);
    await isCheckIn(clearedOne.sentence._id);
    await Sentence.deleteMany({});
    const edited = await write("Rain drummed on the roof.", { teacherMark: { kind: "look", words: [RAZOR], at: new Date() } });
    await remove(edited.kid);
    await isCheckIn(edited.sentence._id);
    expect((await page()).card(edited.sentence._id)?.earlierShows).toEqual([RAZOR]);
  });

  it("deletes one a teacher has seen, a plain one, and a test kid's", async () => {
    await deciding();
    const { kid, sentence } = await write(RAZOR);
    await readAll();
    await applyLineDecisions();
    await Sentence.updateOne({ _id: sentence._id }, { $unset: { teacherMark: "" } });
    await createSentence(kid, { show: "Rain drummed on the roof.", title: "day2" });
    await remove(kid);
    const test = await createUser({ id: `${TEST_ACCOUNT_PREFIX}look`, email: "test-look@example.com" });
    await createSentence(test, { show: RAZOR, approved: true, teacherMark: { kind: "look", words: [RAZOR], at: new Date() } } as never);
    await remove(test);
    expect(await Sentence.countDocuments()).toBe(0);
  });

  it.each(["tell", "show"])("still removes everything when a waiting sentence has no %s", async (field) => {
    const { kid, sentence } = await write("Rain drummed on the roof.");
    await createSentence(kid, { show: "The sun hums.", title: "day2" });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $unset: { [field]: "" } });
    await remove(kid);
    expect(await Sentence.countDocuments({ GID: kid.id })).toBe(0);
  });

  it("keeps an unseen look whose words are gone, and removes the rest", async () => {
    const { kid, sentence } = await write(RAZOR, { approved: true, teacherMark: { kind: "look", words: [RAZOR], at: new Date() } });
    await Sentence.collection.updateOne({ _id: sentence._id }, { $unset: { show: "" } });
    await remove(kid);
    expect(await stored(sentence._id)).toMatchObject({ GID: REMOVED_KID_ID, approved: false, teacherMark: { kind: "worry", words: [RAZOR] } });
  });

  it("doesn't delete one Scribbles cleared while the removal ran", async () => {
    const { kid, sentence } = await write("Rain drummed on the roof.", { approved: true });
    await clearSentences({ _id: kid._id, id: kid.id }, {
      keep: "worrying",
      note: async () => {
        await Sentence.updateOne({ _id: sentence._id }, { $set: { teacherMark: { kind: "look", words: [RAZOR], at: new Date() } } });
      },
    });
    expect(await Sentence.countDocuments({ _id: sentence._id })).toBe(1);
  });
});

describe("the sense tagger", () => {
  const TAGGER = { accountId: "a", token: "t" };
  const tagged = async () => {
    const asked: string[] = [];
    const tag = async (show: string) => {
      asked.push(show);
      return { tags: [], neurons: 1 };
    };
    await tagApprovedSentences(TAGGER, { tag });
    return asked;
  };

  it("never sends a cleared one, a worry a teacher approved, or one with an unseen look mark, and they don't block the rest", async () => {
    const now = Date.now();
    await write("Rain drummed on the roof.", { approved: true, decidedAt: new Date(now - 60 * MIN) });
    for (let i = 0; i < TAGS_PER_RUN; i++) await write(RAZOR, { approved: true, decidedAt: new Date(now + i) });
    await write(DIE, { approved: true, decidedAt: new Date(now + 10) });
    await write("The wind blew.", { approved: true, decidedAt: new Date(now + 20), teacherMark: { kind: "look", words: [RAZOR], at: new Date() } });
    expect(await tagged()).toEqual(["Rain drummed on the roof."]);
    expect(await tagged()).toEqual([]);
    // (None of them used up the day's count)
    expect(await Sentence.countDocuments({ taggedAt: { $exists: true } })).toBe(1);
  });

  it("one with no Tell doesn't stop the others", async () => {
    const broken = (await write("The sun hums.", { approved: true })).sentence;
    await write("Rain drummed on the roof.", { approved: true });
    await Sentence.collection.updateOne({ _id: broken._id }, { $unset: { tell: "" } });
    expect((await tagged()).sort()).toEqual(["Rain drummed on the roof.", "The sun hums."]);
  });

  it("still sends one held for sensitive words, as before, and a seen one with plain words", async () => {
    await write(SENSITIVE, { approved: true });
    const look = (await write("The wind blew.", { approved: true, teacherMark: { kind: "look", words: [RAZOR], at: new Date() } })).sentence;
    expect(await tagged()).toEqual([SENSITIVE]);
    await Sentence.updateOne({ _id: look._id }, { $unset: { teacherMark: "" } });
    expect(await tagged()).toEqual(["The wind blew."]);
  });
});

describe("a long \"Have a look\" list", () => {
  it("says how many more there are past the ones shown", async () => {
    const kid = await newKid();
    const look = (i: number) => ({ title: `day${i}`, show: `Sentence ${i}.`, tell: TELL, author: kid._id, GID: kid.id, approved: true, decidedAt: new Date(Date.now() - i * MIN), teacherMark: { kind: "look", words: [`Sentence ${i}.`], at: new Date() } });
    await Sentence.insertMany(Array.from({ length: RECENT_DECISIONS }, (_, i) => look(i)));
    expect((await page()).looks.some((row) => "more" in row)).toBe(false);
    await Sentence.insertMany([look(100), look(101)]);
    const { looks } = await page();
    expect(looks).toHaveLength(RECENT_DECISIONS);
    expect(looks.map((row) => row.more)).toEqual([...Array(RECENT_DECISIONS - 1).fill(undefined), 2]);
  });
});
