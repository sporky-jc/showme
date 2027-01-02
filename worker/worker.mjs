// Scribbles' worker (tasks/scribbles-worker-spec.md, T10). It runs on the
// owner's VM, next to Ollama, and only ever connects out: it asks the
// backend for work, sends each request to the local model as it came, and
// posts the model's raw reply back. Nothing connects in to it.
//
// It writes no prompt and reads no answer: the backend sends the exact
// request for each question and checks every reply strictly
// (backend/reviewer/asks.ts). It never learns who wrote a sentence. Its
// logs hold ids and outcomes only, never a child's words.
//
// One model at a time: it runs one reader over everything waiting, then
// the next, so the VM only ever has one model loaded.
//
// When something fails:
// - the models can't be reached at all (connection refused, as when Ollama
//   is stopped or restarting): an outage. No sentence is blamed; the
//   reader stops for this pass and frees its claims;
// - a model times out, errors or replies with something that isn't text on
//   a sentence: held, not counted yet. It's counted as a failed try for
//   that sentence only once the model answers a different sentence after
//   it, or, at the end of the run, a tiny test question ("canary"; not
//   for a time-out, since a slow model answers a tiny question too). If
//   the model answers neither, it was the model, not the sentence: nothing
//   is counted. (Staging, Dec 1: Ollama stopped just after an answer, and
//   every waiting sentence was blamed again and again within a minute.)
// - two failures in a row stop the reader for this pass, and the claims it
//   didn't get to are freed;
// - busy (503, 429) is treated as an outage;
// - a model that isn't there, won't load, or hasn't answered anything yet:
//   its work is left for its claims to run out (15 minutes), and it's tried
//   again later;
// - the backend away: the worker waits longer after each failure.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as realSign from "./sign.mjs";

export const READERS = ["safety", "first", "second"];
export const BATCH = 10;
// How long one question may take. On the 2-core VM, a model's first
// question after loading reads the whole prompt with no cache, and Qwen's
// writing checklist took over 2 minutes (Stage 1, Nov 28); later questions
// reuse the cached instructions and take about a minute.
export const MODEL_TIMEOUT_MS = 5 * 60_000;
// Loading a model from the VM's disk took 135 s when measured: longer than
// a question may take. So each model is loaded on its own first, with this
// long to do it, and only then asked anything.
export const LOAD_TIMEOUT_MS = 15 * 60_000;
export const BACKEND_TIMEOUT_MS = 30_000;
export const IDLE_MS = 30_000;
export const MAX_BACKOFF_MS = 10 * 60_000;
// How long production's worker keeps its "reading" sign up after a pass, so
// staging's worker doesn't slip in between its batches
export const SIGN_LINGER_MS = 2 * 60_000;
// Failures in a row that stop a reader for this pass
export const FAILS_IN_A_ROW = 2;
// The test question that tells "the model is down" from "this sentence
// trips it up": no child's words in it
export const CANARY = { temperature: 0, max_tokens: 16, messages: [{ role: "user", content: "Reply with the word ok." }] };

export class BackendError extends Error {}

const COMMIT = /^[0-9a-f]{40}$/;

// The commit a checkout is on, read from its .git folder (no git command,
// so no "dubious ownership" for the worker's own user): HEAD holds the id,
// or names a branch whose id is in its own file or in packed-refs. Null
// when it can't tell. Read once at start: that's the code Node loaded.
export const readStartCommit = (gitDir) => {
  try {
    const head = readFileSync(join(gitDir, "HEAD"), "utf8").trim();
    if (COMMIT.test(head)) return head;
    const ref = /^ref: (refs\/heads\/[A-Za-z0-9._\/-]+)$/.exec(head)?.[1];
    if (!ref || ref.includes("..")) return null;
    try {
      const own = readFileSync(join(gitDir, ref), "utf8").trim();
      if (COMMIT.test(own)) return own;
    } catch {
      // Not in its own file: look in packed-refs
    }
    for (const line of readFileSync(join(gitDir, "packed-refs"), "utf8").split("\n")) {
      const [id, name] = line.trim().split(" ");
      if (name === ref && COMMIT.test(id)) return id;
    }
  } catch {
    // No .git, or it can't be read
  }
  return null;
};

