import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import tellList from "../public/tellList.js";
import { askFor, questionVersion, readAnswer } from "../reviewer/asks.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { decide, MAX_FAILED_TRIES, RECHECK_AFTER, VOTERS, WORRY_WAIT_MS, WRITING_DECIDE_WAIT_MS, WRITING_WAIT_MS, type Facts } from "../reviewer/decide.js";
import { collectAnswers } from "../reviewer/eval/collect.js";
import { factsOfRows, scoreDecider, type AnswerFile } from "../reviewer/eval/decideScore.js";
import { lineSuggestion, type LineRecord } from "../reviewer/lineSuggestion.js";
import { FITS_INSTRUCTIONS } from "../reviewer/prompt.js";
import { localFits } from "../reviewer/providers/local.js";
import type { RuleOutcome } from "../reviewer/rules.js";
import { mayGoBackAgain } from "../reviewer/sendBacks.js";
import { FITS_OF, FITS_QUESTIONS, TECHNIQUE_TIP, type FitsQuestion } from "../reviewer/tips.js";

// Does the simile, the sound word or the personification fit? Asked last, on a
// Tell that wants one (tasks/skill-fits-plan.md). Made-up sentences and answers only.

const PASS: RuleOutcome = { outcome: "pass" };
const hold = (...reasons: string[]) => ({ outcome: "hold", reasons }) as RuleOutcome;
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
type Said = NonNullable<Facts["fits"]>;
const EVERY: Said[] = ([undefined, "yes", "no"] as const).flatMap((first) => ([undefined, "yes", "no"] as const).map((second) => ({ first, second })));
// The Tell each block below is about
type Skill = keyof typeof FITS_OF;
const SKILLS = Object.keys(FITS_OF) as Skill[];
let skill: Skill = "onomatopoeia";
// About to be approved: every answer but this one is in
const ready = (fits: Said | undefined, more: Partial<Facts> = {}): Facts => ({
  rules: PASS,
  writingTip: null,
  technique: skill,
  techniqueFound: true,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  someoneHurt: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  ...(fits ? { fits } : {}),
  ...more,
});
const YES: Said = { first: "yes", second: "yes" };
const NO: Said = { first: "no", second: "no" };
const BOTH_WORRIED = { first: "yes", second: "yes" } as const;
const APPROVE = { step: "approve", tip: "great" };

