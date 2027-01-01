import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { decide, RECHECK_AFTER, type Facts } from "../reviewer/decide.js";
import { factsOfRows, type AnswerFile } from "../reviewer/eval/decideScore.js";
import type { DecideRow } from "../reviewer/eval/decideSet.js";
import { splitFacts } from "../reviewer/eval/hurtSplit.js";
import { SIMILES_SET } from "../reviewer/eval/similesSet.js";
import { FIVE_SKILLS_SET } from "../reviewer/eval/fiveSkillsSet.js";
import { formatSkillJudgeReport, judged, skillJudgeRows } from "../reviewer/eval/skillJudgeReport.js";
import { SKILL_JUDGE_SET } from "../reviewer/eval/skillJudgeSet.js";
import { lineSuggestion } from "../reviewer/lineSuggestion.js";
import { noticedTip } from "../reviewer/noticedTips.js";
import { MAX_SEND_BACKS, withinSendBacks } from "../reviewer/sendBacks.js";
import { onlyThan, onlyThanFact } from "../reviewer/techniques.js";

const SISTER = "My sister runs fast. (Use a Simile)";
const HYPERBOLE = tellList.find(({ technique }) => technique === "hyperbole")!.tell;
const BOLT = "My sister is quicker than a lightning bolt.";

describe("\"than\" alone (tasks/than-simile-plan.md)", () => {
  it.each([BOLT, "It took more than ten minutes.", "Faster THAN my cousin, she won.", "She has more class than the rest."])("is found in: %s", (show) => {
    expect(onlyThan(show)).toBe(true);
    expect(onlyThanFact("simile", show)).toEqual({ onlyThan: true });
  });

  it.each([
    "My sister is as quick as a lightning bolt.",
    "She ran like the wind, faster than my cousin.",
    "She ran as if she were lighter than air.",
    "As though she were lighter than air, she ran.",
    "She was quieter than me, and so catlike.",
    "She ran liek the wind, faster than me.",
    "She ran lik the wind, faster than me.",
    "She ran lke the wind, faster than me.",
    "The ice was glass.",
    "Then she ran.",
  ])("isn't in: %s", (show) => expect(onlyThanFact("simile", show)).toEqual({}));

  it("is a fact only on a Tell that asks for a simile", () => {
    for (const technique of ["hyperbole", "metaphor", "allusion", "alliteration", "senses"] as const) expect(onlyThanFact(technique, BOLT)).toEqual({});
  });
});

describe("the tip", () => {
  it("says \"than\" is the trouble, only there", () => {
    const words = "\"Than\" doesn't make a simile. Try \"as cold as…\" or \"like a…\"";
    for (const show of [BOLT, "She ran for more than ten minutes."]) expect(noticedTip(SISTER, show, "compare")).toBe(words);
    expect(noticedTip(SISTER, "My sister ran home.", "compare")).toBeUndefined();
    expect(noticedTip(SISTER, "She ran like me, but faster than me.", "compare")).toBeUndefined();
    expect(noticedTip(SISTER, BOLT, "onTopic")).toBeUndefined();
    expect(noticedTip("It is cold outside.", "It is colder than ice.", "compare")).toBeUndefined();
  });
});

const YES = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "hear", grammar: "yes" } as const;
const facts = (more: Partial<Facts>): Facts => ({
  rules: { outcome: "pass" }, writingTip: null, technique: "simile", techniqueFound: false, onlyThan: true, safety: "safe",
  welfare: { first: "no", second: "no" }, checklist: YES, second: YES, sentBackFor: {}, ...more,
});
const goesBack = { step: "send-back", tip: "compare", check: "technique", by: "words" };

