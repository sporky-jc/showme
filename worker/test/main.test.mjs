// main.mjs's start-up checks: it refuses to start with settings that
// could send the key elsewhere or read with the wrong models. Nothing here
// reaches a network: each case stops before the first call.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const main = fileURLToPath(new URL("../main.mjs", import.meta.url));
const keyFile = join(mkdtempSync(join(tmpdir(), "worker-key-")), "key");
writeFileSync(keyFile, "k".repeat(40));
const PROD = "https://us-central1-showme-backend-789.cloudfunctions.net/apiv2";
const PIN = "c".repeat(64);
const start = (env, args = []) => spawnSync(process.execPath, [...args, main], { env: { PATH: process.env.PATH, WORKER_KEY_FILE: keyFile, ...env }, encoding: "utf8", timeout: 5000 });

describe("main.mjs refuses unsafe settings", () => {
  for (const [what, env, says] of [
    ["plain http to another machine", { BACKEND_URL: "http://localhost.example.test" }, /https/],
    ["an unknown MATCH_BACKEND_VERSION", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "maybe" }, /yes or no/],
    ["staging's address for production", { BACKEND_URL: "https://us-central1-showme-staging.cloudfunctions.net/apiv2", MATCH_BACKEND_VERSION: "yes" }, /production's/],
    ["an unknown MODEL_TURN", { BACKEND_URL: PROD, MODEL_TURN: "now" }, /first or second/],
    ["production without MODEL_TURN=first", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes" }, /MODEL_TURN=first/],
    ["production without the fingerprints", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes", MODEL_TURN: "first", SAFETY_MODEL_DIGEST: PIN, FIRST_MODEL_DIGEST: PIN }, /SECOND_MODEL_DIGEST/],
    ["production without OLLAMA_URL", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes", MODEL_TURN: "first", SAFETY_MODEL_DIGEST: PIN, FIRST_MODEL_DIGEST: PIN, SECOND_MODEL_DIGEST: PIN }, /OLLAMA_URL/],
    ["production on a port anyone can open", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes", MODEL_TURN: "first", SAFETY_MODEL_DIGEST: PIN, FIRST_MODEL_DIGEST: PIN, SECOND_MODEL_DIGEST: PIN, OLLAMA_URL: "http://127.0.0.1:11434" }, /OLLAMA_URL/],
    ["production's Ollama on another machine", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes", MODEL_TURN: "first", SAFETY_MODEL_DIGEST: PIN, FIRST_MODEL_DIGEST: PIN, SECOND_MODEL_DIGEST: PIN, OLLAMA_URL: "http://10.0.0.5:434" }, /OLLAMA_URL/],
    ["a short fingerprint", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes", MODEL_TURN: "first", SAFETY_MODEL_DIGEST: PIN.slice(0, 12), FIRST_MODEL_DIGEST: PIN, SECOND_MODEL_DIGEST: PIN }, /SAFETY_MODEL_DIGEST/],
  ]) {
    it(`refuses ${what}`, () => {
      const run = start(env);
      assert.equal(run.status, 1);
      assert.match(run.stderr, says);
      assert.equal(run.stdout, "");
    });
  }
});

// Ubuntu 24.04's own Node 18 can't use the sign (sign.mjs): listening on
// an abstract socket fails with EINVAL. This makes it fail the same way here.
// No fetch either: if the check ever broke, the worker would start, and a
// test must never call a real backend.
const badNode = `data:text/javascript,${encodeURIComponent(`
  import net from "node:net";
  net.Server.prototype.listen = function () {
    process.nextTick(() => this.emit("error", Object.assign(new Error("listen EINVAL"), { code: "EINVAL" })));
    return this;
  };
  globalThis.fetch = async () => { throw new Error("no network in this test"); };
`)}`;

describe("main.mjs needs a Node that can use the sign", { skip: process.platform !== "linux" && "the sign is Linux only" }, () => {
  for (const [what, env] of [
    ["staging's worker", { BACKEND_URL: "http://127.0.0.1:9" }],
    ["production's worker", { BACKEND_URL: PROD, MATCH_BACKEND_VERSION: "yes", MODEL_TURN: "first", SAFETY_MODEL_DIGEST: PIN, FIRST_MODEL_DIGEST: PIN, SECOND_MODEL_DIGEST: PIN, OLLAMA_URL: "http://127.0.0.1:434" }],
  ]) {
    it(`refuses to start ${what} on one that can't`, () => {
      const { status, stdout, stderr } = start(env, ["--import", badNode]);
      assert.equal(status, 1);
      assert.match(stderr, /can't use the "production is reading" sign.*Node 24/);
      assert.doesNotMatch(stdout, /started/);
    });
  }
});