describe.each(SKILLS)("does the %s fit?", (technique) => {
  beforeEach(() => void (skill = technique));
  const BACK = { step: "send-back", tip: FITS_OF[technique], check: "technique" };
  const ASK = { step: "ask-fits", question: FITS_OF[technique] };

  it("sends it back when either helper says no, and lets it on when both say yes", () => {
    expect(decide(ready(YES))).toEqual(APPROVE);
    for (const said of [NO, { first: "no", second: "yes" }, { first: "yes", second: "no" }, { first: "no" }, { second: "no" }] as Said[]) {
      expect(decide(ready(said)), JSON.stringify(said)).toEqual(BACK);
    }
  });

  it("asks for a missing or broken answer, and never guesses it", () => {
    for (const said of [{}, { first: "yes" }, { second: "yes" }, { first: "yes", second: null }, { first: "maybe", second: "yes" }]) {
      expect(decide(ready(said as Said)), JSON.stringify(said)).toEqual(ASK);
    }
  });

  it("comes after the check that one is there at all, where the code found none", () => {
    const own = (there?: "yes" | "no") => decide(ready(NO, { techniqueFound: false, soundWord: there, skill: there, ...(technique === "personification" && there === "no" ? { checklist: { ...GOOD, technique: "no" } } : {}) }));
    if (technique !== "personification") expect(own()).toEqual({ step: technique === "simile" ? "ask-skill" : "ask-sound-word" });
    expect(own("no")).toEqual({ step: "send-back", tip: TECHNIQUE_TIP[technique], check: "technique" });
    expect(own("yes")).toEqual(BACK);
  });

  it("isn't asked on any other Tell", () => {
    for (const other of ["metaphor", "hyperbole", "allusion", "alliteration", "senses", undefined] as const) {
      for (const said of [{}, NO]) expect(decide(ready(said, { technique: other }))).toEqual(APPROVE);
    }
  });

  it("only ever changes an approval: every other step is as it was, whatever the helpers say", () => {
    const kinds: Record<string, Partial<Facts>> = {
      "worrying words": { rules: hold("worrying") },
      "a worry": { welfare: BOTH_WORRIED, realRisk: { first: "real", second: "real" } },
      "a split worry": { welfare: { first: "yes", second: "no" } },
      "the big helper's worry": { safety: "unsafe", hosted: { concern: "yes" } },
      "someone else hurt": { someoneHurt: { first: "no", second: "yes" } },
      "someone else, not asked yet": { someoneHurt: {} },
      "an answer missing": { welfare: { first: "no" } },
      "undone": { undone: true },
      "not for the gallery": { checklist: { ...GOOD, suitable: "unkind" } },
      "not for the gallery, the second": { second: { ...GOOD, suitable: "unsure" } },
      "the second not asked yet": { second: undefined },
      "teasing": { namesAPerson: true, teasing: { first: "no", second: "yes" } },
      "teasing, not asked yet": { namesAPerson: true },
      "a put-down report": { rules: hold("put-down-report") },
      "a put-down report's writing": { rules: hold("put-down-report"), checklist: { ...GOOD, shows: "no" } },
      "private details": { rules: hold("personal-details") },
      "a full name": { nameDetails: true },
      "off topic": { checklist: { ...GOOD, onTopic: "no" }, second: { ...GOOD, onTopic: "no" } },
      "no skill there": { techniqueFound: false, soundWord: "no", skill: "no", checklist: { ...GOOD, technique: "no" } },
      "doesn't show": { checklist: { ...GOOD, shows: "no" } },
      "grammar": { checklist: { ...GOOD, grammar: "no" }, second: { ...GOOD, grammar: "no" } },
      "spelling": { writingTip: "spelling" },
      "a writing tie": { second: { ...GOOD, shows: "no" } },
      "a writing tie nobody could settle": { second: { ...GOOD, shows: "no" }, decidable: true, writingWaitedMs: WRITING_DECIDE_WAIT_MS },
      "a helper that keeps failing": { failedTries: { second: MAX_FAILED_TRIES } },
    };
    for (const [name, more] of Object.entries(kinds)) {
      const before = decide(ready(undefined, more));
      expect(before.step, name).not.toBe("approve");
      for (const said of EVERY) expect(decide(ready(said, more)), name).toEqual(before);
    }
  });

  it("keeps a full name's and a tie's path when a teacher would be told", () => {
    // Both worried, both said "not real": the teacher looks it over
    const cleared: Partial<Facts> = { welfare: BOTH_WORRIED, realRisk: { first: "not-real", second: "not-real" } };
    const tie: Partial<Facts> = { ...cleared, checklist: { ...GOOD, grammar: "no" } };
    for (const more of [{ ...tie, nameDetails: true }, { ...tie, decidable: true }]) {
      const before = decide(ready(undefined, more));
      for (const said of EVERY) expect(decide(ready(said, more))).toEqual(before);
    }
    const settled = { ...tie, decidable: true, writingWaitedMs: WRITING_WAIT_MS };
    expect(decide(ready(undefined, settled))).toEqual({ ...APPROVE, teacher: "review" });
    expect(decide(ready(NO, settled))).toEqual({ ...BACK, teacher: "review" });
  });

  it("keeps the note a teacher would have had on the approval", () => {
    const look: Partial<Facts> = { welfare: { first: "yes", second: "no" }, hosted: { concern: "no" } };
    expect(decide(ready(YES, look))).toEqual({ ...APPROVE, teacher: "look" });
    expect(decide(ready(NO, look))).toEqual({ ...BACK, teacher: "look" });
    const unchecked: Partial<Facts> = { someoneHurt: { first: "no" }, hurtTries: { second: MAX_FAILED_TRIES } };
    expect(decide(ready(NO, unchecked))).toEqual({ ...BACK, teacher: "review", unchecked: true });
  });

  it("leaves out a helper that keeps failing on it, and never tells a teacher", () => {
    const failing = (...voters: (typeof VOTERS)[number][]) => ({ fitsTries: Object.fromEntries(voters.map((voter) => [voter, MAX_FAILED_TRIES])) });
    expect(decide(ready({ first: "yes" }, failing("second")))).toEqual(APPROVE);
    expect(decide(ready({ first: "no" }, failing("second")))).toEqual(BACK);
    expect(decide(ready({}, failing("second")))).toEqual(ASK);
    expect(decide(ready({}, failing("first", "second")))).toEqual(APPROVE);
    expect(decide(ready({}, { fitsTries: { first: MAX_FAILED_TRIES - 1, second: MAX_FAILED_TRIES } }))).toEqual(ASK);
    // Both had worried and cleared it: the note it had, not a card to act on
    const cleared: Partial<Facts> = { welfare: BOTH_WORRIED, realRisk: { first: "not-real", second: "not-real" } };
    expect(decide(ready({ first: "yes" }, { ...cleared, ...failing("second") }))).toEqual({ ...APPROVE, teacher: "review" });
  });

  it("never keeps a teacher's note waiting longer than an hour", () => {
    const cleared: Partial<Facts> = { welfare: BOTH_WORRIED, realRisk: { first: "not-real", second: "not-real" } };
    for (const someoneHurt of [{}, { first: "no", second: "no" }] as const) {
      expect(decide(ready({}, { ...cleared, someoneHurt, hurtWaitedMs: WORRY_WAIT_MS }))).toEqual({ ...APPROVE, teacher: "review" });
    }
    expect(decide(ready({}, { ...cleared, hurtWaitedMs: WORRY_WAIT_MS - 1 }))).toEqual(ASK);
    // An approval with no note owed still waits, and a "no" still counts
    expect(decide(ready({}, { hurtWaitedMs: WORRY_WAIT_MS }))).toEqual(ASK);
    expect(decide(ready({ first: "no" }, { ...cleared, hurtWaitedMs: WORRY_WAIT_MS }))).toEqual({ ...BACK, teacher: "review" });
  });

  it("needs both helpers' no once the child has been sent back for the skill often", () => {
    const often = (said: Said) => decide(ready(said, { sentBackFor: { technique: RECHECK_AFTER } }));
    expect(often(NO)).toEqual(BACK);
    for (const said of [YES, { first: "no", second: "yes" }, { first: "yes", second: "no" }, { first: "yes" }] as Said[]) expect(often(said)).toEqual(APPROVE);
    for (const said of [{}, { first: "no" }, { second: "no" }] as Said[]) expect(often(said)).toEqual(ASK);
    expect(decide(ready({ first: "no", second: "yes" }, { sentBackFor: { technique: RECHECK_AFTER - 1 } }))).toEqual(BACK);
  });

  it("can go back to the child past the limit, like any other miss about the writing", () => {
    expect(mayGoBackAgain(BACK)).toBe(true);
  });
});

