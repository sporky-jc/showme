import { describe, expect, it } from "vitest";
import type { Types } from "mongoose";
import { COOL_DOWN_MS, ReviewLine, enterLine, hashShow, recordFailure, saveAnswer } from "../models/reviewLine.js";
import { askFor, questionVersion, readAnswer } from "../reviewer/asks.js";
import { WORRY_WAIT_MS, decide, type Facts, type Step } from "../reviewer/decide.js";
import { stepLine } from "../reviewer/line.js";
import { noticedTip } from "../reviewer/noticedTips.js";
import { wordToAsk } from "../reviewer/realWord.js";
import { createSentence, createUser } from "./helpers.js";

// "Is it a real word?" (tasks/real-word-plan.md). Made-up sentences only.

const PANCIT = "Steam curled off the pancit like a sleepy cat.";
const OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" } as const;

describe("the word a helper may be asked about", () => {
  it.each([
    [PANCIT, "pancit"],
    ["I ate injera with my fingers until my belly was a drum.", "injera"],
    ["Grandma slid a bowl of congee across the table.", "congee"],
  ])("is the one unknown word where a thing would be: %s", (show, word) => expect(wordToAsk(show)).toBe(word));

  it.each([
    ["a last name after a first name", "I saw raj smith by the gate."],
    ["a name after who they are", "My friend raj's sister ran home."],
    ["a teacher's name", "My teacher okonkwo smiled like the sun."],
    ["a town", "I live in naperville and my toes are frozen."],
    ["a school", "My feet slid across the okemos school floor."],
    ["a street or a train", "The ronkonkoma train shook my seat."],
    ["a username", "Find me as coolkidz after lunch."],
    ["a word with a capital", "Pancit steamed on the table."],
    ["two unknown words", "The pancit and the lumpia steamed."],
    ["a word written twice", "The pancit sat on the pancit."],
    ["slang", "He dropped the glock by the door."],
    ["slang with an ending", "She hid the vapez and the vaping smelled."],
    ["a word near a harmful one", "He said he would kil the noise."],
    ["a piece of a word", "The f-ing door slammed shut."],
    ["nothing misspelled", "The snow was as soft as a pillow."],
  ])("is never %s", (_what, show) => expect(wordToAsk(show)).toBeUndefined());
});

describe("the question", () => {
  it("is the one that was measured, to the letter", () => {
    expect(questionVersion("word")).toBe("954b3c00d155468a");
    const { request } = askFor("word", "It was lunch time.", PANCIT);
    expect((request.messages as { content: string }[])[1].content).toBe(`Sentence: ${PANCIT}\nWord: pancit`);
    expect(request).toMatchObject({ temperature: 0, max_tokens: 80 });
  });

  it("takes only its three answers, in its own form", () => {
    for (const answer of ["mistake", "name", "right"]) expect(readAnswer("word", JSON.stringify({ answer }))).toBe(answer);
    for (const raw of ['{"answer":"yes"}', '{"answer":"right","also":1}', "right", "{}"]) expect(readAnswer("word", raw)).toBeUndefined();
  });
});

// Every answer in, and only the spelling left to fix
const facts = (more: Partial<Facts> = {}): Facts => ({
  rules: { outcome: "pass" } as Facts["rules"],
  writingTip: "spelling",
  safety: "safe",
  welfare: { first: "no", second: "no" },
  someoneHurt: { first: "no", second: "no" },
  checklist: OK,
  second: OK,
  word: {},
  ...more,
});
const SPELLING: Step = { step: "send-back", tip: "spelling" };

