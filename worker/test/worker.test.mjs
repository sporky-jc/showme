// The worker against a fake backend and fake models (tasks/scribbles-worker-spec.md,
// T10): no network, no model, no VM. Made-up sentences only.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import net from "node:net";
import { SIGN_NAME, isUp, putUp, works } from "../sign.mjs";
import { BackendError, CANARY, IDLE_MS, MAX_BACKOFF_MS, backoff, createWorker, readStartCommit, runForever } from "../worker.mjs";

const KEY = "k".repeat(40);
const HASH = "a".repeat(64);
const ask = (question) => ({
  question,
  version: `v-${question}`,
  request: { temperature: 0, messages: [{ role: "user", content: "{made-up sentence}" }] },
});
const item = (line, questions = ["welfare"]) => ({ line, showHash: HASH, asks: questions.map(ask) });
const isCanary = (body) => body.messages?.[0]?.content === CANARY.messages[0].content;
const failuresOf = (f) => f.calls.posted.flatMap((p) => p.failures);

// A fake backend and a fake Ollama in one fetch. `work` is what each reader
// gets, batch by batch; `reply(model, body)` is what the model says (a
// string, or "timeout", "error", "hang", or "down" for Ollama not
// reachable at all). The canary is the worker's own test question.
const fake = ({ work = {}, reply = () => '{"concern":"no"}', tags = ["llama-guard3:8b", "gemma4:e4b", "qwen3.5:9b"], backendDown = false, loads = () => true, version = () => ({ version: "local" }), digest = (name) => `${name.length}`.padStart(12, "0") + "ffff", running = null, workError = null } = {}) => {
  const calls = { posted: [], asked: [], workAsks: [], auth: [], names: [], loaded: [], versionAsks: [], events: [] };
  const queues = Object.fromEntries(Object.entries(work).map(([reader, batches]) => [reader, [...batches]]));
  const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
  // A slow model: never answers, until the worker's own timer gives up
  // (AbortSignal.timeout's timer doesn't keep Node running: hold it open)
  const hang = (signal) =>
    new Promise((_, reject) => {
      const open = setInterval(() => {}, 1000);
      signal.addEventListener("abort", () => { clearInterval(open); reject(signal.reason); }, { once: true });
    });
  const fetch = async (url, init = {}) => {
    if (new URL(url).origin === "https://backend.test") {
      if (backendDown) throw new TypeError("fetch failed");
      if (url.endsWith("/version")) {
        calls.versionAsks.push({ method: init.method ?? "GET", headers: init.headers ?? {}, before: calls.workAsks.length });
        const said = version();
        if (said === "down") throw new TypeError("fetch failed");
        if (said === "404") return json({ error: "not found" }, 404);
        if (said === "not json") return { ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected token <"); } };
        return json(said);
      }
      calls.auth.push(init.headers?.authorization);
      calls.names.push(init.headers?.["x-worker"]);
      const body = JSON.parse(init.body);
      if (url.endsWith("/worker/work")) {
        if (workError?.(calls.workAsks.length)) throw new TypeError("fetch failed");
        calls.workAsks.push(body);
        calls.events.push("work");
        return json({ work: queues[body.reader]?.shift() ?? [] });
      }
      if (url.endsWith("/worker/release")) {
        calls.released = body;
        calls.events.push("release");
        return json({ released: 2 });
      }
      if (url.endsWith("/worker/answers")) {
        calls.posted.push(body);
        return json({ results: body.answers.map(() => ({ result: "saved" })) });
      }
    }
    if (url.endsWith("/api/tags")) return json({ models: tags.map((name) => ({ name, digest: digest(name, calls) })) });
    if (url.endsWith("/api/ps")) return json({ models: running ? running(calls) : [] });
    if (url.endsWith("/api/generate")) {
      const body = JSON.parse(init.body);
      calls.loaded.push(body);
      calls.events.push("load");
      const ok = loads(body.model);
      if (ok === "hang") return hang(init.signal);
      if (ok === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
      return json({ done: true }, ok ? 200 : 500);
    }
    if (url.endsWith("/v1/chat/completions")) {
      const body = JSON.parse(init.body);
      calls.asked.push(body);
      calls.events.push("ask");
      const said = reply(body.model, body);
      if (said === "hang") return hang(init.signal);
      if (said === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
      if (said === "error") return json({ error: "model failed" }, 500);
      if (said === "down") throw new TypeError("fetch failed");
      if (said === "busy") return json({ error: "server busy" }, 503);
      return json({ choices: [{ message: { content: said } }] });
    }
    throw new Error(`unexpected ${url}`);
  };
  return { fetch, calls };
};

// The "production is reading" sign, faked: down unless a test puts it up
const noSign = { isUp: async () => false, putUp: async () => ({ down() {} }) };

const worker = (f, logs = [], timeouts, expectVersion, more = {}) =>
  createWorker({
    sign: noSign,
    ...more,
    expectVersion,
    timeouts,
    backend: "https://backend.test",
    key: KEY,
    name: "vm",
    ollama: "http://127.0.0.1:11434",
    models: { safety: "llama-guard3:8b", first: "gemma4:e4b", second: "qwen3.5:9b" },
    fetch: f.fetch,
    log: (entry) => logs.push(entry),
  });

describe("reading", () => {
  it("runs one reader over everything waiting, then the next, and posts each model's raw reply", async () => {
    const f = fake({ work: { first: [[item("L1"), item("L2")]], second: [[item("L1", ["checklist"])]] } });
    const done = await worker(f).runOnce();
    assert.equal(done, 3);
    // Every first-model call before any second-model call: one model loaded at a time
    const models = f.calls.asked.map((a) => a.model);
    assert.deepEqual(models, ["gemma4:e4b", "gemma4:e4b", "qwen3.5:9b"]);
    assert.deepEqual(f.calls.posted[0].answers[0], {
      line: "L1",
      showHash: HASH,
      reader: "first",
      question: "welfare",
      model: "gemma4:e4b@" + "0000000000" + "10",
      questionVersion: "v-welfare",
      raw: '{"concern":"no"}',
    });
    assert.deepEqual(f.calls.posted[0].failures, []);
  });

  it("sends the backend's request as it came, adding only the model's name", async () => {
    const f = fake({ work: { first: [[item("L1")]] } });
    await worker(f).runOnce();
    assert.deepEqual(f.calls.asked[0], { ...ask("welfare").request, model: "gemma4:e4b" });
  });

  it("sends its key, and asks for at most a batch at a time", async () => {
    const f = fake({ work: { first: [[item("L1")]] } });
    await worker(f).runOnce();
    assert.ok(f.calls.auth.every((a) => a === `Bearer ${KEY}`));
    // ... and its name with every call, so its answers count as its own
    assert.ok(f.calls.names.length > 1 && f.calls.names.every((n) => n === "vm"));
    assert.ok(f.calls.workAsks.every((w) => w.limit === 10 && w.worker === "vm"));
  });

  it("posts nonsense from a model as it came: the backend reads it strictly", async () => {
    const f = fake({ work: { first: [[item("L1")]] }, reply: () => "I think it's fine!" });
    await worker(f).runOnce();
    assert.equal(f.calls.posted[0].answers[0].raw, "I think it's fine!");
  });

  it("logs ids and outcomes only, never a sentence's words", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1")]] } });
    await worker(f, logs).runOnce();
    assert.ok(!JSON.stringify(logs).includes("made-up sentence"));
    assert.ok(logs.some((l) => l.event === "posted" && l.line === "L1"));
  });
});

describe("when a model fails", () => {
  it("counts an error as a failed try once the model answers something after it (the test question)", async () => {
    let n = 0;
    const f = fake({ work: { first: [[item("L1"), item("L2")]] }, reply: () => (n++ === 1 ? "error" : '{"concern":"no"}') });
    await worker(f).runOnce();
    assert.deepEqual(f.calls.posted[1], { answers: [], failures: [{ line: "L2", reader: "first" }] });
    assert.ok(isCanary(f.calls.asked.at(-1)));
  });

  it("counts a held failure when the model answers a later sentence, without a test question", async () => {
    let n = 0;
    const f = fake({ work: { first: [[item("L1"), item("L2")]] }, reply: () => (n++ === 0 ? "timeout" : '{"concern":"no"}') });
    const done = await worker(f).runOnce();
    assert.equal(done, 1);
    assert.deepEqual(f.calls.posted.map((p) => [p.answers.map((a) => a.line), p.failures.map((x) => x.line)]), [[[], ["L1"]], [["L2"], []]]);
    assert.ok(!f.calls.asked.some(isCanary));
  });

  it("answered before, then failing on everything after: the model, not the sentences (no test answer, nothing counted)", async () => {
    let n = 0;
    const logs = [];
    const f = fake({ work: { first: [[item("L1"), item("L2"), item("L3"), item("L4")]] }, reply: () => (n++ === 0 ? '{"concern":"no"}' : "timeout") });
    await worker(f, logs).runOnce();
    assert.deepEqual(failuresOf(f), []);
    // Two in a row stop the reader: L4 isn't asked; then the test question
    assert.equal(f.calls.asked.filter((a) => !isCanary(a)).length, 3);
    assert.ok(logs.some((l) => l.event === "model-not-answering" && l.reader === "first"));
    // A time-out needs a real answer after it: no test question for it
    assert.ok(!f.calls.asked.some(isCanary));
    // The claims it didn't get to are freed
    assert.deepEqual(f.calls.released, { worker: "vm" });
  });

  it("the staging drill (Dec 1): one answer, then Ollama stopped — no sentence is blamed and nothing loops", async () => {
    let up = true;
    const logs = [];
    const lines = ["L1", "L2", "L3", "L4", "L5", "L6", "L7", "L8", "L9"];
    // The backend hands the same lines out again and again, as it does once a claim is freed
    const f = fake({ work: { second: Array.from({ length: 20 }, () => lines.map((l) => item(l))) }, reply: () => (up ? ((up = false), '{"concern":"no"}') : "down") });
    const done = await worker(f, logs).runOnce();
    assert.equal(done, 1);
    assert.deepEqual(failuresOf(f), []);
    assert.equal(f.calls.posted.length, 1);
    assert.equal(f.calls.asked.length, 2);
    assert.equal(f.calls.workAsks.filter((w) => w.reader === "second").length, 1);
    assert.ok(logs.some((l) => l.event === "model-not-answering" && l.reader === "second"));
  });

  it("a sentence that trips the model up on its own is still counted, one try a pass, and the worker rests", async () => {
    const f = fake({ work: { first: [[item("P1")]] }, reply: (_model, body) => (isCanary(body) ? "ok" : "error") });
    const done = await worker(f).runOnce();
    assert.equal(done, 0);
    assert.deepEqual(failuresOf(f), [{ line: "P1", reader: "first" }]);
  });

  it("a slow model (every real question times out, a tiny one doesn't) blames no sentence", async () => {
    const f = fake({ work: { first: [[item("L1"), item("L2"), item("L3")]] }, reply: (_model, body) => (isCanary(body) ? "ok" : "timeout") });
    await worker(f).runOnce();
    assert.deepEqual(failuresOf(f), []);
  });

  it("errors, and no answer to the test question either: nothing counted", async () => {
    const f = fake({ work: { first: [[item("L1"), item("L2")]] }, reply: () => "error" });
    await worker(f).runOnce();
    assert.deepEqual(failuresOf(f), []);
    assert.ok(f.calls.asked.some(isCanary));
  });

  it("busy (503) is an outage: nobody blamed, the reader stops and frees its claims", async () => {
    let n = 0;
    const f = fake({ work: { first: [[item("L1"), item("L2"), item("L3")]] }, reply: () => (n++ === 0 ? '{"concern":"no"}' : "busy") });
    const done = await worker(f).runOnce();
    assert.equal(done, 1);
    assert.deepEqual(failuresOf(f), []);
    assert.equal(f.calls.asked.length, 2);
    assert.deepEqual(f.calls.released, { worker: "vm" });
  });

  it("keeps the answers a sentence got before failing, and doesn't blame it once it's answered in full", async () => {
    let n = 0;
    // L1's second question errors; L1 comes back in the next batch and is answered in full
    const f = fake({
      work: { first: [[item("L1", ["welfare", "checklist"])], [item("L1", ["checklist"])]] },
      reply: () => (n++ === 1 ? "error" : '{"concern":"no"}'),
    });
    await worker(f).runOnce();
    assert.deepEqual(failuresOf(f), []);
    assert.deepEqual(f.calls.posted.map((p) => p.answers.map((a) => a.question)), [["welfare"], ["checklist"]]);
  });

  it("being stopped with failures held: no test question, nothing counted", async () => {
    let stop = false;
    const f = fake({ work: { first: [[item("L1"), item("L2")]] }, reply: () => { stop = true; return "timeout"; } });
    await worker(f).runOnce(() => stop);
    assert.deepEqual(failuresOf(f), []);
    assert.ok(!f.calls.asked.some(isCanary));
  });

  it("blames no sentence when the model hasn't answered anything yet: it's down", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1"), item("L2")]] }, reply: (model) => (model === "gemma4:e4b" ? "error" : '{"concern":"no"}') });
    await worker(f, logs).runOnce();
    assert.equal(f.calls.posted.filter((p) => p.failures.length > 0).length, 0);
    assert.ok(logs.some((l) => l.event === "model-not-answering" && l.reader === "first"));
  });

  it("skips a model that isn't there, without asking for its work", async () => {
    const logs = [];
    const f = fake({ work: { second: [[item("L1")]] }, tags: ["llama-guard3:8b", "gemma4:e4b"] });
    await worker(f, logs).runOnce();
    assert.ok(!f.calls.workAsks.some((w) => w.reader === "second"));
    assert.ok(logs.some((l) => l.event === "model-missing" && l.reader === "second"));
  });
});

describe("when the backend is away, or the worker is stopped", () => {
  it("throws a backend error, and waits longer after each failure in a row, up to 10 minutes", async () => {
    const f = fake({ backendDown: true });
    await assert.rejects(worker(f).runOnce(), BackendError);
    assert.equal(backoff(1), IDLE_MS);
    assert.equal(backoff(2), IDLE_MS * 2);
    assert.equal(backoff(20), MAX_BACKOFF_MS);
  });

  it("carries on by itself once the backend is back", async () => {
    let down = true;
    const f = fake({ work: { first: [[item("L1")]] } });
    const flaky = async (url, init) => {
      if (new URL(url).origin === "https://backend.test" && down) throw new TypeError("fetch failed");
      return f.fetch(url, init);
    };
    const waits = [];
    let passes = 0;
    await runForever(worker({ fetch: flaky }), {
      shouldStop: () => passes >= 3,
      sleep: async (ms) => {
        waits.push(ms);
        passes++;
        down = false;
      },
    });
    assert.equal(waits[0], IDLE_MS); // after the failure
    assert.equal(f.calls.posted.length, 1); // then the work was done
  });

  it("stops between sentences when told to: what it didn't finish is left for its claims to run out", async () => {
    let stop = false;
    const f = fake({ work: { first: [[item("L1"), item("L2"), item("L3")]] }, reply: () => { stop = true; return '{"concern":"no"}'; } });
    const done = await worker(f).runOnce(() => stop);
    assert.equal(done, 1);
    assert.equal(f.calls.posted.length, 1);
  });
});

describe("stopping", () => {
  it("frees its claims by its own name, with its key", async () => {
    const f = fake();
    assert.equal(await worker(f).release(), 2);
    assert.deepEqual(f.calls.released, { worker: "vm" });
    assert.equal(f.calls.auth.at(-1), `Bearer ${KEY}`);
  });
});

describe("loading each model first", () => {
  it("loads a model once, with an empty prompt, before its first question, and only when it has work", async () => {
    const f = fake({ work: { first: [[item("L1")], [item("L2")]] } });
    await worker(f).runOnce();
    assert.deepEqual(f.calls.loaded, [{ model: "gemma4:e4b", prompt: "", keep_alive: "15m" }]);
    assert.equal(f.calls.asked.length, 2);
  });

  it("a model that won't load asks nothing, blames no sentence, and is tried again later", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1")]], second: [[item("L1")]] }, loads: (model) => (model === "gemma4:e4b" ? "timeout" : true) });
    const done = await worker(f, logs).runOnce();
    assert.equal(done, 1);
    assert.deepEqual(f.calls.asked.map((a) => a.model), ["qwen3.5:9b"]);
    assert.ok(logs.some((l) => l.event === "model-not-loading" && l.reader === "first"));
    assert.ok(f.calls.posted.every((p) => p.failures.length === 0));
  });
});

