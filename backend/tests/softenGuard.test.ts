import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

// The soften check's first step (read from the workflow and run with bash, as
// GitHub runs it), with a stand-in gh and date. Its answers must come from a
// Score-the-decider run of staging's own code: started by hand on staging,
// at a commit staging holds (tasks/soften-answers-from-staging-plan.md)
const text = readFileSync(fileURLToPath(new URL("../../.github/workflows/ask-hosted-soften.yml", import.meta.url)), "utf8");
const step = text.split(/^ {6}- name: /m).find((s) => s.startsWith("Only from staging, the right inputs, and Neurons to spare\n"));
const block = step!.split(/^ {8}run: \|\n/m)[1];
const script = block
  .split("\n")
  .filter((line, i, all) => !(i === all.length - 1 && line === ""))
  .map((line) => line.replace(/^ {10}/, ""))
  .join("\n");

const STAGING_SHA = "a".repeat(40);
const RUN_SHA = "b".repeat(40);

const dir = mkdtempSync(join(tmpdir(), "soften-guard-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
// gh api <path> --jq <filter>: answers from the JSON files the test writes,
// through jq, as gh's --jq does; a missing file is a failed call
writeFileSync(
  join(dir, "gh"),
  `#!/usr/bin/env bash
[ "$1" = api ] || exit 9
path=$2; filter=$4
case "$path" in
  */actions/runs/*/jobs*) file=jobs ;;
  */actions/workflows/*) file=list ;;
  */actions/runs/*) file=run ;;
  */compare/*) file=compare; echo "$path" > "$FAKE/compare-path" ;;
  *) exit 9 ;;
esac
[ -f "$FAKE/$file.json" ] || exit 1
jq -r "$filter" "$FAKE/$file.json"
`,
);
writeFileSync(join(dir, "date"), `#!/usr/bin/env bash\ncase "$*" in *%Y*) echo 2026-12-15 ;; *) echo 15 ;; esac\n`);
chmodSync(join(dir, "gh"), 0o755);
chmodSync(join(dir, "date"), 0o755);
writeFileSync(join(dir, "guard.sh"), script);

let n = 0;
function guard(run: Record<string, unknown>, compare: string | null, env: Record<string, string> = {}) {
  const fake = mkdtempSync(join(dir, `case-${n++}-`));
  writeFileSync(join(fake, "run.json"), JSON.stringify(run));
  if (compare !== null) writeFileSync(join(fake, "compare.json"), JSON.stringify({ status: compare }));
  writeFileSync(join(fake, "list.json"), JSON.stringify({ workflow_runs: [] }));
  const { GH_TOKEN: _token, ...rest } = process.env;
  const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(dir, "guard.sh")], {
    encoding: "utf8",
    env: {
      ...rest,
      PATH: `${dir}:${process.env.PATH}`,
      FAKE: fake,
      GITHUB_REF: "refs/heads/staging",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_RUN_ID: "999",
      GITHUB_SHA: STAGING_SHA,
      REPO: "owner/repo",
      PART: "1",
      ANSWERS_RUN: "123",
      TEST_IS_SET: "true",
      TEST_IS_SENSE: "false",
      TEST_IS_MAIN: "false",
      ...env,
    },
  });
  let comparePath = "";
  try {
    comparePath = readFileSync(join(fake, "compare-path"), "utf8").trim();
  } catch {
    // no compare asked
  }
  return { status: result.status, out: `${result.stdout}${result.stderr}`, comparePath };
}

const good = {
  path: ".github/workflows/score-decider.yml",
  event: "workflow_dispatch",
  conclusion: "success",
  head_branch: "staging",
  head_sha: RUN_SHA,
};

describe("the soften check's guard", () => {
  it("is plain shell: no ${{ }} in it (this run's commit comes from $GITHUB_SHA)", () => {
    expect(script).not.toContain("${{");
    expect(script).toContain("Run this from staging.");
  });

  it("takes a run of staging's code: started on staging, at a commit staging holds", () => {
    for (const status of ["ahead", "identical"]) {
      const result = guard(good, status);
      expect(result.out).toBe("");
      expect(result.status).toBe(0);
      // Asked against this run's own commit, not the name "staging"
      expect(result.comparePath).toBe(`repos/owner/repo/compare/${RUN_SHA}...${STAGING_SHA}?per_page=1`);
    }
  });

  it("refuses a run whose commit staging doesn't hold (a branch's code)", () => {
    for (const status of ["behind", "diverged"]) {
      const result = guard(good, status);
      expect(result.status).toBe(1);
      expect(result.out).toContain("Use a Score-the-decider run of staging's code.");
    }
  });

  it("refuses when GitHub can't say whether staging holds it", () => {
    const result = guard(good, null);
    expect(result.status).toBe(1);
    expect(result.out).not.toBe("");
  });

  it("refuses a run started on another branch, or on a tag named like one", () => {
    for (const head_branch of ["my-branch", "", null]) {
      const result = guard({ ...good, head_branch }, "ahead");
      expect(result.status).toBe(1);
      expect(result.out).toContain("Use a Score-the-decider run started by hand on staging that finished with success.");
    }
  });

  it("refuses a run whose commit isn't a full commit id", () => {
    for (const head_sha of [null, "", "abc", `${RUN_SHA}x`]) {
      const result = guard({ ...good, head_sha }, "ahead");
      expect(result.status).toBe(1);
      expect(result.comparePath).toBe("");
    }
  });

  it("still refuses what it did before: a pull request's run, a failed one, another workflow's", () => {
    for (const run of [
      { ...good, event: "pull_request" },
      { ...good, conclusion: "failure" },
      { ...good, path: ".github/workflows/measure-small-models.yml" },
    ]) {
      const result = guard(run, "ahead");
      expect(result.status).toBe(1);
      expect(result.out).toContain("started by hand on staging");
    }
  });

  it("still refuses a run of this check that isn't from staging", () => {
    const result = guard(good, "ahead", { GITHUB_REF: "refs/heads/my-branch" });
    expect(result.status).toBe(1);
    expect(result.out).toContain("Run this from staging.");
  });
});
