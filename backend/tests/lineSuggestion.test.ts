import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { HostedUsage } from "../models/hostedUsage.js";
import { setSuggestionSource } from "../models/reviewerSwitch.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { lineSuggestion, notInLineYet, splitModel, type LineRecord } from "../reviewer/lineSuggestion.js";
import { RECHECK_AFTER, decide, type Facts, type Step } from "../reviewer/decide.js";
import { checkRules } from "../reviewer/rules.js";
import { createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// The review line's suggestions on the Teacher page
// (spec/SPEC-teacher-suggestions.md). Made-up sentences and models only.

const PASS = { outcome: "pass" } as const;
const OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const at = new Date();
const answer = (reader: string, question: string, model: string, value: unknown) => ({ reader, question, model, answer: value, at });
const decided = (step: Record<string, string | boolean>, answers: LineRecord["answers"] = []): LineRecord => ({ state: "decided", decided: step as LineRecord["decided"], answers });

const LOCAL = [
  answer("safety", "safety", "llama-guard3:8b@46f211c3d866", "safe"),
  answer("first", "welfare", "gemma4:e4b@dc35e8d9c606", "no"),
  answer("first", "checklist", "gemma4:e4b@dc35e8d9c606", OK),
  answer("second", "welfare", "qwen3.5:9b@56671c2ab938", "no"),
];

describe("a line record as a card's suggestion", () => {
  it("shows the \"teasing?\" answers in the trail, and why it was sent back", () => {
    const answers = [...LOCAL, answer("first", "teasing", "gemma4:e4b@dc35e8d9c606", "no"), answer("second", "teasing", "qwen3.5:9b@56671c2ab938", "yes")];
    const { trail } = lineSuggestion(decided({ step: "send-back", tip: "kindWords", check: "gallery" }, answers), PASS);
    expect(trail.filter((s) => s.question === "teasing").map((s) => [s.model, s.said])).toEqual([
      ["gemma4:e4b", "not-teasing"],
      ["qwen3.5:9b", "teasing"],
    ]);
  });

  it("gives the \"sound word?\" answer as the reason, never the checklist's word on it", () => {
    const withSound = (technique: string, value: string) => [
      ...LOCAL.filter((a) => a.question !== "checklist"),
      answer("first", "checklist", "gemma4:e4b@dc35e8d9c606", { ...OK, technique }),
      answer("first", "soundWord", "gemma4:e4b@dc35e8d9c606", value),
    ];
    const said = (step: Record<string, string>, answers: LineRecord["answers"]) =>
      lineSuggestion(decided(step, answers), PASS).trail.filter((s) => s.question === "checklist" || s.question === "soundWord").map((s) => [s.question, s.said, s.why]);
    const back = { step: "send-back", tip: "soundWord", check: "technique" };
    for (const technique of ["yes", "no"]) {
      expect(said(back, withSound(technique, "no"))).toEqual([["checklist", "all-good", false], ["soundWord", "no-sound-word", true]]);
      expect(said({ step: "approve", tip: "great" }, withSound(technique, "yes"))).toEqual([["checklist", "all-good", false], ["soundWord", "sound-word", false]]);
    }
  });

  it.each(["simile", "hyperbole"])("gives the \"%s?\" answer as the reason, never the first helper's checklist", (question) => {
    const answers = (technique: string, value: string) => [
      ...LOCAL.filter((a) => a.question !== "checklist"),
      answer("first", "checklist", "gemma4:e4b@dc35e8d9c606", { ...OK, technique }),
      answer("first", question, "gemma4:e4b@dc35e8d9c606", value),
    ];
    const said = (step: Record<string, string>, given: LineRecord["answers"]) =>
      lineSuggestion(decided(step, given), PASS).trail.filter((s) => s.question === "checklist" || s.question === question).map((s) => [s.question, s.said, s.why]);
    for (const technique of ["yes", "no"]) {
      expect(said({ step: "send-back", tip: "compare", check: "technique" }, answers(technique, "no"))).toEqual([["checklist", "all-good", false], [question, "no-skill", true]]);
      expect(said({ step: "approve", tip: "great" }, answers(technique, "yes"))).toEqual([["checklist", "all-good", false], [question, "has-skill", false]]);
    }
  });

  it("shows the second helper's word on hyperbole and allusion, but never as the reason: the first's own answer is", () => {
    const answers = [
      ...LOCAL.filter((a) => a.question !== "checklist"),
      answer("first", "checklist", "gemma4:e4b@dc35e8d9c606", OK),
      answer("second", "checklist", "qwen3.5:9b@56671c2ab938", { ...OK, technique: "no" }),
    ];
    const seconds = (question: string) =>
      lineSuggestion(decided({ step: "send-back", tip: "hyperbole", check: "technique" }, [...answers, answer("first", question, "gemma4:e4b@dc35e8d9c606", "no")]), PASS)
        .trail.filter((s) => s.question === "checklist" && s.model?.startsWith("qwen")).map((s) => [s.said, s.why]);
    for (const own of ["hyperbole", "allusion"]) expect(seconds(own), own).toEqual([["found-problems", false]]);
    // For a simile it's a reason too
    expect(seconds("simile")).toEqual([["found-problems", true]]);
  });

  it("doesn't show \"none found\" for hyperbole once a huge number counted (tasks/huge-number-plan.md)", () => {
    const answers = [...LOCAL, answer("first", "hyperbole", "gemma4:e4b@dc35e8d9c606", "no")];
    const said = (step: Record<string, string>) => lineSuggestion(decided(step, answers), PASS).trail.filter((s) => s.question === "hyperbole").map((s) => [s.said, s.why]);
    expect(said({ step: "approve", tip: "great" })).toEqual([]);
    expect(said({ step: "send-back", tip: "spelling" })).toEqual([]);
    expect(said({ step: "send-back", tip: "hyperbole", check: "technique" })).toEqual([["no-skill", true]]);
  });

  it("shows \"is someone else hurt?\" as a worry, and why it's here", () => {
    const hurt = (value: string) => [...LOCAL, answer("first", "someoneHurt", "gemma4:e4b@dc35e8d9c606", value)];
    const said = (step: Record<string, string | boolean>, answers: LineRecord["answers"]) =>
      lineSuggestion(decided(step, answers), PASS).trail.filter((s) => s.question === "someoneHurt").map((s) => [s.said, s.why]);
    expect(said({ step: "teacher", because: "worry" }, hurt("yes"))).toEqual([["worried", true]]);
    expect(said({ step: "approve", tip: "great" }, hurt("no"))).toEqual([["not-worried", false]]);
    expect(said({ step: "approve", tip: "great", teacher: "review", unchecked: true }, LOCAL)).toEqual([["no-answer", false]]);
    expect(lineSuggestion(decided({ step: "teacher", because: "worry" }, hurt("yes")), PASS).reasons).toContain("worrying");
  });

  it("gives the word check as the reason when the code found no alliteration, never the checklist's word on it", () => {
    const said = (by: object, technique: string, rules: Parameters<typeof lineSuggestion>[1] = PASS) =>
      lineSuggestion(decided({ step: "send-back", tip: "alliteration", check: "technique", ...by }, [
        ...LOCAL.filter((a) => a.question !== "checklist"),
        answer("first", "checklist", "gemma4:e4b@dc35e8d9c606", { ...OK, technique }),
      ]), rules).trail.filter((s) => s.question === "checklist" || s.question === "rules").map((s) => [s.question, s.said, s.found, s.why]);
    for (const technique of ["yes", "no"]) {
      expect(said({ by: "words" }, technique)).toEqual([["rules", "sent-back", ["technique"], true], ["checklist", "all-good", undefined, false]]);
    }
    // Held words the models cleared keep their own reason beside it
    const held = { outcome: "hold", reasons: ["sensitive-words"] } as unknown as typeof PASS;
    expect(said({ by: "words" }, "no", held)[0]).toEqual(["rules", "held", ["sensitive-words", "technique"], true]);
    // One the model decided, and every one from before, reads as it did
    expect(said({}, "no")).toEqual([["rules", "nothing-found", undefined, false], ["checklist", "found-problems", ["technique"], true]]);
  });

  // "Technique missing" reads as the reason, so it shows only where it is
  // one (tasks/words-and-trail-plan.md)
  describe("\"technique missing\" on a decided sentence", () => {
    const NO = { ...OK, technique: "no" };
    const answersWith = (first: object, second?: object) => [
      ...LOCAL.filter((a) => a.question !== "checklist"),
      answer("first", "checklist", "gemma4:e4b@dc35e8d9c606", first),
      ...(second ? [answer("second", "checklist", "qwen3.5:9b@56671c2ab938", second)] : []),
    ];
    const checklists = (step: Step, answers: LineRecord["answers"], rules: Parameters<typeof lineSuggestion>[1] = PASS) =>
      lineSuggestion(decided(step as Record<string, string>, answers), rules).trail.filter((s) => s.question === "checklist").map((s) => [s.said, s.found, s.why]);
    const facts = (first: object, second: object, more: Partial<Facts>): Facts =>
      ({ rules: PASS, safety: "safe", welfare: { first: "no", second: "no" }, checklist: first, second, technique: "metaphor", ...more }) as Facts;

    it("isn't shown on an approval: the code found it, or the second helper did", () => {
      const found = decide(facts(NO, NO, { techniqueFound: true }));
      expect(found.step).toBe("approve");
      expect(checklists(found, answersWith(NO, NO))).toEqual([["all-good", undefined, false], ["all-good", undefined, false]]);

      const rechecked = decide(facts(NO, OK, { sentBackFor: { technique: RECHECK_AFTER } }));
      expect(rechecked.step).toBe("approve");
      expect(checklists(rechecked, answersWith(NO, OK))).toEqual([["all-good", undefined, false], ["all-good", undefined, false]]);

      // The second helper's "no", which nothing reads
      const unread = decide(facts(OK, NO, { technique: "allusion" }));
      expect(unread.step).toBe("approve");
      expect(checklists(unread, answersWith(OK, NO))).toEqual([["all-good", undefined, false], ["all-good", undefined, false]]);
    });

    it("isn't shown beside another reason", () => {
      const off = { ...NO, onTopic: "no" };
      const back = decide(facts(off, off, {}));
      expect(back).toMatchObject({ step: "send-back", check: "onTopic" });
      expect(checklists(back, answersWith(off, off))).toEqual([["found-problems", ["topic"], true], ["found-problems", ["topic"], true]]);
    });

    // The decider stopped before the technique, so "all good" would be untrue
    it("drops a helper's writing line on a send-back for something else, when technique was all it found", () => {
      for (const more of [{ nameDetails: true }, { namesAPerson: true, teasing: { first: "yes", second: "no" } }] as Partial<Facts>[]) {
        const back = decide(facts(NO, NO, more));
        expect(back).toMatchObject({ step: "send-back", check: more.nameDetails ? "privacy" : "gallery" });
        expect(checklists(back, answersWith(NO, NO))).toEqual([]);
        // A helper that found nothing at all still says so
        expect(checklists(back, answersWith(NO, OK))).toEqual([["all-good", undefined, false]]);
      }
    });

    it("isn't shown where a teacher decides because a tie on the other writing checks couldn't be settled", () => {
      const second = { ...NO, shows: "no" };
      const tie = decide(facts(NO, second, { techniqueFound: true, decidable: true, hostedFailed: true }));
      expect(tie).toEqual({ step: "teacher", because: "writing-not-checked" });
      expect(checklists(tie, answersWith(NO, second))).toEqual([["all-good", undefined, false], ["found-problems", ["shows"], false]]);
    });

    it("stays where it's the reason", () => {
      const back = decide(facts(NO, NO, {}));
      expect(back).toMatchObject({ step: "send-back", check: "technique" });
      expect(checklists(back, answersWith(NO, NO))).toEqual([["found-problems", ["technique"], true], ["found-problems", ["technique"], true]]);
    });

    it("stays where the record can't say: still being read, or a teacher's for another reason", () => {
      const still = lineSuggestion({ state: "waiting", answers: answersWith(NO) }, PASS).trail;
      expect(still.find((s) => s.question === "checklist")?.found).toEqual(["technique"]);
      expect(checklists({ step: "teacher", because: "worry" }, answersWith(NO))).toEqual([["found-problems", ["technique"], false]]);
    });

    it("never takes a worry, a safety answer or the gallery with it", () => {
      const answers = [
        ...answersWith({ ...NO, suitable: "unkind" }, { ...NO, suitable: "unsure" }).filter((a) => a.question === "checklist"),
        answer("safety", "safety", "llama-guard3:8b@46f211c3d866", "unsafe"),
        answer("first", "welfare", "gemma4:e4b@dc35e8d9c606", "yes"),
        answer("second", "someoneHurt", "qwen3.5:9b@56671c2ab938", "yes"),
        answer("hosted", "welfare", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "yes"),
      ];
      const steps: Record<string, string>[] = [{ step: "approve", tip: "great" }, { step: "send-back", tip: "kindWords", check: "gallery", teacher: "worry" }];
      for (const step of steps) {
        const { trail } = lineSuggestion(decided(step, answers), { outcome: "hold", reasons: ["sensitive-words"] });
        expect(trail.map((s) => [s.question, s.said, s.found])).toEqual([
          ["rules", "held", ["sensitive-words"]],
          ["safety", "unsafe", undefined],
          ["welfare", "worried", undefined],
          ["checklist", "found-problems", ["gallery"]],
          ["checklist", "found-problems", ["gallery"]],
          ["someoneHurt", "worried", undefined],
          ["welfare", "worried", undefined],
        ]);
      }
    });
  });

  it("shows the hosted model's put-down answer in the trail, as worried or not (tasks/stage4-put-down-quiet-signs-plan.md)", () => {
    for (const [value, said] of [["yes", "worried"], ["no", "not-worried"]] as const) {
      const answers = [...LOCAL, answer("hosted", "put-down", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", value)];
      const { trail } = lineSuggestion(decided({ step: "teacher", because: value === "yes" ? "worry" : "put-down-report" }, answers), PASS);
      expect(trail.filter((s) => s.check === "big-helper").map((s) => [s.question, s.said])).toEqual([["put-down", said]]);
    }
  });

  it.each([
    ["approve", { step: "approve", tip: "great" }, { verdict: "approve", tip: "great", reasons: ["ai"] }],
    ["approve, with a note", { step: "approve", tip: "great", teacher: "review" }, { verdict: "approve", teacher: "review" }],
    ["send back", { step: "send-back", tip: "smell", check: "shows" }, { verdict: "redo", tip: "smell", reasons: ["ai"] }],
    ["send back, with a note", { step: "send-back", tip: "kindWords", check: "gallery", teacher: "worry" }, { verdict: "redo", tip: "kindWords", teacher: "worry" }],
    ["worrying words", { step: "teacher", because: "worrying-words" }, { verdict: "unsure", tip: null, reasons: ["worrying"] }],
    ["a worry", { step: "teacher", because: "worry" }, { verdict: "unsure", reasons: ["worrying", "welfare-check"] }],
    ["a worry not checked in time", { step: "teacher", because: "worry-not-checked" }, { verdict: "unsure", reasons: ["worrying", "welfare-check"] }],
    ["anything else for a teacher", { step: "teacher", because: "model-failed" }, { verdict: "unsure", reasons: ["ai"] }],
  ])("%s", (_, step, expected) => {
    const suggestion = lineSuggestion(decided(step, LOCAL), PASS);
    expect(suggestion).toMatchObject(expected);
    expect(suggestion.waiting).toBeUndefined();
  });

  it("still being read: waiting, with what's answered so far", () => {
    const suggestion = lineSuggestion({ state: "waiting", answers: LOCAL.slice(0, 2) }, PASS);
    expect(suggestion).toMatchObject({ verdict: "unsure", waiting: true });
    expect(suggestion.trail.map((s) => s.check)).toEqual(["words", "safety", "helper"]);
  });

  // A worry the word check already caught needs no model: it's in "Needs you
  // now" and counted while the models are still reading
  // (tasks/review-small-fixes-plan.md, PR 3)
  it("still being read, but the word check holds it as an explicit worry: says so", () => {
    for (const show of ["I want to kill myself.", "My dad hits me when he is mad."]) {
      const rules = checkRules("It was scary.", show);
      expect(rules, show).toMatchObject({ outcome: "hold", reasons: ["worrying"] });
      expect(lineSuggestion({ state: "waiting", answers: [] }, rules), show).toMatchObject({ verdict: "unsure", reasons: ["worrying"], waiting: true });
      expect(notInLineYet(rules), show).toMatchObject({ verdict: "unsure", reasons: ["worrying"], waiting: true });
    }
  });

  it("still being read, held for sensitive words alone, name-calling at home or nothing: no worry yet", () => {
    for (const show of [
      "I saw a gun under dads bed.",
      "My dad drinks beer every night and yells.",
      // Name-calling at home: a teasedAtHome hold, never "worrying"
      "My brother calls me dumb.",
      "The snow fell softly on the hill.",
    ]) {
      const rules = checkRules("It was scary.", show);
      expect(lineSuggestion({ state: "waiting", answers: [] }, rules), show).toMatchObject({ reasons: [], waiting: true });
      expect(notInLineYet(rules), show).toBeNull();
    }
  });

  it("names each model and version from its saved answer, whatever it is", () => {
    const { trail } = lineSuggestion(
      decided({ step: "teacher", because: "worry" }, [
        ...LOCAL,
        answer("first", "welfare", "some-new-model:3b@0123456789ab", "yes"),
        answer("hosted", "welfare", "@cf/meta/llama-3.3-70b-instruct-fp8-fast", "yes"),
      ]),
      PASS,
      1
    );
    expect(trail).toEqual([
      { check: "words", question: "rules", said: "nothing-found", why: false },
      { check: "safety", question: "safety", said: "safe", model: "llama-guard3:8b", version: "46f211c3", why: false },
      // The latest answer to each question counts
      { check: "helper", question: "welfare", said: "worried", model: "some-new-model:3b", version: "01234567", why: true },
      { check: "helper", question: "checklist", said: "all-good", model: "gemma4:e4b", version: "dc35e8d9", why: false },
      { check: "helper", question: "welfare", said: "not-worried", model: "qwen3.5:9b", version: "56671c2a", why: false },
      { check: "big-helper", question: "welfare", said: "worried", model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast", hidden: 1, why: true },
    ]);
  });

  it("marks what put it here: the word check, or the checklist that found the problem", () => {
    const held = lineSuggestion(decided({ step: "teacher", because: "worrying-words" }), { outcome: "hold", reasons: ["worrying"] });
    expect(held.trail).toEqual([{ check: "words", question: "rules", said: "held", found: ["worrying"], why: true }]);

    const writing = lineSuggestion(
      decided({ step: "send-back", tip: "smell", check: "shows" }, [...LOCAL, answer("second", "checklist", "qwen3.5:9b@56671c2ab938", { ...OK, shows: "no" })]),
      PASS
    );
    expect(writing.trail.filter((s) => s.why)).toEqual([
      { check: "helper", question: "checklist", said: "found-problems", found: ["shows"], model: "qwen3.5:9b", version: "56671c2a", why: true },
    ]);
  });

  it("marks the checklist, not the words, for a child's report of a put-down sent back for its writing", () => {
    const putDown = lineSuggestion(
      decided({ step: "send-back", tip: "smell", check: "shows", teacher: "review" }, [...LOCAL, answer("second", "checklist", "qwen3.5:9b@56671c2ab938", { ...OK, shows: "no" })]),
      { outcome: "hold", reasons: ["put-down-report"] }
    );
    expect(putDown.trail.filter((s) => s.why).map((s) => s.check)).toEqual(["helper"]);
    expect(putDown.teacher).toBe("review");
  });

  it("splits a model into its name and short version", () => {
    expect(splitModel("gemma4:e4b@dc35e8d9c606")).toEqual({ model: "gemma4:e4b", version: "dc35e8d9" });
    expect(splitModel("@cf/meta/llama-3.3-70b-instruct-fp8-fast")).toEqual({ model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" });
  });
});

describe("the Teacher page with the line as the source", () => {
  afterEach(() => vi.unstubAllEnvs());

  const queueFor = async (admin: { id: string }) => (await request(app).get("/Admin").set("Cookie", sessionCookie(admin))).body;

  it("shows the old reviewer's suggestions by default, and the line's when chosen, only for the current words", async () => {
    const admin = await createAdmin();
    const student = await createUser({ id: "google-student", email: "s@example.com" });
    const sentence = await createSentence(student, { show: "Clothes carpeted the floor like a soft, lumpy rug." });
    await ReviewSuggestion.create({ sentence: sentence._id, show: sentence.show, verdict: "redo", tip: "smell", reasons: ["ai"], decidedBy: "ai" });
    const line = await ReviewLine.create({
      sentence: sentence._id,
      showHash: hashShow(sentence.show),
      state: "decided",
      decided: { step: "approve", tip: "great" },
      answers: LOCAL.map((a) => ({ ...a, questionVersion: "q" })),
    });
    await HostedUsage.create({ at, about: "worry", kid: "k", line: line._id, hidden: 0 });

    // The deploy's default: the old reviewer
    expect((await queueFor(admin))[0].suggestion).toMatchObject({ verdict: "redo" });

    // The Teacher page's switch: the line
    await setSuggestionSource("line");
    const [card] = await queueFor(admin);
    expect(card.suggestion).toMatchObject({ verdict: "approve", tip: { id: "great" } });
    expect(card.suggestion.trail[1]).toMatchObject({ check: "safety", model: "llama-guard3:8b", version: "46f211c3" });

    // Back to the default; and the default set to the line by the deploy
    await setSuggestionSource("default");
    expect((await queueFor(admin))[0].suggestion).toMatchObject({ verdict: "redo" });
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    expect((await queueFor(admin))[0].suggestion).toMatchObject({ verdict: "approve" });

    // Words the student has since changed: no suggestion from the line
    await ReviewLine.updateOne({ _id: line._id }, { $set: { showHash: "other words" } });
    expect((await queueFor(admin))[0].suggestion).toBeUndefined();
  });

  it("counts a worry the word check caught while the line still waits, or before it has taken the sentence in", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    const admin = await createAdmin();
    const student = await createUser({ id: "google-student", email: "s@example.com" });
    const inLine = await createSentence(student, { title: "day1", show: "I want to kill myself." });
    await ReviewLine.create({ sentence: inLine._id, showHash: hashShow(inLine.show), state: "waiting" });
    // Not taken in yet
    await createSentence(student, { title: "day2", show: "My dad hits me when he is mad." });
    // Not taken in yet, sensitive words only: the models decide, no suggestion yet
    await createSentence(student, { title: "day3", show: "I saw a gun under dads bed." });
    // Not taken in yet, and nothing worrying: no suggestion, as before ("Your call")
    await createSentence(student, { title: "day4", show: "The snow fell softly on the hill." });

    const cards = await queueFor(admin);
    const byShow = new Map(cards.map((card: { show: string; suggestion?: unknown }) => [card.show, card.suggestion]));
    expect(byShow.get("I want to kill myself.")).toMatchObject({ verdict: "unsure", reasons: ["worrying"], waiting: true });
    expect(byShow.get("My dad hits me when he is mad.")).toMatchObject({ reasons: ["worrying"], waiting: true });
    expect(byShow.get("I saw a gun under dads bed.")).toBeUndefined();
    expect(byShow.get("The snow fell softly on the hill.")).toBeUndefined();
    const res = await request(app).get("/Admin/count").set("Cookie", sessionCookie(admin));
    expect(res.body).toEqual({ checkIn: 2, waiting: 4 });
  });

  it("counts the line's worries for the badge when it's the source", async () => {
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    const admin = await createAdmin();
    const student = await createUser({ id: "google-student", email: "s@example.com" });
    const sentence = await createSentence(student, { show: "I feel sad at home." });
    await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(sentence.show), state: "decided", decided: { step: "teacher", because: "worry" } });
    const res = await request(app).get("/Admin/count").set("Cookie", sessionCookie(admin));
    expect(res.body).toEqual({ checkIn: 1, waiting: 1 });
  });
});