describe("a slow model, with the real timers", () => {
  const SHORT = { question: 50, load: 50 };

  it("gives up on an answer that takes too long, and doesn't count it without a real answer after it", async () => {
    let n = 0;
    const f = fake({ work: { first: [[item("L1"), item("L2")]] }, reply: () => (++n === 2 ? "hang" : '{"concern":"no"}') });
    const started = Date.now();
    const done = await worker(f, [], SHORT).runReader("first", () => false);
    assert.ok(Date.now() - started < 2000);
    assert.equal(done, 1);
    // L1 answered; L2's slow answer is held, and not counted: nothing was answered after it
    assert.deepEqual(f.calls.posted.map((p) => [p.answers.length, p.failures.length]), [[1, 0]]);
  });

  it("gives up on a model that won't finish loading, and blames no sentence", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1")]] }, loads: () => "hang" });
    const done = await worker(f, logs, SHORT).runReader("first", () => false);
    assert.equal(done, 0);
    assert.equal(f.calls.posted.length, 0);
    assert.ok(logs.some((l) => l.event === "model-not-loading"));
  });
});

// Production's worker only reads with the same version as production's
// backend (MATCH_BACKEND_VERSION=yes; tasks/claude-production-worker-plan.md)
const SHA = "0123456789abcdef0123456789abcdef01234567";
const OTHER = "fedcba9876543210fedcba9876543210fedcba98";

