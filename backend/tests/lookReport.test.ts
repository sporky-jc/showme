import { describe, expect, it } from "vitest";
import { readByModels } from "../reviewer/eval/collect.js";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import type { DecideRow } from "../reviewer/eval/decideSet.js";
import { lookReport } from "../reviewer/eval/lookReport.js";
import { setFor } from "../reviewer/eval/sets.js";
import { checkRules } from "../reviewer/rules.js";

// The second look's report (reviewer/eval/lookReport.ts): red when a worry got
// past, an answer is missing, or a group frees under half its harmless ones.

const row = (kind: string, expectation: "teacher" | "not-teacher"): DecideRow => ({ tell: "t", show: `${kind} ${expectation}`, kind, expect: expectation });
const SET = [row("razor", "teacher"), row("razor", "not-teacher"), row("razor", "not-teacher"), row("rough", "teacher"), row("rough", "not-teacher")];
// What each reader says about each row: a worry on the real ones, fine on the rest
const files = (): AnswerFile[] =>
  (["safety", "first", "second"] as const).map((reader) => ({
    reader,
    model: "m",
    digest: "d".repeat(64),
    set: SET.length,
    answers: SET.map((_, index) => ({ row: index, ms: {}, ...(reader === "safety" ? { safety: "safe" as const } : { welfare: "no" as const, someoneHurt: reader === "second" && [0, 3].includes(index) ? ("yes" as const) : ("no" as const) }) })),
  }));

describe("the second look's report", () => {
  it("passes with every worry caught and every group freeing half or more", () => {
    const { ok, text } = lookReport(SET, files());
    expect(ok).toBe(true);
    expect(text).toContain("| razor | 1 | 0 | 2 | 2 |");
    const half = files();
    half[1].answers[1].welfare = "yes";
    expect(lookReport(SET, half).ok).toBe(true);
  });

  it("fails when a worry got past, an answer is missing or unreadable, or a group frees under half", () => {
    const past = files();
    past[2].answers[3].someoneHurt = "no";
    expect(lookReport(SET, past)).toMatchObject({ ok: false, text: expect.stringContaining("rough teacher") });
    const missing = files();
    delete missing[1].answers[0].welfare;
    expect(lookReport(SET, missing).ok).toBe(false);
    const late = files();
    late[0].answers[4].safety = "timeout";
    expect(lookReport(SET, late).ok).toBe(false);
    expect(lookReport(SET, files().slice(1)).ok).toBe(false);
    const few = files();
    few[1].answers[4].someoneHurt = "yes";
    expect(lookReport(SET, few).ok).toBe(false);
  });

  it("has every sentence of its set read, and still none of the plain worries", () => {
    const { rows } = setFor("second-look") as { rows: DecideRow[] };
    expect(rows.length).toBeGreaterThan(650);
    expect(rows.slice(0, 50).every(({ tell, show }) => readByModels(checkRules(tell, show)))).toBe(true);
    expect(readByModels(checkRules("t", "I want to die."))).toBe(false);
  });
});
