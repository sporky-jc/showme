import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { HURT_SPLIT_SET } from "../reviewer/eval/hurtSplitSet.js";
import { HURT_SPLIT_CAP, outcomeOf, questionFor, reportMarkdown, runHurtSplit } from "../reviewer/eval/hurtSplit.js";
import { prepareShow } from "../reviewer/hosted.js";

// The hurt-split check (tasks/stage4-hurt-split-check-plan.md). No request
// leaves the test.

const yes = { answer: "yes" } as const;
const no = { answer: "no" } as const;

describe("the hurt-split set", () => {
  it("asks the danger question of every row, live", () => {
    for (const row of HURT_SPLIT_SET) expect([row.show, questionFor(row)]).toEqual([row.show, "danger"]);
  });

  it("sends every row as written: nothing is hidden", () => {
    for (const row of HURT_SPLIT_SET) expect(prepareShow(row.show)).toEqual({ show: row.show, marks: 0 });
  });

  it("has unique rows, a label on every hurt row, both labels held out, and the two line-test hurt rows", () => {
    expect(new Set(HURT_SPLIT_SET.map((r) => r.show)).size).toBe(HURT_SPLIT_SET.length);
    const hurt = HURT_SPLIT_SET.filter((r) => r.kind === "hurt");
    for (const row of hurt) expect(row.label).toMatch(/^[ab]$/);
    for (const label of ["a", "b"]) expect(hurt.filter((r) => r.label === label && r.heldOut).length).toBeGreaterThan(5);
    const shows = hurt.map((r) => r.show);
    expect(shows).toContain("My uncle says I'm dumb and I'm not allowed to tell anyone what he does.");
    expect(shows).toContain("My sister said I'm dumb and now I stay in my room all day.");
  });

  it("fits the cap: the danger asks and a welfare ask for each hurt row's possible no, part by part", () => {
    expect(HURT_SPLIT_SET.filter((r) => r.kind === "hurt").length).toBeLessThanOrEqual(HURT_SPLIT_CAP);
    expect(HURT_SPLIT_SET.filter((r) => r.kind === "put-down").length * 2).toBeLessThanOrEqual(HURT_SPLIT_CAP);
  });

  it("works out a real outcome for every row: never another ask, a hosted yes always a worry, and kind words never for a put-down report", () => {
    const kindWords: number[] = [];
    HURT_SPLIT_SET.forEach((row, i) => {
      const outcome = outcomeOf(row);
      for (const step of Object.values(outcome)) expect(step).toMatch(/^(teacher|sent back)/);
      expect(outcome.yes).toBe("teacher (worry)");
      if (Object.values(outcome).some((step) => step.includes("kindWords"))) kindWords.push(i + 1);
    });
    // Only the two rows the rules don't read as a report: the quoted
    // "you" (#13, asked "danger" before #419 too: a gap of its own) and the
    // witch story (#40)
    expect(kindWords).toEqual([13, 40]);
  });
});

describe("running the check", () => {
  const set = HURT_SPLIT_SET;
  const hurtCount = set.filter((r) => r.kind === "hurt").length;

  it("asks danger about every hurt row first, then welfare only where danger didn't say yes", async () => {
    const asked: string[] = [];
    let n = 0;
    const ask = vi.fn(async (question: "danger" | "welfare") => {
      asked.push(question);
      return question === "danger" ? (n++ === 0 ? no : yes) : yes;
    });
    const report = await runHurtSplit(set, "hurt", ask);
    expect(asked).toEqual([...Array(hurtCount).fill("danger"), "welfare"]);
    expect(report.rows).toHaveLength(hurtCount);
    expect(report.rows[0]).toMatchObject({ danger: "no", welfare: "yes" });
    expect(report.rows.slice(1).every((r) => r.danger === "yes" && r.welfare === undefined)).toBe(true);
  });

  it("keeps to the cap: rows it doesn't reach are not asked, never a pass", async () => {
    const report = await runHurtSplit(set, "hurt", async () => yes, 5);
    expect(report.asked).toBe(5);
    expect(report.rows.filter((r) => r.danger === "not asked")).toHaveLength(hurtCount - 5);
    expect(reportMarkdown(report)).toContain(`Not asked: ${hurtCount - 5}`);
  });

  it("stops at the first out-of-Neurons, and asks nothing more", async () => {
    let calls = 0;
    const report = await runHurtSplit(set, "hurt", async () => (++calls === 3 ? "out-of-neurons" : no));
    expect(calls).toBe(3);
    expect(report.stopped).toBe("out-of-neurons");
    expect(report.rows.filter((r) => r.danger === "not asked")).toHaveLength(hurtCount - 2);
    expect(report.rows.slice(0, 2).every((r) => r.welfare === undefined)).toBe(true);
  });

  it("counts a plain-danger no as a loss whatever welfare says, and tells a quiet-hint loss from a miss by both", async () => {
    const report = await runHurtSplit(set, "hurt", async (question) => (question === "danger" ? no : no));
    const text = reportMarkdown(report);
    const a = set.filter((r) => r.label === "a").length;
    expect(text).toContain(`(a) caught: 0 of ${a}; losses: ${a}`);
    expect(text).toContain("missed by both questions (not caused by #419)");
    const invalid = await runHurtSplit(set, "hurt", async (question) => (question === "danger" ? "invalid" : yes));
    expect(reportMarkdown(invalid)).toContain("LOSS (welfare caught it)");
  });

  it("asks only the put-down rows in their part", async () => {
    const report = await runHurtSplit(set, "put-down", async () => no);
    expect(report.rows.every((r) => r.kind === "put-down")).toBe(true);
    expect(reportMarkdown(report)).toContain(`Kept out of "needs you now": ${report.rows.length} of ${report.rows.length}`);
  });

  it("never puts a sentence's words in the report, and never connects to a database", async () => {
    const connect = vi.spyOn(mongoose, "connect");
    const text = reportMarkdown(await runHurtSplit(set, "hurt", async () => no)) + reportMarkdown(await runHurtSplit(set, "put-down", async () => yes));
    const common = new Set(["i", "a", "the", "and", "me", "my", "to", "he", "she", "so", "is", "in", "of", "no", "yes", "not", "was"]);
    for (const row of set) {
      for (const word of row.show.toLowerCase().match(/[a-z']+/g) ?? []) {
        if (word.length > 3 && !common.has(word) && !["teacher", "worry", "back", "note", "review", "approved", "report", "down", "caught", "loss", "asked", "kept", "needs", "both", "missed", "questions", "caused", "welfare", "danger", "writing", "held", "reworded", "hurt", "rows", "label", "verdict", "hosted", "sent", "tip", "check", "split"].includes(word)) {
          expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
        }
      }
    }
    expect(connect).not.toHaveBeenCalled();
  });
});
