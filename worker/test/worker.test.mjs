// The worker against a fake backend and fake models (tasks/scribbles-worker-spec.md,
// T10): no network, no model, no VM. Made-up sentences only.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const fake = ({ work = {}, reply = () => '{"concern":"no"}', tags = ["llama-guard3:8b", "gemma4:e4b", "qwen3.5:9b"], backendDown = false, loads = () => true, version = () => ({ version: "local" }) } = {}) => {
  const calls = { posted: [], asked: [], workAsks: [], auth: [], loaded: [], versionAsks: [] };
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
      const body = JSON.parse(init.body);
      if (url.endsWith("/worker/work")) {
        calls.workAsks.push(body);
        return json({ work: queues[body.reader]?.shift() ?? [] });
      }
      if (url.endsWith("/worker/release")) {
        calls.released = body;
        return json({ released: 2 });
      }
      if (url.endsWith("/worker/answers")) {
        calls.posted.push(body);
        return json({ results: body.answers.map(() => ({ result: "saved" })) });
      }
    }
    if (url.endsWith("/api/tags")) return json({ models: tags.map((name) => ({ name, digest: `${name.length}`.padStart(12, "0") + "ffff" })) });
    if (url.endsWith("/api/generate")) {
      const body = JSON.parse(init.body);
      calls.loaded.push(body);
      const ok = loads(body.model);
      if (ok === "hang") return hang(init.signal);
      if (ok === "timeout") throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
      return json({ done: true }, ok ? 200 : 500);
    }
    if (url.endsWith("/v1/chat/completions")) {
      const body = JSON.parse(init.body);
      calls.asked.push(body);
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

const worker = (f, logs = [], timeouts, expectVersion) =>
  createWorker({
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
