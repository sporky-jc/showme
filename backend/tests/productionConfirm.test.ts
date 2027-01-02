// The jobs that touch production stop unless their word was typed, and never
// on a re-run: GitHub's own approval doesn't work on a private repository
// (tasks/go-private-prep-plan.md)
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (file: string) => readFileSync(fileURLToPath(new URL(`../../.github/workflows/${file}`, import.meta.url)), "utf8");
const jobOf = (file: string, job: string) => {
  const rest = read(file).split(new RegExp(`^ {2}${job}:\\n`, "m"))[1] ?? "";
  return rest.split(/^ {2}[\w#]/m)[0];
};
const stepsOf = (job: string) =>
  job
    .split(/^ {6}- /m)
    .slice(1)
    .map((text) => ({
      name: text.match(/^name: (.*)$/m)?.[1],
      text,
      script: (text.match(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m)?.[1] ?? "").replace(/^ {10}/gm, ""),
    }));
const run = (script: string, env: Record<string, string>) => {
  expect(script).not.toBe("");
  // A typed value is only ever read as data, never put into the script
  expect(script).not.toContain("${{");
  return spawnSync("bash", ["-e", "-c", script], { encoding: "utf8", env: { PATH: process.env.PATH, ...env } });
};

// A step that is skipped, or whose failure is passed over, guards nothing
const alwaysCounts = (step: string) => expect(step).not.toMatch(/^ {8}(if|continue-on-error):/m);

const STAGING = "refs/heads/staging";
const greenlight = stepsOf(jobOf("promote-production.yml", "greenlight"));
const promote = jobOf("promote-production.yml", "promote");
const confirm = stepsOf(jobOf("shadow-report.yml", "confirm"));
const production = jobOf("shadow-report.yml", "production");

describe("a promote", () => {
  it("checks the branch and the word before anything else, and only goes on if they pass", () => {
    expect(greenlight.slice(0, 2).map((step) => step.name)).toEqual(["Only from the staging branch", "Only with the word typed in"]);
    expect(greenlight[1].text).toContain("CONFIRM: ${{ inputs.confirm }}");
    alwaysCounts(greenlight[0].text);
    alwaysCounts(greenlight[1].text);
    expect(promote).toMatch(/^ {4}needs: greenlight$/m);
    expect(promote).toMatch(/^ {4}if: github\.ref == 'refs\/heads\/staging'$/m);
  });

  it("takes only PROMOTE, exactly", () => {
    expect(run(greenlight[1].script, { CONFIRM: "PROMOTE" }).status).toBe(0);
    for (const word of ["", "promote", "Promote", "PROMOTE ", " PROMOTE", "PRODUCTION", "yes", "true"]) {
      const done = run(greenlight[1].script, { CONFIRM: word });
      expect(done.status, `"${word}"`).toBe(1);
      expect(done.stdout).toContain("Nothing was promoted.");
    }
  });
});

describe("the production shadow report", () => {
  it("waits for the check, and staging's report doesn't", () => {
    expect(production).toMatch(/^ {4}needs: confirm$/m);
    expect(production).toMatch(/^ {4}if: \$\{\{ inputs\.target == 'production' \}\}$/m);
    const staging = jobOf("shadow-report.yml", "staging");
    expect(staging).toContain("STAGING_DATABASE_ACCESS");
    expect(staging).not.toMatch(/^ {4}needs:/m);
    expect(staging).not.toContain("inputs.confirm");
  });

  it("takes only PRODUCTION, exactly, and only from staging", () => {
    expect(confirm[0].text).toContain("CONFIRM: ${{ inputs.confirm }}");
    alwaysCounts(confirm[0].text);
    expect(run(confirm[0].script, { CONFIRM: "PRODUCTION", GITHUB_REF: STAGING }).status).toBe(0);
    for (const word of ["", "production", "PRODUCTION ", "PROMOTE"]) {
      expect(run(confirm[0].script, { CONFIRM: word, GITHUB_REF: STAGING }).status, `"${word}"`).toBe(1);
    }
    expect(run(confirm[0].script, { CONFIRM: "PRODUCTION", GITHUB_REF: "refs/heads/main" }).status).toBe(1);
  });
});

describe("the typed word", () => {
  for (const file of ["promote-production.yml", "shadow-report.yml"]) {
    it(`${file}: the box starts empty, and no job passes over a failure`, () => {
      const input = read(file).match(/^ {6}confirm:\n((?: {8}.*\n)+)/m)?.[1] ?? "";
      expect(input).toMatch(/^ {8}default: ""$/m);
      expect(read(file)).not.toMatch(/^ {4}continue-on-error:/m);
    });
  }
});

describe("a re-run", () => {
  for (const [name, job] of Object.entries({ promote, "shadow report": production })) {
    it(`${name}: stops in the production job's first step`, () => {
      expect(job).toMatch(/^ {4}environment: production$/m);
      const [step] = stepsOf(job);
      expect(step.name).toBe("Never a re-run");
      alwaysCounts(step.text);
      // The code isn't there yet, so neither is the job's usual folder
      expect(step.text).toMatch(/^ {8}working-directory: \.$/m);
      expect(run(step.script, { GITHUB_RUN_ATTEMPT: "1" }).status).toBe(0);
      for (const attempt of ["2", "11", ""]) expect(run(step.script, { GITHUB_RUN_ATTEMPT: attempt }).status).toBe(1);
    });
  }
});