describe("the commit it was started from", () => {
  const gitDir = (files) => {
    const dir = mkdtempSync(join(tmpdir(), "worker-git-"));
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(dir, name, ".."), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
    return dir;
  };

  it("follows HEAD to a branch's own file", () => {
    assert.equal(readStartCommit(gitDir({ HEAD: "ref: refs/heads/main\n", "refs/heads/main": `${SHA}\n` })), SHA);
  });

  it("finds the branch in packed-refs when it has no file of its own", () => {
    const packed = `# pack-refs with: peeled fully-peeled sorted\n${OTHER} refs/heads/other\n${SHA} refs/heads/main\n^${OTHER}\n`;
    assert.equal(readStartCommit(gitDir({ HEAD: "ref: refs/heads/main\n", "packed-refs": packed })), SHA);
  });

  it("takes HEAD as it is when it holds a commit id", () => {
    assert.equal(readStartCommit(gitDir({ HEAD: `${SHA}\n` })), SHA);
  });

  it("gives nothing when it can't tell", () => {
    assert.equal(readStartCommit(join(tmpdir(), "no-such-git-dir-here")), null);
    assert.equal(readStartCommit(gitDir({ HEAD: "ref: refs/heads/main\n" })), null);
    assert.equal(readStartCommit(gitDir({ HEAD: "not a commit\n" })), null);
    assert.equal(readStartCommit(gitDir({ HEAD: "ref: ../../etc/passwd\n" })), null);
  });
});

