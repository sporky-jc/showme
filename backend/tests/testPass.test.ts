import { afterEach, describe, expect, it, vi } from "vitest";
import { execFile, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import app from "../app.js";
import {
  isValidTestPass,
  MAX_PASS_SECONDS,
  mintTestPass,
  testPassSet,
} from "../utils/testPass.js";

// Short-lived passes for the staging test login (utils/testPass.ts)

const KEY = "k".repeat(64);
const OTHER_KEY = "o".repeat(64);
const SECRET = "a-long-random-test-login-secret-0123456789";
const now = () => Math.floor(Date.now() / 1000);
const inAnHour = () => now() + 60 * 60;

describe("isValidTestPass", () => {
  it("accepts a pass signed with the key that hasn't expired", () => {
    expect(isValidTestPass(mintTestPass(KEY, inAnHour()), KEY)).toBe(true);
  });

  it("refuses an expired pass", () => {
    expect(isValidTestPass(mintTestPass(KEY, now() - 1), KEY)).toBe(false);
  });

  it("refuses a pass signed with another key", () => {
    expect(isValidTestPass(mintTestPass(OTHER_KEY, inAnHour()), KEY)).toBe(false);
  });

  it("refuses a pass whose expiry was pushed back after signing", () => {
    const pass = mintTestPass(KEY, inAnHour());
    const [, , signature] = pass.split(".");
    expect(isValidTestPass(`v1.${inAnHour() + 60}.${signature}`, KEY)).toBe(false);
  });

  // The pass saved in QA Wolf lasts a day, because GitHub runs the hourly
  // refresh only every few hours
  it("accepts a pass that lasts 24 hours", () => {
    expect(isValidTestPass(mintTestPass(KEY, now() + 24 * 60 * 60), KEY)).toBe(true);
  });

  it(`refuses a pass that claims to last more than ${MAX_PASS_SECONDS / 3600} hours`, () => {
    const tooLong = now() + MAX_PASS_SECONDS + 60;
    expect(isValidTestPass(mintTestPass(KEY, tooLong), KEY)).toBe(false);
  });

  it.each(["", "v1", "v1.123", "v2.9999999999.ab", `v1.abc.${"0".repeat(64)}`])(
    "refuses a malformed pass %j",
    (pass) => {
      expect(isValidTestPass(pass, KEY)).toBe(false);
    }
  );

  it("refuses a second spelling of a pass (a leading zero in the expiry)", () => {
    const pass = mintTestPass(KEY, inAnHour());
    expect(isValidTestPass(pass.replace("v1.", "v1.0"), KEY)).toBe(false);
  });

  // A preview's pass (v2) opens the preview set of test accounts, never the
  // main one, so nobody holding one kind may turn it into the other
  describe("a preview's pass", () => {
    it("is accepted, and says which set it is for", () => {
      const preview = mintTestPass(KEY, inAnHour(), "preview");
      expect(isValidTestPass(preview, KEY)).toBe(true);
      expect(testPassSet(preview)).toBe("preview");
      expect(testPassSet(mintTestPass(KEY, inAnHour()))).toBe("main");
    });

    it("is refused when expired, too long, altered, or signed with another key", () => {
      const pass = mintTestPass(KEY, inAnHour(), "preview");
      const signature = pass.split(".")[2];
      expect(isValidTestPass(mintTestPass(KEY, now() - 1, "preview"), KEY)).toBe(false);
      expect(isValidTestPass(mintTestPass(KEY, now() + MAX_PASS_SECONDS + 60, "preview"), KEY)).toBe(false);
      expect(isValidTestPass(`v2.${inAnHour() + 60}.${signature}`, KEY)).toBe(false);
      expect(isValidTestPass(mintTestPass(OTHER_KEY, inAnHour(), "preview"), KEY)).toBe(false);
    });

    it("can't be turned into a main pass, or the other way round", () => {
      const main = mintTestPass(KEY, inAnHour());
      const preview = mintTestPass(KEY, inAnHour(), "preview");
      expect(isValidTestPass(main.replace("v1.", "v2."), KEY)).toBe(false);
      expect(isValidTestPass(preview.replace("v2.", "v1."), KEY)).toBe(false);
      expect(isValidTestPass(preview.replace("v2.", "v3."), KEY)).toBe(false);
    });
  });

  // The passes QA Wolf gets are made by .github/scripts/test-login-pass.mjs,
  // not by this code: run it, and check its pass is one the backend takes
  it("accepts the passes the workflows' script makes", () => {
    const dir = mkdtempSync(join(tmpdir(), "test-pass-"));
    const output = join(dir, "github_output");
    writeFileSync(output, "");
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("../../.github/scripts/test-login-pass.mjs", import.meta.url)), "output"],
      { env: { PATH: process.env.PATH, TEST_LOGIN_KEY: KEY, GITHUB_OUTPUT: output } }
    );
    const line = readFileSync(output, "utf8").trim();
    const pass = JSON.parse(line.slice("variables=".length)).TEST_LOGIN_SECRET;

    expect(isValidTestPass(pass, KEY)).toBe(true);
    expect(isValidTestPass(pass, OTHER_KEY)).toBe(false);
  });

  // Runs the script's output mode and returns the variables it hands QA Wolf
  const outputVariables = (env: Record<string, string>) => runOutput(env).variables;
  const runOutput = (env: Record<string, string>) => {
    const dir = mkdtempSync(join(tmpdir(), "test-pass-"));
    const output = join(dir, "github_output");
    writeFileSync(output, "");
    const printed = execFileSync(
      process.execPath,
      [fileURLToPath(new URL("../../.github/scripts/test-login-pass.mjs", import.meta.url)), "output"],
      { env: { PATH: process.env.PATH, GITHUB_OUTPUT: output, ...env }, encoding: "utf8" }
    );
    const line = readFileSync(output, "utf8").trim();
    const variables = JSON.parse(line.slice("variables=".length));
    return { variables, printed };
  };

  // QA Wolf shows a deployment's pass in its public pull request comment
  it("makes the deployment's pass last only an hour", () => {
    const pass = outputVariables({ TEST_LOGIN_KEY: KEY }).TEST_LOGIN_SECRET;
    const hours = (Number(pass.split(".")[1]) - now()) / 3600;
    expect(hours).toBeGreaterThan(0.99);
    expect(hours).toBeLessThanOrEqual(1);
  });

  it("makes a preview's pass for the preview set, and it too lasts only an hour", () => {
    const pass = outputVariables({
      TEST_LOGIN_KEY: KEY,
      APPROVED_PREVIEW_URL: "https://deploy-preview-7--show-me-not-tell.netlify.app",
    }).TEST_LOGIN_SECRET;
    expect(isValidTestPass(pass, KEY)).toBe(true);
    expect(testPassSet(pass)).toBe("preview");
    const hours = (Number(pass.split(".")[1]) - now()) / 3600;
    expect(hours).toBeGreaterThan(0.99);
    expect(hours).toBeLessThanOrEqual(1);
  });

  // Staging's own runs stay on the main set, or they'd meet the previews'
  it.each<Record<string, string>>([{}, { APPROVED_PREVIEW_URL: "" }])("makes a main-set pass when no preview is named (%o)", (env) => {
    const pass = outputVariables({ TEST_LOGIN_KEY: KEY, ...env }).TEST_LOGIN_SECRET;
    expect(testPassSet(pass)).toBe("main");
  });

  // This repository's logs are public
  it.each<Record<string, string>>([{}, { APPROVED_PREVIEW_URL: "https://deploy-preview-7--show-me-not-tell.netlify.app" }])(
    "hides the pass in GitHub's logs, and prints it nowhere else (%o)",
    (env) => {
      const { variables, printed } = runOutput({ TEST_LOGIN_KEY: KEY, GITHUB_ACTIONS: "true", ...env });
      const pass: string = variables.TEST_LOGIN_SECRET;
      expect(printed.split("\n")[0]).toBe(`::add-mask::${pass}`);
      expect(printed.split(pass)).toHaveLength(2);
    }
  );

  it("sends the preview's address with the pass, for flows that check it", () => {
    const url = "https://deploy-preview-7--show-me-not-tell.netlify.app";
    const variables = outputVariables({ TEST_LOGIN_KEY: KEY, APPROVED_PREVIEW_URL: url });
    expect(variables.TEST_LOGIN_APPROVED_PREVIEW_URL).toBe(url);
    expect(isValidTestPass(variables.TEST_LOGIN_SECRET, KEY)).toBe(true);
  });

  it("still sends the preview's address when there is no key", () => {
    const url = "https://deploy-preview-7--show-me-not-tell.netlify.app";
    expect(outputVariables({ APPROVED_PREVIEW_URL: url })).toEqual({
      TEST_LOGIN_APPROVED_PREVIEW_URL: url,
    });
  });

  it("sends no address when none is given", () => {
    expect(outputVariables({})).toEqual({});
  });
});