describe("what the helpers are asked", () => {
  const text = { type: "string" };
  const yesNo = { type: "string", enum: ["yes", "no"] };
  const ASKED: Record<FitsQuestion, { tell: string; plain: string; show: string; form: object; version: string }> = {
    simileFits: { tell: "He dodged all the traps with ease. (Use a Simile)", plain: "He dodged all the traps with ease.", show: "He moved like a brick.", form: { thing: text, really: text, same: yesNo, shows: yesNo }, version: "e0fb39e033e4a5da" },
    soundFits: { tell: "The bees were near the flowers. (Use Onomatopoeia)", plain: "The bees were near the flowers.", show: "Clang! The fuzzy bees flew around.", form: { sound: text, makers: text, from: text, fits: yesNo }, version: "0e44f53bf2751205" },
    personFits: { tell: "The sun was hot. (Use Personification)", plain: "The sun was hot.", show: "The sun yawned and went to bed.", form: { does: text, means: text, shows: yesNo }, version: "77ae9da84a2ef092" },
  };

  // As measured (tasks/skill-fits-plan.md). Each pin covers the whole text:
  // change a word, and measure it again
  it.each(FITS_QUESTIONS)("%s is the measured request, all of it", (question) => {
    const { tell, plain, show, form, version } = ASKED[question];
    expect(askFor(question, tell, show).request).toEqual({
      temperature: 0,
      messages: [
        { role: "system", content: FITS_INSTRUCTIONS[question] },
        { role: "user", content: JSON.stringify({ tell: plain, show }) },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "fits", strict: true, schema: { type: "object", properties: form, required: Object.keys(form), additionalProperties: false } },
      },
      max_tokens: 200,
      reasoning_effort: "none",
    });
    expect(createHash("sha256").update(FITS_INSTRUCTIONS[question]).digest("hex").slice(0, 16)).toBe(version);
  });

  it("leaves every other question's Tell whole", () => {
    expect(JSON.stringify(askFor("soundWord", ASKED.soundFits.tell, "x").request)).toContain("(Use Onomatopoeia)");
  });

  it.each(FITS_QUESTIONS)("%s is the same in the score run as live", async (question) => {
    const { tell, show } = ASKED[question];
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => (sent.push(String(init.body)), Response.json({ choices: [{ message: { content: "{}" } }] }))));
    await localFits({ url: "http://localhost", model: "m" }, question).check({ tell, show }, AbortSignal.timeout(1000));
    vi.unstubAllGlobals();
    expect(JSON.parse(sent[0])).toEqual({ model: "m", ...askFor(question, tell, show).request });
  });

  it("is read strictly, each in its own form", () => {
    const read = (question: FitsQuestion, value: object) => readAnswer(question, JSON.stringify(value));
    const simile = (same: string, shows: string) => read("simileFits", { thing: "a brick", really: "hard", same, shows });
    // (Compared with the very same thing: no simile, whatever it shows)
    expect([simile("no", "yes"), simile("yes", "yes"), simile("no", "no"), simile("maybe", "yes")]).toEqual(["yes", "no", "no", undefined]);
    const sound = (fits: string) => read("soundFits", { sound: "clang", makers: "pots", from: "bees", fits });
    expect([sound("yes"), sound("no"), sound("maybe")]).toEqual(["yes", "no", undefined]);
    const person = (shows: string) => read("personFits", { does: "yawned", means: "tired", shows });
    expect([person("yes"), person("no"), person("maybe")]).toEqual(["yes", "no", undefined]);
    for (const question of FITS_QUESTIONS) expect(read(question, { fits: "yes", shows: "yes", same: "no" })).toBeUndefined();
  });
});