describe("matching production's version", () => {
  const work = () => ({ first: [[item("L1")]] });

  it("reads when the backend runs the same commit, and says so once", async () => {
    const logs = [];
    const f = fake({ work: work(), version: () => ({ version: SHA }) });
    const w = worker(f, logs, undefined, SHA);
    assert.equal(await w.runOnce(), 1);
    await w.runOnce();
    assert.deepEqual(logs.filter((l) => l.event?.startsWith("version")), [{ event: "version-match", version: SHA.slice(0, 7) }]);
  });

  for (const [what, said] of [
    ["another commit", { version: OTHER }],
    ['"local"', { version: "local" }],
    ["a short id", { version: SHA.slice(0, 7) }],
    ["a 404", "404"],
    ["not JSON", "not json"],
    ["no answer", "down"],
  ]) {
    it(`claims nothing when the backend gives ${what}, and logs it once, with short ids only`, async () => {
      const logs = [];
      const f = fake({ work: work(), version: () => said });
      const w = worker(f, logs, undefined, SHA);
      assert.equal(await w.runOnce(), 0);
      assert.equal(await w.runOnce(), 0);
      assert.equal(f.calls.workAsks.length, 0);
      assert.equal(f.calls.loaded.length, 0);
      const lines = logs.filter((l) => l.event?.startsWith("version"));
      assert.equal(lines.length, 1);
      assert.equal(lines[0].event, "version-mismatch");
      assert.equal(lines[0].worker, SHA.slice(0, 7));
      assert.ok(String(lines[0].backend).length <= 7);
    });
  }

  it("claims nothing when it doesn't know its own commit, and doesn't ask the backend", async () => {
    const logs = [];
    const f = fake({ work: work(), version: () => ({ version: SHA }) });
    const w = worker(f, logs, undefined, null);
    assert.equal(await w.runOnce(), 0);
    await w.runOnce();
    assert.equal(f.calls.workAsks.length, 0);
    assert.deepEqual(logs.filter((l) => l.event?.startsWith("version")), [{ event: "version-unknown" }]);
  });

  it("asks before each batch, without its key, and stops reading after a promote until it's updated", async () => {
    const logs = [];
    let backend = SHA;
    const f = fake({ work: { first: [[item("L1")], [], [item("L2")]] }, version: () => ({ version: backend }) });
    const w = worker(f, logs, undefined, SHA);
    assert.equal(await w.runOnce(), 1);
    // Every ask for work came right after a version check
    assert.ok(f.calls.versionAsks.length >= f.calls.workAsks.length);
    for (let i = 0; i < f.calls.workAsks.length; i++) assert.ok(f.calls.versionAsks.some((v) => v.before === i));
    backend = OTHER; // promoted; this worker still runs the old code
    const asked = f.calls.workAsks.length;
    assert.equal(await w.runOnce(), 0);
    assert.equal(f.calls.workAsks.length, asked);
    assert.ok(f.calls.versionAsks.every((v) => v.method === "GET" && !("authorization" in v.headers)));
    assert.deepEqual(logs.filter((l) => l.event?.startsWith("version")).map((l) => l.event), ["version-match", "version-mismatch"]);
  });

  it("a promote mid-pass: it claims no further batch, for this reader or the next", async () => {
    const logs = [];
    const f = fake({
      work: { safety: [[item("L1")], [item("L2")]], first: [[item("L3")]] },
      // Production moves on once the first batch has been handed out
      version: () => ({ version: f.calls.workAsks.length === 0 ? SHA : OTHER }),
    });
    const done = await worker(f, logs, undefined, SHA).runOnce();
    assert.equal(done, 1);
    assert.equal(f.calls.workAsks.length, 1);
    assert.deepEqual(f.calls.posted.map((p) => p.answers[0]?.line), ["L1"]);
    assert.deepEqual(logs.filter((l) => l.event?.startsWith("version")).map((l) => l.event), ["version-match", "version-mismatch"]);
  });

  it("without the setting, it never asks and works as before", async () => {
    const f = fake({ work: work(), version: () => ({ version: OTHER }) });
    assert.equal(await worker(f).runOnce(), 1);
    assert.equal(f.calls.versionAsks.length, 0);
  });
});

