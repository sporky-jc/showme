// Starts Scribbles' worker. Settings come from the environment (see
// README.md): the key from a file only its own user can read.
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { works } from "./sign.mjs";
import { createWorker, readStartCommit, runForever } from "./worker.mjs";

const env = process.env;
const need = (name) => {
  if (!env[name]) {
    console.error(`Set ${name} (see README.md).`);
    process.exit(1);
  }
  return env[name];
};

const key = readFileSync(need("WORKER_KEY_FILE"), "utf8").trim();
if (!/^[A-Za-z0-9_-]{32,200}$/.test(key)) {
  console.error("The key file must hold one key of 32 to 200 letters, digits, _ or -.");
  process.exit(1);
}
const backend = need("BACKEND_URL");
// https, or plain http only to this machine itself (for trying it out)
const backendUrl = URL.canParse(backend) ? new URL(backend) : null;
const local = backendUrl?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(backendUrl.hostname);
if (!backendUrl || (backendUrl.protocol !== "https:" && !local)) {
  console.error("BACKEND_URL must start with https:// (plain http only to localhost): the key must never travel unencrypted.");
  process.exit(1);
}

// A wait in minutes from the environment, or the default (1 to 60)
const minutes = (name) => {
  if (!env[name]) return undefined;
  const n = Number(env[name]);
  if (!Number.isInteger(n) || n < 1 || n > 60) {
    console.error(`${name} must be a whole number of minutes, 1 to 60.`);
    process.exit(1);
  }
  return n * 60_000;
};
const timeouts = { question: minutes("QUESTION_TIMEOUT_MINUTES"), load: minutes("LOAD_TIMEOUT_MINUTES") };

// Production's worker reads only with the same version as production's
// backend: the commit this checkout was on when it started (README.md,
// "Production's worker")
const match = env.MATCH_BACKEND_VERSION || "no";
if (match !== "yes" && match !== "no") {
  console.error("MATCH_BACKEND_VERSION must be yes or no.");
  process.exit(1);
}
// Production's key goes only to production's backend: staging runs the
// same commit right after a promote, so the version check can't tell them
// apart
const PRODUCTION_HOST = "us-central1-showme-backend-789.cloudfunctions.net";
if (match === "yes" && backendUrl.hostname !== PRODUCTION_HOST) {
  console.error(`With MATCH_BACKEND_VERSION=yes, BACKEND_URL must be production's (${PRODUCTION_HOST}).`);
  process.exit(1);
}
// Taking turns with the models (README.md, "Production's worker"):
// production's worker goes first, staging's steps aside
const turn = env.MODEL_TURN || "second";
if (turn !== "first" && turn !== "second") {
  console.error("MODEL_TURN must be first or second.");
  process.exit(1);
}
// Production's worker reads only models with these pinned fingerprints
const pinNames = { safety: "SAFETY_MODEL_DIGEST", first: "FIRST_MODEL_DIGEST", second: "SECOND_MODEL_DIGEST" };
const pins = Object.fromEntries(Object.entries(pinNames).map(([reader, setting]) => [reader, (env[setting] || "").replace(/^sha256:/, "")]));
if (match === "yes") {
  if (turn !== "first") {
    console.error("With MATCH_BACKEND_VERSION=yes, set MODEL_TURN=first.");
    process.exit(1);
  }
  for (const [reader, setting] of Object.entries(pinNames)) {
    if (!/^[0-9a-f]{64}$/.test(pins[reader])) {
      console.error(`With MATCH_BACKEND_VERSION=yes, set ${setting} to the model's full fingerprint (64 letters and digits, from Ollama's /api/tags).`);
      process.exit(1);
    }
  }
}
// Production talks to Ollama on the port only root can open (README.md,
// "The gate"), never the old default that anyone could open
if (match === "yes") {
  let ollamaUrl = null;
  try {
    ollamaUrl = new URL(env.OLLAMA_URL || "");
  } catch {}
  const port = Number(ollamaUrl?.port || 80);
  if (!ollamaUrl || ollamaUrl.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(ollamaUrl.hostname) || port >= 1024) {
    console.error("With MATCH_BACKEND_VERSION=yes, set OLLAMA_URL to Ollama's own address on this machine, on a port under 1024 (http://127.0.0.1:434).");
    process.exit(1);
  }
}
// Both workers need the sign: better to stop here, loudly, than have
// staging never read, or production read with no sign up (README.md, "Update
// Node")
if (!(await works())) {
  console.error(`This Node (${process.version}) can't use the "production is reading" sign. Install Node 24 (see README.md, "Update Node").`);
  process.exit(1);
}
const expectVersion = match === "yes" ? readStartCommit(fileURLToPath(new URL("../.git", import.meta.url))) : undefined;

// Ids and outcomes only, never a child's words
const log = (entry) => console.log(JSON.stringify({ at: new Date().toISOString(), ...entry }));

let stopping = false;
const controller = new AbortController();
const worker = createWorker({
  backend,
  key,
  name: env.WORKER_NAME || "vm",
  ollama: env.OLLAMA_URL || "http://127.0.0.1:11434",
  timeouts,
  expectVersion,
  turn,
  pins: match === "yes" ? pins : undefined,
  models: {
    safety: env.SAFETY_MODEL || "llama-guard3:8b",
    first: env.FIRST_MODEL || "gemma4:e4b",
    second: env.SECOND_MODEL || "qwen3.5:9b",
  },
  log,
});

// On stop, free the claims first (a model may be mid-answer for minutes,
// longer than the system waits before it kills the worker), then leave.
// The answer being worked on is dropped; its sentence is read again.
// A second signal leaves at once.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, async () => {
    if (stopping) process.exit(1);
    stopping = true;
    controller.abort();
    log({ event: "stopping" });
    try {
      log({ event: "released", claims: await worker.release() });
    } catch (error) {
      log({ event: "release-failed", message: error?.message ?? "error" });
    }
    log({ event: "stopped" });
    process.exit(0);
  });
}

log({ event: "started" });
await runForever(worker, {
  shouldStop: () => stopping,
  sleep: (ms) => wait(ms, undefined, { signal: controller.signal }).catch(() => {}),
  log,
});
// It only ends when stopping: the handler above frees the claims and leaves