// How long to wait after this many failures in a row: 30 s, doubling, at
// most 10 minutes
export const backoff = (failures) => Math.min(MAX_BACKOFF_MS, IDLE_MS * 2 ** Math.max(0, failures - 1));

// A model's fingerprint as Ollama gives it, without any "sha256:" in front
const bare = (digest) => String(digest ?? "").replace(/^sha256:/, "");

// expectVersion: left out, the worker reads whatever the backend runs
// (staging). Set (production), it's the commit the worker started from, or
// null when that's unknown, and the worker reads nothing unless the
// backend runs that same commit.
//
// turn: "first" (production) puts up the "production is reading" sign
// while it reads; "second" (staging, the default) steps aside while that
// sign is up (sign.mjs). pins (production): each reader's model
// fingerprint; a model that doesn't match is never read with.
export const createWorker = ({
  backend,
  key,
  name,
  ollama,
  models,
  timeouts = {},
  expectVersion,
  turn = "second",
  pins,
  sign = realSign,
  signName = realSign.SIGN_NAME,
  lingerMs = SIGN_LINGER_MS,
  fetch = globalThis.fetch,
  log = () => {},
}) => {
  // How long to wait for one answer, and for a model to load (settings, so
  // a test can use a slow fake model and a short wait)
  const questionMs = timeouts.question ?? MODEL_TIMEOUT_MS;
  const loadMs = timeouts.load ?? LOAD_TIMEOUT_MS;
  const backendCall = async (path, body) => {
    let res;
    try {
      res = await fetch(`${backend.replace(/\/+$/, "")}${path}`, {
        method: "POST",
        // (Its name, so the backend knows whose claim an answer is for)
        headers: { "content-type": "application/json", authorization: `Bearer ${key}`, "x-worker": name },
        body: JSON.stringify(body),
        // The key goes only where it was sent, never on to another address
        redirect: "error",
        signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      });
    } catch (error) {
      throw new BackendError(`backend unreachable: ${error?.name ?? "error"}`);
    }
    if (!res.ok) throw new BackendError(`backend answered ${res.status}`);
    return res.json();
  };

  // The model's exact version, from Ollama ("gemma4:e4b@1a2b3c4d5e6f"), or
  // null when it isn't there
  const modelVersion = async (model) => {
    try {
      const res = await fetch(`${ollama.replace(/\/+$/, "")}/api/tags`, { signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) });
      if (!res.ok) return null;
      const { models: found = [] } = await res.json();
      const entry = found.find((m) => m.name === model || m.model === model);
      return entry ? `${model}@${String(entry.digest ?? "").slice(0, 12)}` : null;
    } catch {
      return null;
    }
  };

  // A model's full fingerprint from Ollama's list: null when it isn't
  // listed, undefined when Ollama couldn't be read
  const tagDigest = async (model) => {
    try {
      const res = await fetch(`${ollama.replace(/\/+$/, "")}/api/tags`, { signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) });
      if (!res.ok) return undefined;
      const { models: found = [] } = await res.json();
      const entry = found.find((m) => m.name === model || m.model === model);
      return entry ? bare(entry.digest) : null;
    } catch {
      return undefined;
    }
  };
  // After a question: the pinned model is loaded (under any name: Ollama
  // shares one loaded model between names with the same files), and nothing
  // else is loaded under this name. undefined when Ollama couldn't be read.
  const loadedIsPinned = async (model, pin) => {
    try {
      const res = await fetch(`${ollama.replace(/\/+$/, "")}/api/ps`, { signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) });
      if (!res.ok) return undefined;
      const { models: loaded = [] } = await res.json();
      const mine = loaded.filter((m) => m.name === model || m.model === model);
      if (mine.some((m) => bare(m.digest) !== pin)) return false;
      // Not loaded at all (something else took its place): not a change
      return loaded.some((m) => bare(m.digest) === pin) ? true : "unloaded";
    } catch {
      return undefined;
    }
  };
  // Production, after each question: still the pinned model, by both lists.
  // Returns null when fine, else what was found (undefined: unreadable).
  const stillPinned = async (model, pin) => {
    const isPinned = await loadedIsPinned(model, pin);
    if (isPinned !== true) return isPinned === false ? "loaded" : isPinned;
    const found = await tagDigest(model);
    return found === pin ? null : found;
  };
  const short = (digest) => (digest === "loaded" ? "loaded" : digest ? digest.slice(0, 12) : "none");
  // Each reader's "model-changed" (or "models-unreadable", when Ollama
  // couldn't be asked) is logged once until a check passes again
  const changedSaid = new Set();
  const changed = (reader, found) => {
    const event = found === undefined ? "models-unreadable" : found === "unloaded" ? "model-unloaded" : "model-changed";
    const key = `${reader}:${event}`;
    if (changedSaid.has(key)) return;
    if (event === "model-changed") log({ event, reader, pinned: short(pins[reader]), found: short(found) });
    else log({ event, reader });
    changedSaid.add(key);
  };

  // Staging's worker: is production reading? Logged once each time
  let asideSaid = false;
  const stepAside = async () => {
    if (turn !== "second") return false;
    const up = await sign.isUp(signName);
    if (up && !asideSaid) log({ event: "stepped-aside" });
    asideSaid = up;
    return up;
  };
  // Production's worker: the sign, up from its first load in a pass to the
  // end of the pass and a little after
  let held = null;
  let lingering = null;
  let takenSaid = false;
  const showSign = async () => {
    if (turn !== "first") return;
    if (lingering) {
      clearTimeout(lingering);
      lingering = null;
    }
    if (held) return;
    held = await sign.putUp(signName);
    if (held) {
      takenSaid = false;
      log({ event: "reading-sign-up" });
    } else if (!takenSaid) {
      // Something else holds the name: read anyway (it only pauses staging)
      log({ event: "reading-sign-taken" });
      takenSaid = true;
    }
  };
  const takeDown = () => {
    if (lingering) clearTimeout(lingering);
    lingering = null;
    held?.down();
    held = null;
  };

  // Loads the model into memory before its first question (Ollama loads a
  // model when sent an empty prompt), and keeps it there while it reads
  const load = async (model) => {
    try {
      const res = await fetch(`${ollama.replace(/\/+$/, "")}/api/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, prompt: "", keep_alive: "15m" }),
        signal: AbortSignal.timeout(loadMs),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  // One request to the model, as the backend built it, with the model's
  // name added: { raw } with its reply as text, or { failed } saying why:
  // "down" when it couldn't be reached at all (an outage, never a
  // sentence's fault), else "timeout", "error" (an HTTP error) or "bad"
  // (no text in the reply)
  const ask = async (model, request) => {
    let res;
    try {
      res = await fetch(`${ollama.replace(/\/+$/, "")}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...request, model }),
        signal: AbortSignal.timeout(questionMs),
      });
    } catch (error) {
      return { failed: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "down" };
    }
    try {
      // Busy or overloaded: the server, not this sentence
      if (res.status === 503 || res.status === 429) return { failed: "down" };
      if (!res.ok) return { failed: "error" };
      const content = (await res.json())?.choices?.[0]?.message?.content;
      return typeof content === "string" ? { raw: content } : { failed: "bad" };
    } catch (error) {
      // Not JSON: a bad reply. Cut off while reading it: an outage
      if (error instanceof SyntaxError) return { failed: "bad" };
      return { failed: error?.name === "TimeoutError" || error?.name === "AbortError" ? "timeout" : "down" };
    }
  };

  // Everything waiting for one reader, batch by batch. Returns how many
  // sentences it posted answers for (a failure alone isn't work done, so
  // the worker rests before trying again).
  const runReader = async (reader, shouldStop) => {
    const model = models[reader];
    if (!model) return 0;
    const version = await modelVersion(model);
    if (!version) {
      log({ event: "model-missing", reader });
      return 0;
    }
    // Production: a model that isn't the pinned one claims nothing
    const pin = pins?.[reader];
    if (pin) {
      const found = await tagDigest(model);
      if (found !== pin) {
        changed(reader, found);
        return 0;
      }
      for (const event of ["models-unreadable", "model-unloaded", "model-changed"]) changedSaid.delete(`${reader}:${event}`);
    }
    let loaded = false;
    let done = 0;
    let inARow = 0;
    let stoppedEarly = false;
    // Sentences the model failed on, not counted yet: counted once the
    // model answers something after them, thrown away if it doesn't
    let failing = new Map();
    const post = async (line, answers, failed) => {
      const failures = failed ? [{ line, reader }] : [];
      const { results = [] } = await backendCall("/worker/answers", { answers, failures });
      log({ event: "posted", reader, line, results: results.map((r) => r.result), failed });
    };
    // The model answered after these failures: they were the sentences'
    const countHeld = async () => {
      for (const line of failing.keys()) await post(line, [], true);
      failing = new Map();
    };
    // The end of a run with failures failing: one test question decides
    // A time-out is only counted after a real answer: a short test
    // question can't tell a slow model (all questions time out) from a
    // sentence that's slow on its own.
    const settleHeld = async () => {
      if (failing.size === 0) return;
      const anyHeld = failing.size > 0;
      for (const [line, why] of failing) if (why === "timeout") failing.delete(line);
      // Production reading, or the model changed: decide nothing now
      if (await stepAside()) {
        if (anyHeld) await freeRest();
        failing = new Map();
        return;
      }
      if (pin) {
        const found = await tagDigest(model);
        if (found !== pin) {
          changed(reader, found);
          if (anyHeld) await freeRest();
          failing = new Map();
          return;
        }
      }
      if (failing.size > 0) {
        // Any reply from the model counts, even one with no text (a thinking
        // model can spend its few words thinking): it's up and answering
        const { failed } = await ask(model, CANARY);
        if (!failed || failed === "bad") {
          // Production: the reply came from the pinned model
          const found = pin ? await stillPinned(model, pin) : null;
          if (found !== null) {
            changed(reader, found);
            await freeRest();
            failing = new Map();
            return;
          }
          return countHeld();
        }
      }
      log({ event: "model-not-answering", reader });
      failing = new Map();
    };
    // Stopped early: free the claims this reader didn't get to, so they
    // don't wait out their 15 minutes (one reader runs at a time)
    const freeRest = async () => {
      const released = await release();
      if (released > 0) log({ event: "released", reader, claims: released });
    };
    reading: while (!shouldStop()) {
      // Production's worker: the version again before each batch, so a
      // promote mid-pass stops it claiming (answers it already has are
      // still posted: the backend checks each one's question version)
      if (!(await sameVersion())) break;
      // Staging: production is reading, so claim nothing (and give back
      // the sentences whose failures it was holding)
      if (await stepAside()) {
        if (failing.size > 0) {
          failing = new Map();
          await freeRest();
          return done;
        }
        break;
      }
      const { work = [] } = await backendCall("/worker/work", { reader, worker: name, limit: BATCH });
      if (work.length === 0) break;
      // Loaded once there's work for it, before its first question
      if (!loaded) {
        if (await stepAside()) {
          await freeRest();
          return done;
        }
        await showSign();
        loaded = await load(model);
        if (!loaded) {
          log({ event: "model-not-loading", reader });
          return done;
        }
      }
      for (const item of work) {
        if (shouldStop()) break reading;
        const answers = [];
        let failed = null;
        let stop = null;
        let found = null;
        for (const { question, version: questionVersion, request } of item.asks) {
          // Staging: production started reading. Production: the model changed
          if (await stepAside()) {
            stop = "aside";
            break;
          }
          if (pin && (found = await tagDigest(model)) !== pin) {
            stop = "changed";
            break;
          }
          const reply = await ask(model, request);
          if (reply.raw === undefined) {
            failed = reply.failed;
            break;
          }
          // Production: the answer came from the pinned model, loaded, and
          // the name still points at it
          if (pin && (found = await stillPinned(model, pin)) !== null) {
            stop = "changed";
            break;
          }
          answers.push({ line: item.line, showHash: item.showHash, reader, question, model: version, questionVersion, raw: reply.raw });
        }
        if (stop === "aside") {
          // Keep what it has; count no failure; give the rest back
          if (answers.length > 0) await post(item.line, answers, false);
          failing = new Map();
          await freeRest();
          return done;
        }
        if (stop === "changed") {
          // Nothing from this sentence is posted, nor any failure held
          changed(reader, found);
          failing = new Map();
          await freeRest();
          return done;
        }
        if (!failed) {
          // A whole sentence answered: the failures before it were real
          failing.delete(item.line);
          await countHeld();
          await post(item.line, answers, false);
          inARow = 0;
          done++;
          continue;
        }
        // Answers it gave before failing are kept; the failure isn't counted yet
        if (answers.length > 0) await post(item.line, answers, false);
        if (failed === "down") {
          // Can't reach the models at all: an outage, nobody's fault
          log({ event: "model-not-answering", reader });
          await freeRest();
          return done;
        }
        failing.set(item.line, failed);
        if (++inARow >= FAILS_IN_A_ROW) {
          stoppedEarly = true;
          break reading;
        }
      }
    }
    // Being stopped: nothing is counted, the claims are freed on the way out
    if (shouldStop()) return done;
    await settleHeld();
    if (stoppedEarly) await freeRest();
    return done;
  };

  // The backend's version, as a short label for the log: a short id,
  // "local", or "none" when it gave none we can read (never its raw text)
  const backendVersion = async () => {
    try {
      // No key: /version is public, and the key goes only to the work routes
      const res = await fetch(`${backend.replace(/\/+$/, "")}/version`, { method: "GET", headers: {}, redirect: "error", signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) });
      if (!res.ok) return null;
      const { version } = await res.json();
      return typeof version === "string" ? version : null;
    } catch {
      return null;
    }
  };
  const label = (version) => (version === null ? "none" : COMMIT.test(version) ? version.slice(0, 7) : version === "local" ? "local" : "other");
  // What the log last said about the version, so it says each change once
  let said = null;
  const say = (entry) => {
    const text = JSON.stringify(entry);
    if (text !== said) log(entry);
    said = text;
  };
  const sameVersion = async () => {
    if (expectVersion === undefined) return true;
    if (!expectVersion) {
      say({ event: "version-unknown" });
      return false;
    }
    const version = await backendVersion();
    if (version === expectVersion) {
      say({ event: "version-match", version: expectVersion.slice(0, 7) });
      return true;
    }
    say({ event: "version-mismatch", worker: expectVersion.slice(0, 7), backend: label(version) });
    return false;
  };

  // One pass over every reader; how many sentences got answers. Nothing is
  // claimed when the version doesn't match (checked first, so a stale
  // worker doesn't ask Ollama for anything, and again before each batch)
  const runOnce = async (shouldStop = () => false) => {
    if (!(await sameVersion())) return 0;
    let done = 0;
    try {
      for (const reader of READERS) {
        if (shouldStop()) break;
        done += await runReader(reader, shouldStop);
      }
    } catch (error) {
      // Production: an error or an outage never leaves the sign up
      takeDown();
      throw error;
    }
    // Production: the sign stays up a little, then comes down
    if (held && !lingering) {
      lingering = setTimeout(takeDown, lingerMs);
      lingering.unref?.();
    }
    return done;
  };

  // Stopping: free this worker's claims, so its sentences don't wait out
  // the 15 minutes; how many it freed
  const release = async () => (await backendCall("/worker/release", { worker: name })).released;

  return { runOnce, runReader, modelVersion, release, takeDown };
};

// Runs until stopped: a pass, then a short rest when there was nothing to
// do, or a longer one after each failure in a row
export const runForever = async (worker, { shouldStop, sleep, log = () => {} }) => {
  let failures = 0;
  while (!shouldStop()) {
    try {
      const done = await worker.runOnce(shouldStop);
      failures = 0;
      if (done === 0) await sleep(IDLE_MS);
    } catch (error) {
      failures++;
      const wait = backoff(failures);
      log({ event: "backend-error", message: error instanceof BackendError ? error.message : "error", waitMs: wait });
      await sleep(wait);
    }
  }
};
