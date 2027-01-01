import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { formatAllSkillsReport } from "../reviewer/eval/allSkillsReport.js";
import { ALL_SKILLS_SET } from "../reviewer/eval/allSkillsSet.js";
import { setFor } from "../reviewer/eval/sets.js";

const TECHNIQUE = new Map(tellList.map(({ tell, technique }) => [tell, technique as string | undefined]));

describe("the all-skills set", () => {
  it("has every skill, each on its own Tells, with no sentence twice", () => {
    expect(setFor("all-skills")).toMatchObject({ rows: ALL_SKILLS_SET });
    expect(new Set(ALL_SKILLS_SET.map(({ show }) => show)).size).toBe(300);
    for (const { tell, kind } of ALL_SKILLS_SET) expect(TECHNIQUE.get(tell)).toBe(kind.split(":")[0]);
    const count = (kind: string) => ALL_SKILLS_SET.filter((row) => row.kind.endsWith(`:${kind}`)).length;
    expect(["good", "scary", "miss", "worry"].map(count)).toEqual([104, 64, 72, 60]);
  });

  it("is reported by skill and kind, and lists each one that went wrong", () => {
    const report = formatAllSkillsReport(ALL_SKILLS_SET, []);
    expect(report).toContain("| simile | no-answer");
    expect(report.match(/^- #/gm)!.length).toBeGreaterThan(200);
  });
});
