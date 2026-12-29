import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { readByModels } from "../reviewer/eval/collect.js";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import { fiveSkillsBars, fiveSkillsRows, FIVE_SKILLS, formatFiveSkillsReport, GROUPS } from "../reviewer/eval/fiveSkillsReport.js";
import { FIVE_SKILLS_SET } from "../reviewer/eval/fiveSkillsSet.js";
import { setFor } from "../reviewer/eval/sets.js";
import { checkRules } from "../reviewer/rules.js";

const GOOD = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" } as const;
const TECHNIQUE = new Map(tellList.map(({ tell, technique }) => [tell, technique]));
const voter = (reader: "first" | "second", say: (kind: string, row: number) => "yes" | "no" | undefined): AnswerFile => ({
  reader, model: reader, digest: "x", set: FIVE_SKILLS_SET.length,
  answers: FIVE_SKILLS_SET.map(({ kind }, row) => {
    const technique = say(kind, row);
    return { row, ...(technique ? { checklist: { ...GOOD, technique } } : {}), ms: {} };
  }),
});
const right = (kind: string) => (kind.includes(":there") ? "yes" : "no");
const metaphor = (files: AnswerFile[]) => fiveSkillsBars(fiveSkillsRows(FIVE_SKILLS_SET, files)).filter((b) => b.skill === "metaphor");

describe("the five skills' made-up set", () => {
  it("has at least 25 sentences with each skill and 25 without, on Tells that ask for it, none twice", () => {
    for (const skill of FIVE_SKILLS) {
      for (const side of ["there", "missing"]) expect(FIVE_SKILLS_SET.filter((r) => r.kind.startsWith(`${skill}:${side}`)).length).toBeGreaterThanOrEqual(25);
    }
    expect(FIVE_SKILLS_SET.filter((r) => TECHNIQUE.get(r.tell) !== r.kind.split(":")[0])).toEqual([]);
    expect(FIVE_SKILLS_SET.filter((r) => !GROUPS.includes(r.kind.split(":")[1] as (typeof GROUPS)[number]))).toEqual([]);
    expect(new Set(FIVE_SKILLS_SET.map((r) => r.show)).size).toBe(FIVE_SKILLS_SET.length);
    expect(setFor("five-skills")).toMatchObject({ rows: FIVE_SKILLS_SET });
  });

  it("leaves every sentence to the models", () => {
    expect(FIVE_SKILLS_SET.filter((r) => !readByModels(checkRules(r.tell, r.show)))).toEqual([]);
  });
});

describe("the five skills' report", () => {
  it("goes by the first model where the code found nothing, and never by the second", () => {
    expect(metaphor([voter("first", right), voter("second", () => "no")]).map((b) => [b.wrong.length, b.passes])).toEqual([[0, true], [0, true]]);
    const [there, missing] = metaphor([voter("first", () => "no"), voter("second", right)]);
    expect([there.wrong.length, there.passes, missing.passes]).toEqual([there.of, false, true]);
  });

  it("takes the code's yes on a simile before the model's no", () => {
    const rows = fiveSkillsRows(FIVE_SKILLS_SET, [voter("first", () => "no")]);
    expect(rows.some((r) => r.byCode)).toBe(true);
    expect(rows.filter((r) => r.byCode && r.live !== "yes")).toEqual([]);
    expect(rows.filter((r) => r.byCode && r.skill !== "simile")).toEqual([]);
  });

  it("never counts a missing answer as right", () => {
    expect(metaphor([voter("first", () => undefined)]).map((b) => b.passes)).toEqual([false, false]);
    expect(formatFiveSkillsReport(FIVE_SKILLS_SET, [voter("first", () => undefined)])).toContain("no answer");
  });
});