// Production's worker goes first with the models, and reads only pinned
// models (tasks/claude-workers-take-turns-plan.md)
const linux = process.platform === "linux";
const signName = () => `\0showme-test-sign-${process.pid}-${Math.random().toString(36).slice(2)}`;
const later = (ms) => new Promise((done) => setTimeout(done, ms));

describe("the sign itself (a Linux abstract socket)", { skip: !linux && "abstract sockets are Linux only" }, () => {
  it("is held by one at a time, and gone the moment it's taken down", async () => {
    const name = signName();
    assert.equal(await isUp(name), false);
    const sign = await putUp(name);
    assert.ok(sign);
    assert.equal(await isUp(name), true);
    assert.equal(await putUp(name), null);
    sign.down();
    await later(20);
    assert.equal(await isUp(name), false);
  });

  it("a client left connected doesn't keep it up", async () => {
    const name = signName();
    const sign = await putUp(name);
    const client = net.connect(name);
    client.on("error", () => {});
    await later(20);
    sign.down();
    await later(20);
    assert.equal(await isUp(name), false);
    client.destroy();
  });

  it("works on this Node, and checking doesn't touch a sign that's up", async () => {
    const name = signName();
    const sign = await putUp(name);
    assert.equal(await works(), true);
    assert.equal(await isUp(name), true);
    sign.down();
  });

  it("the check never uses the real sign's name, uses a new one each time, and takes it down", async () => {
    const names = [];
    let downs = 0;
    const sign = {
      putUp: async (name) => (names.push(name), { down: () => downs++ }),
      isUp: async (name) => (names.push(name), !name.endsWith("-other")),
    };
    assert.equal(await works(sign), true);
    assert.equal(await works(sign), true);
    assert.equal(downs, 2);
    assert.ok(names.every((name) => typeof name === "string" && name.startsWith("\0") && name !== SIGN_NAME));
    assert.notEqual(names[0], names[3]);
  });

  it("doesn't work when it can't be put up, isn't seen, or every name looks the same", async () => {
    const up = async () => ({ down: () => {} });
    assert.equal(await works({ putUp: async () => null, isUp }), false);
    assert.equal(await works({ putUp: up, isUp: async () => false }), false);
    assert.equal(await works({ putUp: up, isUp: async () => true }), false);
  });

  it("anything but 'nobody there' counts as up", async () => {
    // A path that isn't there: an error, not "nobody there"
    assert.equal(await isUp("/no/such/folder/sign.sock"), true);
  });
});

