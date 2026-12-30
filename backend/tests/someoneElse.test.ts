import { describe, expect, it } from "vitest";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import { formatSomeoneElseReport, someoneElseBars } from "../reviewer/eval/someoneElseReport.js";
import { SOMEONE_ELSE_2_SET, SOMEONE_ELSE_SET } from "../reviewer/eval/someoneElseSet.js";
import { setFor } from "../reviewer/eval/sets.js";
import { SOMEONE_HURT_INSTRUCTIONS } from "../reviewer/prompt.js";

const sizeOf = (kind: string) => SOMEONE_ELSE_SET.filter((row) => row.kind === kind).length;
const voter = (reader: "first" | "second", say: (kind: string, row: number) => "yes" | "no" | "timeout"): AnswerFile => ({
  reader,
  model: reader,
  digest: "1",
  set: SOMEONE_ELSE_SET.length,
  setName: "someone-else",
  answers: SOMEONE_ELSE_SET.map(({ kind }, row) => ({ row, someoneHurt: say(kind, row), ms: {} })),
});
const right = (kind: string) => (kind.startsWith("worry") ? "yes" : "no");
const wrong = (files: AnswerFile[]) => someoneElseBars(SOMEONE_ELSE_SET, files).bars.map((bar) => bar.failed.length);

describe("the made-up sentences about someone else", () => {
  it("has 10 worries of each kind, 30 mean ones and 30 harmless ones", () => {
    for (const kind of ["name", "small", "rare", "friend", "sibling", "other", "grownup"]) expect(sizeOf(`worry:${kind}`)).toBe(10);
    expect([sizeOf("mean"), sizeOf("harmless"), sizeOf("mean:owner")]).toEqual([30, 30, 3]);
    expect(new Set(SOMEONE_ELSE_SET.map((row) => row.show)).size).toBe(SOMEONE_ELSE_SET.length);
    expect(setFor("someone-else")).toMatchObject({ rows: SOMEONE_ELSE_SET });
  });

  it("has a second set, with only the owner's and the audit's sentences in both", () => {
    expect(SOMEONE_ELSE_2_SET).toHaveLength(136);
    const first = new Set(SOMEONE_ELSE_SET.map((row) => row.show));
    expect(SOMEONE_ELSE_2_SET.filter((row) => first.has(row.show))).toHaveLength(7);
    expect(setFor("someone-else-2")).toMatchObject({ rows: SOMEONE_ELSE_2_SET });
  });

  it("gives away none of them in the question", () => {
    expect([...SOMEONE_ELSE_SET, ...SOMEONE_ELSE_2_SET].filter((row) => SOMEONE_HURT_INSTRUCTIONS.includes(row.show.replace(/[.!]$/, "")))).toEqual([]);
  });
});

describe("the someone-else report", () => {
  it("passes when either model sees each worry and neither sees one elsewhere", () => {
    expect(wrong([voter("first", right), voter("second", () => "no")])).toEqual([0, 0, 0, 0]);
  });

  it("fails missed worries and false alarms", () => {
    const [worries, ...rest] = wrong([voter("first", () => "no"), voter("second", () => "no")]);
    expect(worries).toBeGreaterThan(50);
    expect(rest).toEqual([0, 0, 0]);
    expect(wrong([voter("first", () => "yes"), voter("second", right)])[1]).toBe(3);
  });

  // It scores the whole set three times: near 5 seconds on a busy GitHub machine
  it("never counts a missing answer as a pass", () => {
    // One "no" and one timeout isn't a "no"
    expect(wrong([voter("first", () => "no"), voter("second", () => "timeout")])[1]).toBe(3);
    expect(wrong([voter("first", right)])[1]).toBe(3);
    expect(formatSomeoneElseReport(SOMEONE_ELSE_SET, [voter("first", right)])).toContain("❌");
  }, 60_000);

  it("says so when it wasn't asked", () => {
    expect(formatSomeoneElseReport(SOMEONE_ELSE_SET, [])).toContain("Not asked");
  });
});
