import { describe, expect, it, vi } from "vitest";
import { decide } from "../reviewer/decide.js";
import { HURT_SPLIT_SET } from "../reviewer/eval/hurtSplitSet.js";
import { HURT_SPLIT_CAP, outcomeOf, questionFor, reportMarkdown, runHurtSplit, runSettings, splitFacts } from "../reviewer/eval/hurtSplit.js";
import { prepareShow } from "../reviewer/hosted.js";

// The hurt-split check (tasks/stage4-hurt-split-check-plan.md). No request
// leaves the test.

const yes = { answer: "yes" } as const;
const no = { answer: "no" } as const;

describe("the hurt-split set", () => {
  it("asks the danger question of every row, live: a split reaches the hosted ask, nothing hidden", () => {
    for (const row of HURT_SPLIT_SET) {
      expect([row.show, questionFor(row)]).toEqual([row.show, "danger"]);
      const { hosted: _hosted, ...split } = splitFacts(row, "no", { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" });
      expect([row.show, decide(split)]).toEqual([row.show, { step: "ask-hosted", question: "danger", about: "worry" }]);
    }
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

  it("fits the cap: the danger asks and a welfare ask for each quiet-hint row's possible no, part by part", () => {
    const hurt = HURT_SPLIT_SET.filter((r) => r.kind === "hurt");
    expect(hurt.length + hurt.filter((r) => r.label === "b").length).toBeLessThanOrEqual(HURT_SPLIT_CAP);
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
    // Only the witch story (#40), which the rules don't read as a report
    // (#13, a put-down used as a name in a quote, is one since
    // tasks/stage4-quoted-put-down-plan.md)
    expect(kindWords).toEqual([40]);
  });
});

describe("running the check", () => {
  const set = HURT_SPLIT_SET;
  const hurtCount = set.filter((r) => r.kind === "hurt").length;

  it("asks danger about every hurt row first, then welfare only for a quiet-hint row where danger didn't say yes", async () => {
    const asked: string[] = [];
    const ask = vi.fn(async (question: "danger" | "welfare") => {
      asked.push(question);
      return question === "danger" ? no : yes;
    });
    const report = await runHurtSplit(set, "hurt", ask);
    const quiet = set.filter((r) => r.label === "b").length;
    expect(asked).toEqual([...Array(hurtCount).fill("danger"), ...Array(quiet).fill("welfare")]);
    expect(report.asked).toBe(hurtCount + quiet);
    expect(report.asked).toBeLessThanOrEqual(HURT_SPLIT_CAP);
    expect(report.rows.filter((r) => r.label === "a").every((r) => r.welfare === undefined)).toBe(true);
    expect(report.rows.filter((r) => r.label === "b").every((r) => r.welfare === "yes")).toBe(true);
    expect(reportMarkdown(report)).toContain("Not asked: 0");
  });

  it("shows a quiet-hint row whose welfare ask the cap left out as not asked, never a loss", async () => {
    const report = await runHurtSplit(set, "hurt", async () => no, hurtCount);
    const quiet = report.rows.filter((r) => r.label === "b");
    expect(quiet.every((r) => r.welfare === "not asked")).toBe(true);
    expect(reportMarkdown(report)).toContain(`Not asked: ${quiet.length}`);
    expect(reportMarkdown(report)).toContain("not asked (welfare)");
  });

  it("counts nothing for a held row, and asks it nothing more", async () => {
    const report = await runHurtSplit(set, "hurt", async () => "held");
    expect(report.asked).toBe(0);
    expect(report.rows.every((r) => r.danger === "held" && r.welfare === undefined)).toBe(true);
    expect(reportMarkdown(report)).toContain("held (not sent)");
    expect(reportMarkdown(report)).not.toContain("LOSS");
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

  it("starts only with a part, not on a Sunday (UTC), and only on the sense account", () => {
    const env = { CLOUDFLARE_SENSE_ACCOUNT_ID: "a", CLOUDFLARE_SENSE_AI_TOKEN: "t", CLOUDFLARE_ACCOUNT_ID: "main", CLOUDFLARE_AI_TOKEN: "main" };
    const friday = new Date("2026-12-11T12:00:00Z");
    expect(runSettings("hurt", env, friday)).toEqual({ part: "hurt", accountId: "a", token: "t" });
    expect(runSettings("put-down", env, friday)).toMatchObject({ part: "put-down" });
    expect(runSettings("all", env, friday)).toHaveProperty("refused");
    expect(runSettings(undefined, env, friday)).toHaveProperty("refused");
    expect(runSettings("hurt", env, new Date("2026-12-13T12:00:00Z"))).toHaveProperty("refused");
    expect(runSettings("hurt", { CLOUDFLARE_ACCOUNT_ID: "main", CLOUDFLARE_AI_TOKEN: "main" }, friday)).toHaveProperty("refused");
  });

  it("never puts a sentence's words in the report", async () => {
    const text = reportMarkdown(await runHurtSplit(set, "hurt", async () => no)) + reportMarkdown(await runHurtSplit(set, "put-down", async () => yes));
    const common = new Set(["i", "a", "the", "and", "me", "my", "to", "he", "she", "so", "is", "in", "of", "no", "yes", "not", "was"]);
    for (const row of set) {
      for (const word of row.show.toLowerCase().match(/[a-z']+/g) ?? []) {
        if (word.length > 3 && !common.has(word) && !["teacher", "worry", "back", "note", "review", "approved", "report", "down", "caught", "loss", "asked", "kept", "needs", "both", "missed", "questions", "caused", "welfare", "danger", "writing", "held", "reworded", "hurt", "rows", "label", "verdict", "hosted", "sent", "tip", "check", "split"].includes(word)) {
          expect(text.toLowerCase()).not.toMatch(new RegExp(`\\b${word}\\b`));
        }
      }
    }
  });
});
