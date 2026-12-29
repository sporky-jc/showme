import { beforeAll, describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { readByModels } from "../reviewer/eval/collect.js";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import { fiveSkillsBars, fiveSkillsRows, FIVE_SKILLS, formatFiveSkillsReport, formatSimilesReport, GROUPS, similesBars } from "../reviewer/eval/fiveSkillsReport.js";
import { FIVE_SKILLS_SET } from "../reviewer/eval/fiveSkillsSet.js";
import { SIMILES_SET } from "../reviewer/eval/similesSet.js";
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
// The rules are slow to read: once, then only the two models' answers change
let read: ReturnType<typeof fiveSkillsRows>;
beforeAll(() => {
  read = fiveSkillsRows(FIVE_SKILLS_SET, [voter("first", () => "no")]);
}, 30_000);
type Say = (kind: string) => "yes" | "no" | undefined;
const metaphor = (first: Say, second: Say = () => undefined) =>
  fiveSkillsBars(read.map((row, i) => ({ ...row, first: first(FIVE_SKILLS_SET[i].kind), second: second(FIVE_SKILLS_SET[i].kind), live: row.byCode ? "yes" : first(FIVE_SKILLS_SET[i].kind) }))).filter((b) => b.skill === "metaphor");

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
    expect(metaphor(right, () => "no").map((b) => [b.wrong.length, b.passes])).toEqual([[0, true], [0, true]]);
    const [there, missing] = metaphor(() => "no", right);
    expect([there.wrong.length, there.passes, missing.passes]).toEqual([there.of, false, true]);
  });

  it("takes the code's yes on a simile before the model's no", () => {
    const rows = read;
    expect(rows.some((r) => r.byCode)).toBe(true);
    expect(rows.filter((r) => r.byCode && r.live !== "yes")).toEqual([]);
    expect(rows.filter((r) => r.byCode && r.skill !== "simile")).toEqual([]);
  });

  it("never counts a missing answer as right", () => {
    expect(metaphor(() => undefined).map((b) => b.passes)).toEqual([false, false]);
    expect(formatFiveSkillsReport(FIVE_SKILLS_SET, [voter("first", () => undefined)])).toContain("no answer");
  });
});

describe("the similes set and its report", () => {
  const files = (say: (kind: string) => "yes" | "no" | undefined): AnswerFile[] => [
    {
      reader: "first", model: "first", digest: "x", set: SIMILES_SET.length,
      answers: SIMILES_SET.map(({ kind }, row) => ({ row, ...(say(kind) ? { checklist: { ...GOOD, technique: say(kind)! } } : {}), ms: {} })),
    },
  ];
  // The rules are slow to read: once, then only the first model's answer changes
  let similes: ReturnType<typeof fiveSkillsRows>;
  beforeAll(() => {
    similes = fiveSkillsRows(SIMILES_SET, files(() => "no"));
  }, 30_000);
  const bars = (say: (kind: string) => "yes" | "no" | undefined) =>
    similesBars(similes.map((row, i) => ({ ...row, first: say(SIMILES_SET[i].kind), live: row.byCode ? "yes" : say(SIMILES_SET[i].kind) })));

  it("is on simile Tells, has none twice, and leaves every sentence to the models", () => {
    expect(new Set(SIMILES_SET.map((r) => r.show)).size).toBe(SIMILES_SET.length);
    expect(SIMILES_SET.filter((r) => TECHNIQUE.get(r.tell) !== "simile" || !readByModels(checkRules(r.tell, r.show)))).toEqual([]);
    expect(setFor("similes")).toMatchObject({ rows: SIMILES_SET });
  });

  it("the code is fooled by none of the look-alikes, and was by many", () => {
    const [code] = bars(right);
    expect([code.wrong.length, code.was]).toEqual([0, 11]);
  });

  it("passes only a first model that is right", () => {
    expect(bars(right).map((b) => b.passes)).toEqual([true, true, true, true]);
    expect(bars(() => "yes").map((b) => b.passes)).toEqual([true, false, false, true]);
    expect(bars(() => "no").map((b) => b.passes)).toEqual([true, true, true, false]);
    expect(bars(() => undefined).map((b) => b.passes)).toEqual([true, false, false, false]);
    expect(formatSimilesReport(SIMILES_SET, files(() => "no"))).toContain("| ❌ | A real simile is sent back |");
  });
});