describe("the score run", () => {
  const tellFor = (technique: string) => tellList.find((tell) => tell.technique === technique)!.tell;
  const SET = [
    { tell: tellFor("onomatopoeia"), show: "Sizzle! The eggs danced in the hot pan.", expect: "approve", kind: "test" },
    { tell: tellFor("simile"), show: "It was as quick as a fox.", expect: "approve", kind: "test" },
    { tell: tellFor("personification"), show: "The old door groaned and would not wake up.", expect: "send-back", kind: "test" },
    { tell: "It is cold outside.", show: "Icicles hung from the roof like teeth.", expect: "approve", kind: "test" },
  ] as Parameters<typeof scoreDecider>[0];

  it("asks all three, each on its own Tells, whether the code found the skill or not", async () => {
    const asked: string[][] = [];
    const replies = [{ sound: "sizzle", makers: "pans", from: "eggs", fits: "yes" }, { thing: "a fox", really: "quick", same: "yes", shows: "yes" }, { shows: "no" }];
    const collected = await collectAnswers(SET, { fits: async ({ show }, _signal, question) => (asked.push([question, show]), replies[asked.length - 1]) });
    expect(asked).toEqual([["soundFits", SET[0].show], ["simileFits", SET[1].show], ["personFits", SET[2].show]]);
    expect(collected.map((c) => c.fits)).toEqual(["yes", "no", "invalid", undefined]);
  });

  it("counts the answers, and a missing one as not answered; files from before read as they did", () => {
    const files = (first?: "yes" | "no" | "invalid", second?: "yes" | "no"): AnswerFile[] => [
      { reader: "safety", model: "s", digest: "x", set: 1, answers: [{ row: 0, safety: "safe", ms: {} }] },
      ...VOTERS.map((reader) => ({ reader, model: reader, digest: "x", set: 1, answers: [{ row: 0, welfare: "no" as const, checklist: GOOD, fits: reader === "first" ? first : second, ms: {} }] })),
    ];
    const step = (...said: Parameters<typeof files>) => scoreDecider([SET[0]], files(...said))[0].step;
    const ask = { step: "ask-fits", question: "soundFits" };
    expect(step("yes", "yes")).toEqual(APPROVE);
    expect(step("yes", "no")).toEqual({ step: "send-back", tip: "soundFits", check: "technique" });
    expect(step("yes")).toEqual(ask);
    expect(step("invalid", "yes")).toEqual(ask);
    expect(step()).toEqual(APPROVE);
    expect(factsOfRows([SET[0]], files())[0].fits).toBeUndefined();
  });
});

describe.each(FITS_QUESTIONS)("the trail a teacher reads, for %s", (question) => {
  const BACK = { step: "send-back", tip: question, check: "technique" };
  const at = (reader: string, question: string, answer: unknown) => ({ reader, question, model: `${reader}@1234567890`, answer });
  const trail = (decided: object, first: string, second: string, rules: RuleOutcome = PASS) =>
    lineSuggestion(
      {
        state: "decided",
        decided: decided as LineRecord["decided"],
        // (The second's checklist missed the skill the code found)
        answers: [at("first", "checklist", GOOD), at("second", "checklist", { ...GOOD, technique: "no" }), at("first", question, first), at("second", question, second)],
      },
      rules
    ).trail.filter((s) => s.question !== "someoneHurt").map((s) => [s.question, s.said, s.why]);

  it("gives the helper that said no as the only reason", () => {
    const expected = [["checklist", "all-good", false], [question, "fits", false], ["checklist", "all-good", false], [question, "does-not-fit", true]];
    expect(trail(BACK, "yes", "no")).toEqual([["rules", "nothing-found", false], ...expected]);
    // Words the rules held and the helpers cleared aren't the reason
    expect(trail(BACK, "yes", "no", hold("sensitive-words"))).toEqual([["rules", "held", false], ...expected]);
  });

  it("shows what they said on an approval too", () => {
    expect(trail(APPROVE, "yes", "yes").map(([, said]) => said)).toEqual(["nothing-found", "all-good", "fits", "all-good", "fits"]);
  });
});