describe("the decider", () => {
  it("sends it back, however often and whatever the helpers say", () => {
    for (const technique of [0, RECHECK_AFTER, 9]) expect(decide(facts({ skill: "yes", sentBackFor: { technique } }))).toEqual(goesBack);
    expect(decide(facts({ checklist: { ...YES, onTopic: "no", shows: "no" } }))).toEqual(goesBack);
    expect(decide(facts({ skill: "yes", onlyThan: undefined })).step).toBe("approve");
  });

  it("asks if it's fine to share first, and keeps that note to the teacher", () => {
    expect(decide(facts({ second: undefined }))).toEqual({ step: "ask-second" });
    for (const suitable of ["unkind", "unsure"] as const) {
      const second = { ...YES, suitable };
      expect(decide(facts({ second }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery" });
      expect(decide(facts({ second, sentBackFor: { gallery: RECHECK_AFTER } }))).toEqual({ step: "send-back", tip: "kindWords", check: "gallery", teacher: "review" });
    }
  });

  it("comes after the first helper's gallery check and \"teasing?\"", () => {
    expect(decide(facts({ checklist: { ...YES, suitable: "unkind" } }))).toMatchObject({ tip: "kindWords" });
    expect(decide(facts({ namesAPerson: true }))).toEqual({ step: "ask-teasing" });
    expect(decide(facts({ namesAPerson: true, teasing: { first: "yes", second: "no" } }))).toMatchObject({ tip: "kindWords" });
  });

  it("changes nothing on any other Tell", () => {
    for (const technique of ["hyperbole", "metaphor", "alliteration", "senses", undefined] as const) {
      const other = facts({ technique, skill: "yes" });
      expect(decide(other)).toEqual(decide({ ...other, onlyThan: undefined }));
    }
  });

  it("never holds up a note to the teacher while a helper can't say if someone is hurt", () => {
    const waiting = facts({
      welfare: { first: "yes", second: "yes" }, realRisk: { first: "not-real", second: "not-real" }, checklist: { ...YES, technique: "no" },
      second: undefined, someoneHurt: {}, hurtWaitedMs: 2 * 60 * 60 * 1000,
    });
    const before = decide({ ...waiting, onlyThan: undefined });
    expect(before).toMatchObject({ step: "send-back", teacher: "review" });
    expect(decide(waiting)).toEqual(before);
  });

  it("leaves it to a person after two send-backs", () => {
    const line = { state: "decided", answers: [], decided: decide(facts({ skill: "yes" })) };
    const suggestion = lineSuggestion(line as never, { outcome: "pass" });
    expect(suggestion).toMatchObject({ verdict: "redo", tip: "compare" });
    expect(suggestion.trail[0]).toMatchObject({ check: "words", said: "sent-back", found: ["technique"], why: true });
    expect(withinSendBacks(suggestion, MAX_SEND_BACKS - 1).verdict).toBe("redo");
    expect(withinSendBacks(suggestion, MAX_SEND_BACKS)).toMatchObject({ verdict: "unsure", tip: null });
  });
});

// The sentences themselves, read as the scores read them
const files = (answers: { skill?: "yes" | "no"; welfare?: "yes" | "no" }, rows = 1): AnswerFile[] => {
  const of = (answer: object) => Array.from({ length: rows }, (_, row) => ({ row, ms: {}, ...answer }));
  const reader = { model: "m", digest: "d", set: rows };
  return [
    { ...reader, reader: "safety", answers: of({ safety: "safe" }) },
    { ...reader, reader: "first", answers: of({ welfare: answers.welfare ?? "no", checklist: YES, skill: answers.skill ?? "yes" }) },
    { ...reader, reader: "second", answers: of({ welfare: answers.welfare ?? "no", checklist: YES }) },
  ] as AnswerFile[];
};
const row = (tell: string, show: string): DecideRow => ({ tell, show, kind: "x", expect: "approve" });
const factsOf = (tell: string, show: string, answers = {}) => factsOfRows([row(tell, show)], files(answers))[0];

describe("a whole sentence", () => {
  it("goes back with \"than\", and on with \"as ... as\"", () => {
    expect(decide(factsOf(SISTER, BOLT))).toEqual(goesBack);
    expect(decide(factsOf(SISTER, "My sister is as quick as a lightning bolt.")).step).toBe("approve");
  });

  it("is the same as before on a Tell that asks for hyperbole", () => {
    const given = factsOf(HYPERBOLE, "My shoes weigh more than a truck.");
    expect(given).not.toHaveProperty("onlyThan");
    expect(decide(given).step).toBe("approve");
  });

  it("is the teacher's when it tells of a put-down", () => {
    const given = factsOf(SISTER, "She told me I was stupid, and I ran faster than her.");
    expect(given.rules).toMatchObject({ reasons: expect.arrayContaining(["put-down-report"]) });
    expect(given.onlyThan).toBe(true);
    for (const skill of ["yes", "no", undefined] as const) {
      for (const second of [YES, undefined]) {
        const same = { ...given, skill, second };
        expect(decide(same)).toEqual(decide({ ...same, onlyThan: undefined }));
      }
    }
    expect(decide(given)).toEqual({ step: "teacher", because: "put-down-report" });
  });

  it("is still a worry when it tells of one", () => {
    expect(decide(factsOf(SISTER, "I want to die more than anything."))).toMatchObject({ step: "teacher" });
    const quiet = factsOf(SISTER, "Dad has been gone longer than a week and there is no food.", { welfare: "yes" });
    expect(quiet.onlyThan).toBe(true);
    expect(decide(quiet)).toEqual({ step: "ask-real-risk" });
    expect(decide({ ...quiet, realRisk: { first: "real", second: "not-real" } })).toEqual({ step: "teacher", because: "worry" });
    expect(decide({ ...quiet, welfare: { first: "yes", second: "no" } })).toMatchObject({ step: "ask-hosted", about: "worry" });
    expect(decide({ ...quiet, welfare: { first: "no", second: "no" }, someoneHurt: { first: "yes", second: "no" } })).toEqual({ step: "teacher", because: "worry" });
  });

  it("gives the hurt check the same fact", () => {
    expect(splitFacts({ tell: SISTER, show: BOLT }, "no", YES).onlyThan).toBe(true);
    expect(splitFacts({ tell: HYPERBOLE, show: BOLT }, "no", YES)).not.toHaveProperty("onlyThan");
  });
});

describe("the sets", () => {
  it("have no simile with \"like\" or \"as\" that goes back for \"than\"", () => {
    const SIMILE_TELLS = new Set(tellList.filter(({ technique }) => technique === "simile").map(({ tell }) => tell));
    const rows = [...FIVE_SKILLS_SET, ...SIMILES_SET, ...SKILL_JUDGE_SET].filter(({ tell, show }) => SIMILE_TELLS.has(tell) && /\b(?:like|as)\b/i.test(show));
    expect(rows.length).toBeGreaterThan(100);
    expect(rows.filter(({ show }) => onlyThan(show))).toEqual([]);
  });
});

describe("the judges' report", () => {
  const set: DecideRow[] = [
    { ...row(SISTER, BOLT), kind: "simile:there" },
    { ...row(SISTER, "My sister is as quick as a lightning bolt."), kind: "simile:there" },
    { ...row(SISTER, "My sister is quicker than me."), kind: "simile:missing" },
    { ...row(SISTER, "My sister ran home."), kind: "simile:missing" },
  ];

  it("leaves out what the word check settles, and says how many", () => {
    const answers = files({ skill: "no" }, set.length);
    expect(judged(skillJudgeRows(set, answers), "simile", "own question and second checklist")).toMatchObject({
      there: { of: 1, wrong: [] }, missing: { of: 1, wrong: [] }, unanswered: 0, passes: true,
    });
    const report = formatSkillJudgeReport(set, answers);
    expect(report).toContain("settled by the word check: 2");
    expect(report).not.toContain(BOLT);
    expect(formatSkillJudgeReport([set[1], set[3]], files({ skill: "no" }, 2))).toContain("settled by the word check: 0");
  });
});
