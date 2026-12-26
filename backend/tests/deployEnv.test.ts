import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// .github/scripts/reviewer-env.sh writes the server's settings on a deploy.
// Here: the two keys of the sign-up step's bot check (task 10b).

const SCRIPT = fileURLToPath(new URL("../../.github/scripts/reviewer-env.sh", import.meta.url));
const SITE = "0x4AAAAAAAsiteKeyForTests_-";
const SECRET = "0x4AAAAAAAsecretKeyForTests_-0123456789";
const run = (env: Record<string, string>) => {
  const { status, stdout, stderr } = spawnSync("bash", [SCRIPT], { env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf8" });
  return { status, stdout, stderr };
};

describe("the deploy script and the bot check's keys", () => {
  it("writes both keys, and never prints them to the log", () => {
    const { status, stdout, stderr } = run({ FEATURES: "classCodes", TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: SECRET });
    expect(status).toBe(0);
    expect(stdout).toContain(`TURNSTILE_SITE_KEY="${SITE}"`);
    expect(stdout).toContain(`TURNSTILE_SECRET_KEY="${SECRET}"`);
    expect(stderr).not.toContain(SECRET);
  });

  it.each([
    ["both missing", {}],
    ["the secret key missing", { TURNSTILE_SITE_KEY: SITE }],
    ["the site key missing", { TURNSTILE_SECRET_KEY: SECRET }],
    ["a key with a quote in it", { TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: '0x4AAAAAAA"; rm -rf' }],
    ["the two keys swapped", { TURNSTILE_SITE_KEY: SECRET, TURNSTILE_SECRET_KEY: SITE }],
    ["the same key twice", { TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: SITE }],
    ["Cloudflare's always-pass test keys", { TURNSTILE_SITE_KEY: "1x00000000000000000000AA", TURNSTILE_SECRET_KEY: "1x0000000000000000000000000000000AA" }],
    ["Cloudflare's always-fail test secret", { TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: "2x0000000000000000000000000000000AA" }],
  ])("fails the deploy with family sign-up on and %s", (_name, keys) => {
    const { status, stdout, stderr } = run({ FEATURES: "senseCoach,classCodes", ...keys });
    expect(status).toBe(1);
    expect(stderr).toContain("::error::");
    expect(stdout).not.toContain("TURNSTILE");
    for (const value of Object.values(keys)) expect(stderr).not.toContain(value);
  });

  it("says which key is wrong", () => {
    expect(run({ FEATURES: "classCodes", TURNSTILE_SITE_KEY: SITE }).stderr).toMatch(/the secret key is missing/);
    expect(run({ FEATURES: "classCodes", TURNSTILE_SECRET_KEY: SECRET }).stderr).toMatch(/the site key is missing/);
    expect(run({ FEATURES: "classCodes", TURNSTILE_SITE_KEY: SECRET, TURNSTILE_SECRET_KEY: SITE }).stderr).toMatch(/swapped/);
  });

  it("only takes classCodes as a whole name", () => {
    expect(run({ FEATURES: "notclassCodesAtAll" }).status).toBe(0);
  });

  it("doesn't need the keys while family sign-up is off", () => {
    const { status, stdout } = run({ FEATURES: "" });
    expect(status).toBe(0);
    expect(stdout).not.toContain("TURNSTILE");
  });

  it("leaves a bad pair out with a warning while family sign-up is off", () => {
    const { status, stdout, stderr } = run({ FEATURES: "senseCoach", TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: "oops" });
    expect(status).toBe(0);
    expect(stdout).not.toContain("TURNSTILE");
    expect(stderr).toContain("::warning::");
  });

  it("writes a good pair while family sign-up is off, ready for the day it goes on", () => {
    const { stdout } = run({ FEATURES: "", TURNSTILE_SITE_KEY: SITE, TURNSTILE_SECRET_KEY: SECRET });
    expect(stdout).toContain(`TURNSTILE_SITE_KEY="${SITE}"`);
  });
});

// The line test's big-helper account on staging (tasks/line-test-account-plan.md):
// both test values in shape, or neither is written; never a value in the log
describe("the deploy script and the line test's account", () => {
  const ID = "0123456789abcdef0123456789abcdef";
  const TOKEN = "testToken_abcdefghijklmnop-123";
  it("writes both test values, and never prints them to the log", () => {
    const { status, stdout, stderr } = run({ CLOUDFLARE_TEST_ACCOUNT_ID: ID, CLOUDFLARE_TEST_AI_TOKEN: TOKEN });
    expect(status).toBe(0);
    expect(stdout).toContain(`CLOUDFLARE_TEST_ACCOUNT_ID="${ID}"`);
    expect(stdout).toContain(`CLOUDFLARE_TEST_AI_TOKEN="${TOKEN}"`);
    expect(stderr).not.toContain(ID);
    expect(stderr).not.toContain(TOKEN);
  });

  it.each([
    ["neither given (production)", {}, false],
    ["the token missing", { CLOUDFLARE_TEST_ACCOUNT_ID: ID }, true],
    ["the id missing", { CLOUDFLARE_TEST_AI_TOKEN: TOKEN }, true],
    ["an id not in shape", { CLOUDFLARE_TEST_ACCOUNT_ID: "xyz", CLOUDFLARE_TEST_AI_TOKEN: TOKEN }, true],
    ["a token with a quote in it", { CLOUDFLARE_TEST_ACCOUNT_ID: ID, CLOUDFLARE_TEST_AI_TOKEN: 'abc"; rm -rf /tmp/x' }, true],
  ])("writes neither when %s, and warns only when one was given", (_name, env, warns) => {
    const { status, stdout, stderr } = run({ ...(env as Record<string, string>) });
    expect(status).toBe(0);
    expect(stdout).not.toContain("CLOUDFLARE_TEST_");
    expect(stderr.includes("CLOUDFLARE_TEST_")).toBe(warns);
    for (const value of Object.values(env as Record<string, string>)) expect(stderr).not.toContain(value);
  });
});

// Where the nightly copies of the database go (docs/backups.md)
describe("the deploy script and the backup bucket", () => {
  it("writes a plain bucket name, and nothing when there is none", () => {
    expect(run({ BACKUP_BUCKET: "showme-staging-backups-7" }).stdout).toContain('BACKUP_BUCKET="showme-staging-backups-7"\n');
    const { stdout, stderr } = run({ BACKUP_BUCKET: "" });
    expect(stdout + stderr).not.toContain("BACKUP_BUCKET");
  });

  it.each(["gs://showme-backups", 'showme"; rm -rf /tmp/x', "showme\nFEATURES=x", "Showme-Backups", "$(id)"])("leaves out %j with a warning", (name) => {
    const { status, stdout, stderr } = run({ BACKUP_BUCKET: name });
    expect(status).toBe(0);
    expect(stdout).not.toContain("BACKUP_BUCKET");
    expect(stderr).toContain("::warning::BACKUP_BUCKET");
  });
});