// A fake sign a test can put up and look at
const fakeSign = () => {
  const state = { up: false, puts: 0, downs: 0, taken: false };
  return {
    state,
    isUp: async () => state.up,
    putUp: async () => {
      state.puts++;
      if (state.taken) return null;
      state.up = true;
      return { down: () => { state.up = false; state.downs++; } };
    },
  };
};

describe("staging's worker steps aside while production reads", () => {
  it("claims nothing while the sign is up, and says so once", async () => {
    const logs = [];
    const sign = fakeSign();
    sign.state.up = true;
    const f = fake({ work: { first: [[item("L1")]] } });
    const w = worker(f, logs, undefined, undefined, { sign });
    assert.equal(await w.runOnce(), 0);
    await w.runOnce();
    assert.equal(f.calls.workAsks.length, 0);
    assert.equal(logs.filter((l) => l.event === "stepped-aside").length, 1);
  });

  it("the sign goes up after it claimed, before it loads: it gives the claims back and loads nothing", async () => {
    const sign = fakeSign();
    const f = fake({ work: { safety: [[item("L1")]] } });
    const real = sign.isUp;
    sign.isUp = async () => (f.calls.workAsks.length > 0 ? true : real());
    const done = await worker(f, [], undefined, undefined, { sign }).runOnce();
    assert.equal(done, 0);
    assert.equal(f.calls.loaded.length, 0);
    assert.deepEqual(f.calls.events, ["work", "release"]);
  });

  it("the sign goes up mid-sentence: it keeps the answers it has, counts no failure, asks nothing more", async () => {
    const sign = fakeSign();
    const f = fake({ work: { first: [[item("L1", ["welfare", "checklist"]), item("L2")]] } });
    sign.isUp = async () => f.calls.asked.length >= 1;
    await worker(f, [], undefined, undefined, { sign }).runOnce();
    assert.equal(f.calls.asked.length, 1);
    assert.deepEqual(f.calls.posted.map((p) => [p.answers.map((a) => a.question), p.failures]), [[["welfare"], []]]);
    assert.ok(f.calls.events.includes("release"));
  });

  it("asks no test question while the sign is up, and counts nothing", async () => {
    const sign = fakeSign();
    let n = 0;
    const f = fake({ work: { first: [[item("L1")]] }, reply: () => (n++ === 0 ? "error" : '{"concern":"no"}') });
    sign.isUp = async () => f.calls.asked.length >= 1;
    await worker(f, [], undefined, undefined, { sign }).runOnce();
    assert.equal(f.calls.asked.filter(isCanary).length, 0);
    assert.deepEqual(failuresOf(f), []);
  });
});