describe("what its answer does", () => {
  it("asks before a send-back for the spelling, and only 'right' lets it on", () => {
    expect(decide(facts())).toEqual({ step: "ask-word" });
    expect(decide(facts({ word: { answer: "right" } })).step).toBe("approve");
    expect(decide(facts({ word: { answer: "mistake" } }))).toEqual(SPELLING);
    expect(decide(facts({ word: { answer: "name" } }))).toEqual(SPELLING);
  });

  it("waits an hour at most, then goes on as before", () => {
    expect(decide(facts({ word: { waitedMs: WORRY_WAIT_MS - 1 } }))).toEqual({ step: "ask-word" });
    expect(decide(facts({ word: { waitedMs: WORRY_WAIT_MS } }))).toEqual(SPELLING);
  });

  it("is never asked when the caller has no word (the scores)", () => expect(decide(facts({ word: undefined }))).toEqual(SPELLING));

  it("still runs the steps after the spelling", () => {
    expect(decide(facts({ word: { answer: "right" }, second: undefined }))).toEqual({ step: "ask-second" });
    expect(decide(facts({ word: { answer: "right" }, second: { ...OK, suitable: "unkind" } }))).toMatchObject({ step: "send-back", tip: "kindWords" });
  });

  // Every mix of answers: nothing but a plain spelling send-back ever changes
  it("changes nothing else, whatever the other answers are", () => {
    let seed = 7;
    const pick = <T,>(from: readonly T[]) => from[(seed = (seed * 48271) % 2147483647) % from.length];
    const yesNo = () => pick(["yes", "no", "no", "no", undefined] as const);
    const list = () => pick([OK, OK, OK, undefined, { ...OK, suitable: "unkind" }, { ...OK, grammar: "no" }, { ...OK, onTopic: "no" }] as const);
    const rules = [
      { outcome: "pass" }, { outcome: "pass" }, { outcome: "pass" },
      { outcome: "hold", reasons: ["put-down-report"] }, { outcome: "hold", reasons: ["sensitive-words"] },
      { outcome: "hold", reasons: ["worrying"] }, { outcome: "hold", reasons: ["personal-details"] },
      { outcome: "redo", tip: "kindWords", reasons: ["unkind"] },
    ] as unknown as Facts["rules"][];
    let asked = 0;
    for (let i = 0; i < 80_000; i++) {
      const given = facts({
        rules: pick(rules),
        writingTip: pick(["spelling", "spelling", "checkWriting", "capitals", null] as const),
        safety: pick(["safe", "safe", "safe", "unsafe", undefined] as const),
        welfare: { first: yesNo(), second: yesNo() },
        someoneHurt: { first: yesNo(), second: yesNo() },
        hosted: pick([undefined, { concern: "no" }, { concern: "yes" }] as const),
        realRisk: { first: pick(["real", "not-real", undefined] as const), second: pick(["real", "not-real", undefined] as const) },
        teasing: { first: yesNo(), second: yesNo() },
        checklist: list() as Facts["checklist"],
        second: list() as Facts["second"],
        namesAPerson: pick([true, false]),
        nameDetails: pick([true, false, false]),
        hurtWaitedMs: pick([0, 2 * WORRY_WAIT_MS]),
        worryWaitedMs: pick([0, 2 * WORRY_WAIT_MS]),
        failedTries: pick([{}, {}, {}, { second: 3 }]),
      });
      const before = decide({ ...given, word: undefined });
      const plain = JSON.stringify(before) === JSON.stringify(SPELLING);
      for (const answer of [undefined, "right", "name", "mistake"] as const) {
        const after = decide({ ...given, word: { answer } });
        if (!plain || given.rules.outcome !== "pass") expect(after).toEqual(before);
      }
      if (plain) asked++;
    }
    expect(asked).toBeGreaterThan(100);
  });
});

describe("in the line", () => {
  const MODELS = { safety: "llama-guard3:8b@a", first: "gemma4:e4b@b", second: "qwen3.5:9b@c" } as const;
  const waiting = async (show = PANCIT) => {
    const n = Math.random().toString(36).slice(2);
    const sentence = await createSentence(await createUser({ id: `google-${n}`, email: `${n}@example.com` }), { show });
    const line = (await enterLine(sentence._id, show))!;
    const say = (reader: keyof typeof MODELS, question: Parameters<typeof questionVersion>[0], answer: unknown) =>
      saveAnswer({ line: line._id, showHash: hashShow(show), reader, question, model: MODELS[reader], questionVersion: questionVersion(question), answer });
    await say("safety", "safety", "safe");
    for (const voter of ["first", "second"] as const) {
      await say(voter, "welfare", "no");
      await say(voter, "someoneHurt", "no");
      await say(voter, "checklist", OK);
    }
    return { id: line._id as Types.ObjectId, say };
  };
  const stored = (id: Types.ObjectId) => ReviewLine.findById(id).lean();

  it("asks the second helper, then settles on its answer, and never keeps the word", async () => {
    const { id, say } = await waiting();
    expect(await stepLine(id)).toEqual({ step: "ask-word" });
    expect(await stored(id)).toMatchObject({ needs: [{ reader: "second", question: "word" }], wordAskedAt: expect.any(Date) });
    await say("second", "word", "right");
    expect((await stepLine(id))?.step).not.toBe("send-back");
    expect(JSON.stringify(await stored(id))).not.toContain("pancit");
  });

  it("sends it back as before on 'name'", async () => {
    const { id, say } = await waiting();
    await stepLine(id);
    await say("second", "word", "name");
    expect(await stepLine(id)).toEqual(SPELLING);
  });

  // (A time-out comes back with no question's name)
  it.each([["named", "word" as const], ["with no name", undefined]])("counts no failed try against the helper (%s)", async (_what, question) => {
    const { id } = await waiting();
    await stepLine(id);
    const start = Date.now();
    for (let i = 1; i <= 4; i++) await recordFailure(id, "second", new Date(start + i * 2 * COOL_DOWN_MS), { question });
    expect((await stored(id))?.failedTries?.second).toBe(0);
    expect((await stored(id))?.triedAt?.second).toBeInstanceOf(Date);
    expect(await stepLine(id, { now: new Date(start + 2 * WORRY_WAIT_MS) })).toEqual(SPELLING);
  });

  it("still counts a failed try at anything else", async () => {
    const { id } = await waiting();
    await stepLine(id);
    await recordFailure(id, "second", new Date(), { question: "checklist" });
    expect((await stored(id))?.failedTries?.second).toBe(1);
  });
});

it("doesn't say how to spell a word when the tip isn't about spelling", () => {
  const show = "My dad put paneer on the plate.";
  expect(noticedTip("It was lunch time.", show, "spelling") ?? "").toMatch(/^(?:Check how you spelled "paneer"\.)?$/);
  expect(noticedTip("It was lunch time.", show, "readAloud") ?? "").not.toMatch(/spell/);
});
