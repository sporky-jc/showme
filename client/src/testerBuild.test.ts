import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// The tester sign-in (tasks/tester-login-plan.md) must never reach
// production. Production's build is made without VITE_TESTER_LOGIN, so the
// page, its words and its call to the test login must all be left out. The
// same search on a build with it "on" must find them, which proves the
// search itself works.

const client = join(import.meta.dirname, "..");
const vite = join(client, "node_modules", ".bin", "vite");
const scratch = mkdtempSync(join(tmpdir(), "tester-build-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const build = (testerLogin: "on" | undefined) => {
  const outDir = join(scratch, testerLogin ?? "off");
  // This test sets the variable itself, whatever the shell or CI has set
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.VITE_TESTER_LOGIN;
  if (testerLogin) env.VITE_TESTER_LOGIN = testerLogin;
  execFileSync(vite, ["build", "--outDir", outDir, "--emptyOutDir", "--logLevel", "silent"], { cwd: client, env });
  return outDir;
};

// Every built file's text, with the names of the files
const everything = (dir: string): string =>
  readdirSync(dir)
    .map((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return everything(path);
      return /\.(js|html|css|txt)$/.test(name) || name === "_redirects" ? `${name}\n${readFileSync(path, "utf8")}` : name;
    })
    .join("\n");

const signs = ["Tester pass", "tester-parent", "tester-student", "/auth/test", "TesterLogin"];

describe("the tester sign-in in the built site", () => {
  it("is in a build for previews and the staging site", () => {
    const built = everything(build("on"));
    for (const sign of signs) expect(built, sign).toContain(sign);
  }, 120_000);

  it("is left out of production's build entirely", () => {
    const built = everything(build(undefined));
    for (const sign of signs) expect(built, sign).not.toContain(sign);
  }, 120_000);
});

describe("netlify.toml", () => {
  const toml = readFileSync(join(client, "netlify.toml"), "utf8");
  // Each [section] and the lines under it (comments dropped)
  const sections = toml
    .split(/^(?=\[)/m)
    .map((part) => part.replace(/#.*$/gm, ""))
    .map((part) => ({ name: part.match(/^\[+([^\]]+)\]+/)?.[1] ?? "", body: part }));

  it("turns the tester sign-in on only for previews and branch deploys", () => {
    const withIt = sections.filter((section) => section.body.includes("VITE_TESTER_LOGIN")).map((section) => section.name);
    expect(withIt.sort()).toEqual(["context.branch-deploy.environment", "context.deploy-preview.environment"]);
    for (const name of withIt) {
      expect(sections.find((section) => section.name === name)?.body).toMatch(/VITE_TESTER_LOGIN = "on"/);
    }
  });
});