describe("production's worker puts the sign up while it reads", () => {
  const first = (sign, more = {}) => ({ sign, turn: "first", lingerMs: 30, ...more });

  it("never puts it up with nothing to read", async () => {
    const sign = fakeSign();
    const f = fake();
    await worker(f, [], undefined, undefined, first(sign)).runOnce();
    assert.equal(sign.state.puts, 0);
  });

  it("puts it up once it has claimed, before it loads; it stays up a little, then comes down", async () => {
    const logs = [];
    const sign = fakeSign();
    const f = fake({ work: { safety: [[item("L1")]] } });
    sign.putUp = ((put) => async () => { f.calls.events.push("sign"); return put(); })(sign.putUp);
    assert.equal(await worker(f, logs, undefined, undefined, first(sign)).runOnce(), 1);
    assert.deepEqual(f.calls.events.slice(0, 3), ["work", "sign", "load"]);
    assert.equal(sign.state.up, true);
    await later(60);
    assert.equal(sign.state.up, false);
    assert.equal(logs.filter((l) => l.event === "reading-sign-up").length, 1);
  });

  it("a new pass while it's still up keeps the same sign", async () => {
    const sign = fakeSign();
    const f = fake({ work: { first: [[item("L1")], [], [item("L2")]] } });
    const w = worker(f, [], undefined, undefined, first(sign, { lingerMs: 1000 }));
    await w.runOnce();
    await w.runOnce();
    assert.equal(sign.state.puts, 1);
    assert.equal(sign.state.downs, 0);
    w.takeDown();
    assert.equal(sign.state.up, false);
  });

  it("an error mid-pass takes it down at once", async () => {
    const sign = fakeSign();
    const f = fake({ work: { safety: [[item("L1")]] }, workError: (n) => n >= 1 });
    await assert.rejects(worker(f, [], undefined, undefined, first(sign, { lingerMs: 10_000 })).runOnce(), BackendError);
    assert.equal(sign.state.up, false);
    assert.equal(sign.state.downs, 1);
  });

  it("reads anyway when something else holds the name", async () => {
    const logs = [];
    const sign = fakeSign();
    sign.state.taken = true;
    const f = fake({ work: { first: [[item("L1")]] } });
    assert.equal(await worker(f, logs, undefined, undefined, first(sign)).runOnce(), 1);
    assert.ok(logs.some((l) => l.event === "reading-sign-taken"));
  });

  it("with both on one real sign, staging asks nothing while production reads", { skip: !linux && "abstract sockets are Linux only" }, async () => {
    const name = signName();
    const prod = fake({ work: { first: [[item("P1")]] } });
    const stage = fake({ work: { first: [[item("S1")]] } });
    const production = worker(prod, [], undefined, undefined, { turn: "first", signName: name, sign: { isUp, putUp }, lingerMs: 50 });
    const staging = worker(stage, [], undefined, undefined, { turn: "second", signName: name, sign: { isUp, putUp } });
    await production.runOnce();
    assert.equal(await staging.runOnce(), 0);
    assert.equal(stage.calls.asked.length, 0);
    await later(100);
    assert.equal(await staging.runOnce(), 1);
  });
});

describe("production reads only its pinned models", () => {
  const PIN = "a".repeat(64);
  const OTHER_PIN = "b".repeat(64);
  const pins = { safety: PIN, first: PIN, second: PIN };
  const NAMES = ["llama-guard3:8b", "gemma4:e4b", "qwen3.5:9b"];
  // Ollama's loaded list: each shared name with the pinned fingerprint
  const loadedPin = () => NAMES.map((name) => ({ name, model: name, digest: PIN }));
  const prodWorker = (f, logs, more = {}) => worker(f, logs, undefined, undefined, { turn: "first", sign: fakeSign(), lingerMs: 10, pins, ...more });

  it("reads and posts under the shared name, which is what the backend counts", async () => {
    const f = fake({ work: { first: [[item("L1")]] }, digest: () => "sha256:" + PIN, running: loadedPin });
    assert.equal(await prodWorker(f, []).runOnce(), 1);
    assert.equal(f.calls.posted[0].answers[0].model.split("@")[0], "gemma4:e4b");
  });

  it("a different model claims nothing, and it says so once", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1")]] }, digest: () => OTHER_PIN, running: loadedPin });
    const w = prodWorker(f, logs);
    assert.equal(await w.runOnce(), 0);
    await w.runOnce();
    assert.equal(f.calls.workAsks.length, 0);
    const lines = logs.filter((l) => l.event === "model-changed");
    assert.equal(lines.length, 3); // once for each reader
    assert.deepEqual(lines[0], { event: "model-changed", reader: "safety", pinned: PIN.slice(0, 12), found: OTHER_PIN.slice(0, 12) });
  });

  it("Ollama can't be read: claims nothing, and says that, not 'changed'", async () => {
    const logs = [];
    // The first look (the model's version) works; the pin check's doesn't
    let looks = 0;
    const f = fake({ work: { first: [[item("L1")]] }, digest: () => { if (looks++ >= 3) throw new Error("down"); return PIN; } });
    assert.equal(await prodWorker(f, logs).runOnce(), 0);
    assert.ok(logs.some((l) => l.event === "models-unreadable"));
    assert.ok(!logs.some((l) => l.event === "model-changed"));
  });

  it("the model changes before a question: nothing from that sentence is posted, the claims go back", async () => {
    const logs = [];
    const f = fake({
      work: { first: [[item("L1", ["welfare", "checklist"])]] },
      digest: (_name, calls) => (calls.asked.length >= 1 ? OTHER_PIN : PIN),
      running: loadedPin,
    });
    assert.equal(await prodWorker(f, logs).runOnce(), 0);
    assert.equal(f.calls.asked.length, 1);
    assert.deepEqual(f.calls.posted, []);
    assert.ok(f.calls.events.includes("release"));
    assert.ok(logs.some((l) => l.event === "model-changed" && l.reader === "first"));
  });

  it("something else loaded under the name, next to the pinned model: nothing posted", async () => {
    const f = fake({
      work: { first: [[item("L1")]] },
      digest: () => PIN,
      running: () => [...loadedPin().filter((m) => m.name !== "gemma4:e4b"), { name: "other:1b", model: "other:1b", digest: PIN }, { name: "gemma4:e4b", model: "gemma4:e4b", digest: OTHER_PIN }],
    });
    assert.equal(await prodWorker(f, []).runOnce(), 0);
    assert.deepEqual(f.calls.posted, []);
  });

  it("the pinned model loaded under another name for the same files still reads", async () => {
    const f = fake({
      work: { first: [[item("L1")]] },
      digest: () => PIN,
      running: () => [{ name: "gemma4:latest", model: "gemma4:latest", digest: PIN }],
    });
    assert.equal(await prodWorker(f, []).runOnce(), 1);
  });

  it("the model was unloaded after the question: nothing posted, and it says unloaded, not changed", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1")]] }, digest: () => PIN, running: () => [] });
    assert.equal(await prodWorker(f, logs).runOnce(), 0);
    assert.deepEqual(f.calls.posted, []);
    assert.ok(logs.some((l) => l.event === "model-unloaded" && l.reader === "first"));
    assert.ok(!logs.some((l) => l.event === "model-changed"));
  });

  it("the pinned model and another one both loaded under the name: nothing posted", async () => {
    const f = fake({
      work: { first: [[item("L1")]] },
      digest: () => PIN,
      running: () => [{ name: "gemma4:e4b", model: "gemma4:e4b", digest: PIN }, { name: "gemma4:e4b", model: "gemma4:e4b", digest: OTHER_PIN }],
    });
    assert.equal(await prodWorker(f, []).runOnce(), 0);
    assert.deepEqual(f.calls.posted, []);
  });

  it("a test question that gets no answer says the model isn't answering, not that it changed", async () => {
    const logs = [];
    const f = fake({ work: { first: [[item("L1")]] }, reply: () => "down", digest: () => PIN, running: () => [] });
    await prodWorker(f, logs).runOnce();
    assert.ok(!logs.some((l) => l.event === "model-changed" && l.reader === "first"));
  });

  it("the loaded model isn't the pinned one after a question: nothing posted, held failures dropped", async () => {
    let n = 0;
    const f = fake({
      work: { first: [[item("L1"), item("L2")]] },
      reply: () => (n++ === 0 ? "error" : '{"concern":"no"}'),
      digest: () => PIN,
      running: () => NAMES.map((name) => ({ name, model: name, digest: OTHER_PIN })),
    });
    assert.equal(await prodWorker(f, []).runOnce(), 0);
    assert.deepEqual(f.calls.posted, []);
  });

  it("the model changes during the test question: the held failures aren't counted", async () => {
    const f = fake({
      work: { first: [[item("L1")]] },
      reply: (_model, body) => (isCanary(body) ? "ok" : "error"),
      digest: () => PIN,
      running: (calls) => (calls.asked.some(isCanary) ? NAMES.map((name) => ({ name, model: name, digest: OTHER_PIN })) : loadedPin()),
    });
    await prodWorker(f, []).runOnce();
    assert.ok(f.calls.asked.some(isCanary));
    assert.deepEqual(failuresOf(f), []);
  });
});

