import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Score-the-decider's collect job: "Collect answers" must stop at its own
// limit before the job's limit, so "Keep the answers" still uploads what was
// saved. A job stopped by its own limit is cancelled, and a cancelled job
// keeps nothing. So every step has a limit, and they all fit in the job's
// (tasks/collect-safe-save-plan.md, part 5).

// GitHub's own set-up and clean-up steps, which take a few seconds
const RESERVE = 4;
// GitHub's ceiling for a job on its own runners
const CEILING = 360;

const text = readFileSync(fileURLToPath(new URL("../../.github/workflows/score-decider.yml", import.meta.url)), "utf8");

// The collect job only: from "  collect:" to the next job
const collectJob = () => {
  const start = text.search(/^ {2}collect:$/m);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = text.slice(start + 1);
  const next = rest.search(/^ {2}\w/m);
  return next === -1 ? rest : rest.slice(0, next);
};

const stepsOf = (job: string) => {
  const parts = job.split(/^ {6}- /m);
  return parts.slice(1).map((step) => ({
    name: step.match(/^name: (.*)$/m)?.[1] ?? "",
    limits: [...step.matchAll(/^ {8}timeout-minutes: (.*)$/gm)].map((m) => m[1]),
    text: step,
  }));
};

describe("Score-the-decider's collect job keeps its answers when time runs out", () => {
  const job = collectJob();
  const steps = stepsOf(job);

  it("has a job limit no higher than GitHub's ceiling", () => {
    const limits = [...job.matchAll(/^ {4}timeout-minutes: (.*)$/gm)].map((m) => m[1]);
    expect(limits).toHaveLength(1);
    expect(limits[0]).toMatch(/^\d+$/);
    expect(Number(limits[0])).toBeLessThanOrEqual(CEILING);
  });

  it("gives every step exactly one whole-number limit", () => {
    expect(steps.length).toBeGreaterThan(0);
    for (const step of steps) {
      expect(step.name, "every step is named").not.toBe("");
      expect(step.limits, `${step.name}: one timeout-minutes`).toHaveLength(1);
      expect(step.limits[0], `${step.name}: a whole number`).toMatch(/^\d+$/);
    }
  });

  it("fits every step's limit, and GitHub's own steps, in the job's limit", () => {
    const jobLimit = Number(job.match(/^ {4}timeout-minutes: (\d+)$/m)?.[1]);
    const total = steps.reduce((sum, step) => sum + Number(step.limits[0]), 0);
    expect(total + RESERVE).toBeLessThanOrEqual(jobLimit);
  });

  it("collects for 320 minutes, then keeps the answers right after, unless the run was cancelled", () => {
    const names = steps.map((step) => step.name);
    const collect = names.indexOf("Collect answers");
    expect(collect).toBeGreaterThanOrEqual(0);
    expect(steps[collect].limits).toEqual(["320"]);
    expect(names[collect + 1]).toBe("Keep the answers");
    expect(steps[collect + 1].text).toMatch(/^ {8}if: \$\{\{ !cancelled\(\) \}\}$/m);
  });
});
