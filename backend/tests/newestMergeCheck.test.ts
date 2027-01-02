// The staging deploy's two "is this the newest merge?" checks
// (test-and-deploy-staging.yml), run as GitHub runs them, with a stand-in git:
// they sign in (a private repository can't be read without it), and deploy
// nothing when the answer is another commit or none (tasks/go-private-prep-plan.md)
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const workflow = readFileSync(fileURLToPath(new URL("../../.github/workflows/test-and-deploy-staging.yml", import.meta.url)), "utf8");
const TOKEN = "a-made-up-token";
const AUTH = Buffer.from(`x-access-token:${TOKEN}`).toString("base64");
const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);

const stepOf = (name: string) => {
  const step = workflow.split(/^ {6}- /m).find((text) => text.startsWith(`name: ${name}\n`)) ?? "";
  const script = step.match(/^ {8}run: \|\n((?: {10}.*\n|\n)+)/m)?.[1] ?? "";
  return { step, script: script.replace(/^ {10}/gm, "") };
};

// What git answers: a commit, or nothing (it failed)
const run = (script: string, tip: string, ref = "refs/heads/staging") => {
  const dir = mkdtempSync(join(tmpdir(), "newest-"));
  try {
    const answer = tip ? `printf '%s\\trefs/heads/staging\\n' ${tip}` : "echo 'fatal: could not read' >&2; exit 128";
    writeFileSync(join(dir, "git"), `#!/bin/sh\nprintf '%s\\n' "$@" > "${dir}/args"\n${answer}\n`);
    chmodSync(join(dir, "git"), 0o755);
    for (const file of ["args", "output", "summary"]) writeFileSync(join(dir, file), "");
    // "bash -e", without pipefail: GitHub's own default shell
    const done = spawnSync("bash", ["-e", "-c", script], {
      encoding: "utf8",
      cwd: dir,
      env: {
        PATH: `${dir}:${process.env.PATH}`,
        GH_TOKEN: TOKEN,
        REPO_URL: "https://github.com/someone/somewhere.git",
        GITHUB_REF: ref,
        GITHUB_SHA: SHA,
        GITHUB_OUTPUT: join(dir, "output"),
        GITHUB_STEP_SUMMARY: join(dir, "summary"),
      },
    });
    const read = (file: string) => readFileSync(join(dir, file), "utf8");
    return { status: done.status, log: done.stdout + done.stderr, args: read("args").split("\n"), output: read("output"), summary: read("summary") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const first = stepOf("Compare this commit with the tip of staging");
const second = stepOf("Stop if a newer merge is on staging");

describe("the staging deploy's newest-merge checks", () => {
  for (const [name, { step, script }] of Object.entries({ first, second })) {
    it(`${name}: signs in for that one command, and shows the token only to hide it`, () => {
      expect(step).toMatch(/^ {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
      expect(script.indexOf("::add-mask::")).toBeLessThan(script.indexOf("ls-remote"));
      expect(script).not.toContain("${{");
      const done = run(script, SHA);
      expect(done.status).toBe(0);
      expect(done.args).toEqual([
        "-c",
        `http.https://github.com/.extraheader=AUTHORIZATION: basic ${AUTH}`,
        "ls-remote",
        "https://github.com/someone/somewhere.git",
        "refs/heads/staging",
        "",
      ]);
      // GitHub reads this line to hide the value in the rest of the log
      expect(done.log).toBe(`::add-mask::${AUTH}\n`);
      expect(done.output + done.summary).not.toContain(AUTH);
      expect(done.output + done.summary).not.toContain(TOKEN);
    });

    it(`${name}: deploys nothing when the tip can't be read`, () => {
      const done = run(script, "");
      expect(done.status).toBe(1);
      expect(done.log).toContain("::error::Couldn't read the tip of staging, so nothing is deployed.");
      expect(done.output).toBe("");
    });
  }

  it("first: says whether this commit is the newest merge", () => {
    expect(run(first.script, SHA).output).toBe("deploy=true\n");
    expect(run(first.script, OTHER).output).toBe("deploy=false\n");
  });

  it("first: a branch started by hand deploys without asking", () => {
    const done = run(first.script, "", "refs/heads/try-it");
    expect(done.output).toBe("deploy=true\n");
    expect(done.args).toEqual([""]);
  });

  it("neither check can be switched off or passed over", () => {
    expect(first.step).not.toMatch(/^ {8}(if|continue-on-error):/m);
    expect(second.step).not.toMatch(/^ {8}continue-on-error:/m);
    // Only a branch started by hand goes without it
    expect(second.step).toMatch(/^ {8}if: github\.ref == 'refs\/heads\/staging'$/m);
    // The code isn't there yet, so neither is the job's usual folder
    expect(second.step).toMatch(/^ {8}working-directory: \.$/m);
  });

  it("second: stops when a newer merge is on staging", () => {
    const done = run(second.script, OTHER);
    expect(done.status).toBe(1);
    expect(done.log).toContain("::error::Not deployed: this commit is no longer the tip of staging");
  });
});
