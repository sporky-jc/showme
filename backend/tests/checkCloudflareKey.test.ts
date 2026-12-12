import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// .github/scripts/check-cloudflare-key.sh: what check-cloudflare-keys.yml asks
// of each Cloudflare key pair (one tiny Workers AI call). A fake curl stands in
// for Cloudflare: it saves what it was given and answers as told.
const script = fileURLToPath(new URL("../../.github/scripts/check-cloudflare-key.sh", import.meta.url));

const ID = "0123456789abcdef0123456789abcdef";
const TOKEN = "fake_Token-abcdefghijklmnopqrstuvwxyz";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cf-key-"));
  // Saves its arguments and stdin (the config), then writes the told body to
  // the --output file and prints the told HTTP code, as `-w '%{http_code}'`.
  writeFileSync(
    join(dir, "curl"),
    `#!/usr/bin/env bash
printf '%s\\n' "$@" > "$FAKE_DIR/args"
cat > "$FAKE_DIR/config"
echo called >> "$FAKE_DIR/calls"
out=""
while [ $# -gt 0 ]; do
  case "$1" in -o|--output) out="$2"; shift ;; esac
  shift
done
if [ -n "$out" ]; then printf '%s' "$FAKE_BODY" > "$out"; fi
printf '%s' "$FAKE_STATUS"
`
  );
  chmodSync(join(dir, "curl"), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (env: Record<string, string>, status = "200", body = '{"success":true,"result":{"response":"OK"}}') => {
  try {
    const out = execFileSync("bash", [script, "Test pair"], {
      env: { PATH: `${dir}:${process.env.PATH}`, FAKE_DIR: dir, FAKE_STATUS: status, FAKE_BODY: body, ...env },
      encoding: "utf8",
    });
    return { code: 0, out: out.trim() };
  } catch (error) {
    const e = error as { status: number; stdout: string };
    return { code: e.status, out: e.stdout.trim() };
  }
};
const read = (name: string) => {
  try {
    return readFileSync(join(dir, name), "utf8");
  } catch {
    return "";
  }
};
const both = { CF_ACCOUNT_ID: ID, CF_AI_TOKEN: TOKEN };

// Neither secret is ever printed or put on curl's command line
const keptSecret = (out: string) => {
  for (const secret of [ID, TOKEN]) {
    expect(out).not.toContain(secret);
    expect(read("args")).not.toContain(secret);
  }
};

describe("check one Cloudflare key pair", () => {
  it("works: one call, the URL and token only in curl's config", () => {
    const { code, out } = run(both);
    expect(out).toBe("Test pair: works");
    expect(code).toBe(0);
    expect(read("calls").trim().split("\n")).toHaveLength(1);
    const config = read("config");
    expect(config).toContain(`/accounts/${ID}/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast`);
    expect(config).toContain(`Authorization: Bearer ${TOKEN}`);
    expect(config).toContain('\\"max_tokens\\":1');
    expect(read("args")).not.toMatch(/retry/);
    expect(read("args")).toContain("%{http_code}");
    keptSecret(out);
  });

  it.each([
    [{}, "not set"],
    [{ CF_ACCOUNT_ID: ID }, "not set"],
    [{ CF_AI_TOKEN: TOKEN }, "not set"],
    [{ CF_ACCOUNT_ID: "abc", CF_AI_TOKEN: TOKEN }, "not in the right shape"],
    [{ CF_ACCOUNT_ID: ID.toUpperCase(), CF_AI_TOKEN: TOKEN }, "not in the right shape"],
    [{ CF_ACCOUNT_ID: ID, CF_AI_TOKEN: 'short"' }, "not in the right shape"],
    [{ CF_ACCOUNT_ID: ID, CF_AI_TOKEN: `${TOKEN}"\nurl = "x` }, "not in the right shape"],
  ])("%o: %s, and no call", (env, said) => {
    const { code, out } = run(env as Record<string, string>);
    expect(out).toBe(`Test pair: ${said}`);
    expect(code).toBe(1);
    expect(read("calls")).toBe("");
    keptSecret(out);
  });

  it("a refused token fails with Cloudflare's code, not its words", () => {
    const { code, out } = run(both, "401", `{"success":false,"errors":[{"code":10000,"message":"Authentication error for ${ID}"}]}`);
    expect(out).toBe("Test pair: fails (HTTP 401, error 10000)");
    expect(code).toBe(1);
    keptSecret(out);
  });

  it("a 200 with success false fails", () => {
    const { code, out } = run(both, "200", '{"success":false,"errors":[{"code":5007,"message":"No such model"}]}');
    expect(out).toBe("Test pair: fails (HTTP 200, error 5007)");
    expect(code).toBe(1);
  });

  it("an answer that isn't JSON fails with no codes", () => {
    const { code, out } = run(both, "502", "<html>Bad gateway</html>");
    expect(out).toBe("Test pair: fails (HTTP 502, error none)");
    expect(code).toBe(1);
  });

  it.each(["[1,2]", '{"success":false,"errors":7}', "null"])("JSON that isn't the usual shape (%s) fails with no codes", (body) => {
    const { code, out } = run(both, "200", body);
    expect(out).toBe("Test pair: fails (HTTP 200, error none)");
    expect(code).toBe(1);
  });

  it("no answer at all fails", () => {
    const { code, out } = run(both, "000", "");
    expect(out).toBe("Test pair: fails (HTTP 000, error none)");
    expect(code).toBe(1);
  });

  it.each([
    ["429", '{"success":false,"errors":[{"code":3036,"message":"daily free allocation"}]}'],
    ["200", '{"success":false,"errors":[{"code":3036}]}'],
  ])("out of Neurons (HTTP %s) still works", (status, body) => {
    const { code, out } = run(both, status, body);
    expect(out).toBe("Test pair: works (out of Neurons today)");
    expect(code).toBe(0);
  });

  it("the answer's body is never printed", () => {
    const { out } = run(both, "200", '{"success":true,"result":{"response":"SECRET-ANSWER"}}');
    expect(out).not.toContain("SECRET-ANSWER");
  });
});