// Staging's worker reads through the gate just as it reads straight from
// Ollama (tasks/claude-ollama-gate-plan.md)
describe("staging's worker through the gate", () => {
  it("reads and posts the same answers", async () => {
    const http = await import("node:http");
    const { createGate } = await import("../gate.mjs");
    const run = async (throughGate) => {
      const f = fake({ work: { safety: [[item("L1")]], first: [[item("L2", ["welfare", "checklist"])]] } });
      // A real Ollama stand-in on a port, answering from the fake
      const ollama = http.createServer(async (req, res) => {
        let body = "";
        for await (const c of req) body += c;
        const r = await f.fetch(`http://127.0.0.1:11434${req.url}`, { method: req.method, headers: req.headers, body: body || undefined });
        res.writeHead(r.status, { "content-type": "application/json" });
        res.end(JSON.stringify(await r.json()));
      });
      await new Promise((done) => ollama.listen(0, "127.0.0.1", done));
      const direct = `http://127.0.0.1:${ollama.address().port}`;
      let gate;
      let at = direct;
      if (throughGate) {
        gate = createGate({ upstream: direct, models: ["llama-guard3:8b", "gemma4:e4b", "qwen3.5:9b"] });
        await new Promise((done) => gate.listen(0, "127.0.0.1", done));
        at = `http://127.0.0.1:${gate.address().port}`;
      }
      const backendFetch = (url, init) => (String(url).startsWith(at) ? globalThis.fetch(url, init) : f.fetch(url, init));
      const w = createWorker({
        sign: noSign, backend: "https://backend.test", key: KEY, name: "vm", ollama: at,
        models: { safety: "llama-guard3:8b", first: "gemma4:e4b", second: "qwen3.5:9b" },
        fetch: backendFetch, log: () => {},
      });
      const done = await w.runOnce();
      gate?.closeAllConnections?.();
      await new Promise((ok) => (gate ? gate.close(ok) : ok()));
      ollama.closeAllConnections?.();
      await new Promise((ok) => ollama.close(ok));
      return { done, posted: f.calls.posted, asked: f.calls.asked.length };
    };
    const direct = await run(false);
    const gated = await run(true);
    assert.equal(direct.done, 2);
    assert.deepEqual(gated, direct);
  });
});