describe("the workflows' script, saving a pass in QA Wolf", () => {
  // Runs the script's save mode against a stand-in for QA Wolf's API and
  // returns the request it sent
  it("saves a 24-hour main-set pass the backend accepts, hidden in GitHub's logs", async () => {
    const received: { url?: string; auth?: string; body?: string }[] = [];
    const server = createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        received.push({ url: req.url, auth: req.headers.authorization, body });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"result":{"data":{"json":{}}}}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    let printed = "";
    try {
      ({ stdout: printed } = await promisify(execFile)(
        process.execPath,
        [fileURLToPath(new URL("../../.github/scripts/test-login-pass.mjs", import.meta.url)), "save"],
        {
          env: {
            PATH: process.env.PATH,
            TEST_LOGIN_KEY: KEY,
            QAWOLF_API_KEY: "qawolf-api-key",
            QAWOLF_HOST_URL: `http://127.0.0.1:${port}`,
            GITHUB_ACTIONS: "true",
          },
        }
      ));
    } finally {
      server.close();
    }

    expect(received).toHaveLength(1);
    expect(received[0].url).toBe("/api/trpc/public.environment.setVariable");
    expect(received[0].auth).toBe("Bearer qawolf-api-key");
    const { json } = JSON.parse(received[0].body ?? "{}");
    expect(json).toMatchObject({ environmentId: "staging", name: "TEST_LOGIN_SECRET" });
    expect(isValidTestPass(json.value, KEY)).toBe(true);
    expect(testPassSet(json.value)).toBe("main");
    expect(printed.split("\n")[0]).toBe(`::add-mask::${json.value}`);
    expect(printed.split(json.value)).toHaveLength(2);
    const hours = (Number(json.value.split(".")[1]) - now()) / 3600;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
  });
});

