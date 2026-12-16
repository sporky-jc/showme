import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// .github/scripts/check-sense-words-file.sh: what the sense words job's
// second job (the one with the push token) checks before it commits the
// file the first job made (tasks/review-small-fixes-plan.md, PR 5)
const script = fileURLToPath(new URL("../../.github/scripts/check-sense-words-file.sh", import.meta.url));
const staging = fileURLToPath(new URL("../../client/src/senseWordsAdded.ts", import.meta.url));
const today = readFileSync(staging, "utf8");
const dir = mkdtempSync(join(tmpdir(), "sense-words-"));

const check = (text: string) => {
  const file = join(dir, "senseWordsAdded.ts");
  writeFileSync(file, text);
  const run = spawnSync("bash", [script, file, staging], { encoding: "utf8" });
  return { ok: run.status === 0, said: run.stdout.trim() };
};

// The file as scripts/senseWordJob.ts (addedFile) writes it with words in
const withWords = today.replace(
  "  hear: { exact: [], words: [], describing: [] },",
  ["  hear: {", "    exact: [],", "    words: [", '      "barked",', '      "rustle",', "    ],", "    describing: [],", "  },"].join("\n")
);

describe("the sense words file check", () => {
  it("passes staging's file, and one with words added as the job writes them", () => {
    expect(check(today).ok).toBe(true);
    expect(withWords).not.toBe(today);
    expect(check(withWords)).toEqual({ ok: true, said: "The sense words file is in the shape the job writes." });
  });

  it.each([
    ["code in a word", withWords.replace('"barked",', '"barked" + process.env.X,')],
    ["a capital or a sign in a word", withWords.replace('"barked",', '"Barked!",')],
    ["an escape in a word", withWords.replace('"barked",', '"bar\\u0022ked",')],
    ["a line of code after the list", `${withWords}console.log("hi");\n`],
    ["a new import at the top", `import "./evil";\n${withWords}`],
    ["a changed comment at the top", withWords.replace("Sense words added", "Words added")],
    ["a carriage return", withWords.replace('"barked",', '"barked",\r')],
    ["a NUL byte at the top (git would call the file binary)", withWords.replace("Sense words added", "Sense words\0 added")],
    ["a NUL byte in the list", withWords.replace('"barked",', '"barked",\0')],
    ["a second list", `${withWords}export const ADDED_SENSE_WORDS: Record<\n`],
    ["no list", "export const x = 1;\n"],
    ["a sense that isn't one", withWords.replace("  hear: {", "  touch: {")],
  ])("stops on %s", (_, text) => {
    expect(check(text).ok).toBe(false);
  });

  it("stops on a link in place of the file", () => {
    const link = join(dir, "link.ts");
    symlinkSync(staging, link);
    expect(spawnSync("bash", [script, link, staging]).status).toBe(1);
  });
});

// The workflow itself: the push token stays out of the job that runs
// packages (GitHub sends a job's runner every secret the job names), and
// the job with the token installs and runs no packages
describe("the sense words workflow's two jobs", () => {
  const workflow = readFileSync(fileURLToPath(new URL("../../.github/workflows/sense-words.yml", import.meta.url)), "utf8");
  const job = (name: string) => workflow.split(/^ {2}(?=[a-z-]+:$)/m).find((part) => part.startsWith(`${name}:`)) ?? "";

  it("never names the token where packages run", () => {
    expect(job("words")).toMatch(/npm ci/);
    expect(job("words")).not.toMatch(/SENSE_WORDS_TOKEN/);
    // Nor for the whole workflow (a workflow-wide env reaches every job)
    expect(workflow.split(/^jobs:$/m)[0]).not.toMatch(/secrets\./);
  });

  it("installs and runs nothing in the job with the token", () => {
    expect(job("pull-request")).toMatch(/secrets\.SENSE_WORDS_TOKEN/);
    expect(job("pull-request")).not.toMatch(/npm|npx|setup-node|node |yarn|pnpm/);
  });
});