describe("the test login with passes", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const login = (secret: string) =>
    request(app).post("/auth/test").send({ secret, role: "student" });

  it("lets a valid pass in when TEST_LOGIN_KEY is set", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", KEY);
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

    const res = await login(mintTestPass(KEY, inAnHour()));

    expect(res.status).toBe(200);
  });

  it("refuses an expired pass (401)", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", KEY);
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

    const res = await login(mintTestPass(KEY, now() - 1));

    expect(res.status).toBe(401);
  });

  it("refuses the key itself: only signed passes open the door", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", KEY);
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

    expect((await login(KEY)).status).toBe(401);
  });

  it("refuses the old fixed secret, even if TEST_LOGIN_SECRET is still set", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", KEY);
    vi.stubEnv("TEST_LOGIN_SECRET", SECRET);
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

    expect((await login(SECRET)).status).toBe(401);
    expect((await login(mintTestPass(KEY, inAnHour()))).status).toBe(200);
  });

  it("doesn't exist with only the old fixed secret set and no key", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", "");
    vi.stubEnv("TEST_LOGIN_SECRET", SECRET);
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

    expect((await login(SECRET)).status).toBe(404);
  });

  it("stays shut on production, even with a key and a valid pass", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", KEY);
    vi.stubEnv("GCLOUD_PROJECT", "showme-backend-789");

    expect((await login(mintTestPass(KEY, inAnHour()))).status).toBe(404);
    expect((await login(mintTestPass(KEY, inAnHour(), "preview"))).status).toBe(404);
  });

  it("stays shut when the key is too short to be safe", async () => {
    vi.stubEnv("TEST_LOGIN_KEY", "short");
    vi.stubEnv("GCLOUD_PROJECT", "showme-staging");

    expect((await login(mintTestPass("short", inAnHour()))).status).toBe(404);
  });
});
