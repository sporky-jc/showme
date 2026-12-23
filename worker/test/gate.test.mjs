// The gate in front of Ollama for staging's worker
// (tasks/claude-ollama-gate-plan.md): only four calls pass, only for the
// three models, one at a time. Against a fake Ollama on a random port.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { createGate } from "../gate.mjs";

const MODELS = ["llama-guard3:8b", "gemma4:e4b", "qwen3.5:9b"];
const later = (ms) => new Promise((done) => setTimeout(done, ms));

// A fake Ollama that records what reaches it. A body of {"slow":true}
// holds its answer until release() is called.
const fakeOllama = () => {
  const seen = [];
  let hold = null;
  let given = null;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      const answer = () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.write('{"part":1,');
        setTimeout(() => res.end('"part2":2}'), 5);
      };
      if (body.includes('"slow":true')) hold = { answer, res, req };
      else answer();
    });
  });
  return {
    seen,
    release: () => hold?.answer(),
    // Waits for a slow call to reach here, and gives it. The last one stays
    // in `hold` after it ends, so each is given once only.
    nextHeld: async () => {
      for (const until = Date.now() + 3000; !hold || hold === given; await later(5)) assert.ok(Date.now() < until, "no slow call reached Ollama");
      return (given = hold);
    },
    listen: () => new Promise((done) => server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${server.address().port}`))),
    close: () => new Promise((done) => { server.closeAllConnections?.(); server.close(done); }),
  };
};

// One raw HTTP exchange, so tests can send what fetch() won't
const raw = (port, text) =>
  new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1", () => socket.write(text));
    let got = "";
    socket.on("data", (c) => (got += c));
    socket.on("close", () => resolve(got));
    socket.on("error", () => resolve(got));
    setTimeout(() => socket.destroy(), 500);
  });

describe("the gate", () => {
  let ollama;
  let gate;
  let port;
  let url;
  const logs = [];
  before(async () => {
    ollama = fakeOllama();
    const upstream = await ollama.listen();
    gate = createGate({ upstream, models: MODELS, log: (l) => logs.push(l) });
    await new Promise((done) => gate.listen(0, "127.0.0.1", done));
    port = gate.address().port;
    url = `http://127.0.0.1:${port}`;
  });
  after(async () => {
    gate.closeAllConnections?.();
    await new Promise((done) => gate.close(done));
    await ollama.close();
  });
  const reached = () => ollama.seen.length;
  const post = (path, body) => fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });

  it("passes the four calls the worker makes, and their answers whole", async () => {
    const before = reached();
    for (const res of [
      await fetch(url + "/api/tags"),
      await fetch(url + "/api/ps"),
      await post("/api/generate", { model: "gemma4:e4b", prompt: "", keep_alive: "15m" }),
      await post("/v1/chat/completions", { model: "qwen3.5:9b", messages: [{ role: "user", content: "hi" }] }),
    ]) {
      assert.equal(res.status, 200);
      assert.deepEqual(await res.json(), { part: 1, part2: 2 });
    }
    assert.deepEqual(ollama.seen.slice(before).map((s) => `${s.method} ${s.url}`), ["GET /api/tags", "GET /api/ps", "POST /api/generate", "POST /v1/chat/completions"]);
  });

  it("sends on the body it checked, and only its own headers", async () => {
    const before = reached();
    await fetch(url + "/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", "x-extra": "1", cookie: "a=b" }, body: '{ "model" : "gemma4:e4b", "messages": [] }' });
    const sent = ollama.seen[before];
    assert.equal(sent.body, JSON.stringify({ model: "gemma4:e4b", messages: [] }));
    assert.equal(sent.headers["x-extra"], undefined);
    assert.equal(sent.headers.cookie, undefined);
  });

  for (const [what, method, path] of [
    ["create", "POST", "/api/create"],
    ["copy", "POST", "/api/copy"],
    ["pull", "POST", "/api/pull"],
    ["push", "POST", "/api/push"],
    ["delete", "DELETE", "/api/delete"],
    ["blobs", "POST", "/api/blobs/sha256:abc"],
    ["show", "POST", "/api/show"],
    ["a capital letter", "GET", "/api/Tags"],
    ["a double slash", "GET", "//api/tags"],
    ["an encoded slash", "GET", "/api%2Ftags"],
    ["dot dot", "GET", "/api/x/../tags"],
    ["a query", "GET", "/api/tags?x=1"],
    ["a trailing slash", "GET", "/api/tags/"],
    ["another method", "POST", "/api/tags"],
    ["chat on Ollama's own path", "POST", "/api/chat"],
  ]) {
    it(`refuses ${what}, and it never reaches Ollama`, async () => {
      const before = reached();
      const got = await raw(port, `${method} ${path} HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`);
      assert.match(got, /^HTTP\/1\.1 403/);
      assert.equal(reached(), before);
    });
  }

  it("refuses a full address in the request line", async () => {
    const before = reached();
    const got = await raw(port, `GET http://127.0.0.1:1/api/tags HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    assert.match(got, /^HTTP\/1\.1 403/);
    assert.equal(reached(), before);
  });

  it("refuses CONNECT and upgrades", async () => {
    const before = reached();
    const connect = await raw(port, `CONNECT 127.0.0.1:1 HTTP/1.1\r\nHost: 127.0.0.1:1\r\n\r\n`);
    assert.doesNotMatch(connect, /^HTTP\/1\.1 200/);
    const upgrade = await raw(port, `GET /api/tags HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
    assert.doesNotMatch(upgrade, /^HTTP\/1\.1 (101|200)/);
    assert.equal(reached(), before);
  });

  for (const [what, body] of [
    ["a model not on its list", { model: "showme-evil", prompt: "" }],
    ["no model", { prompt: "" }],
    ["a second model key in another case", '{"model":"gemma4:e4b","Model":"other"}'],
    ["a model that isn't text", { model: ["gemma4:e4b"] }],
    ["a body that isn't JSON", "not json"],
    ["a body that isn't an object", '"gemma4:e4b"'],
  ]) {
    it(`refuses ${what}`, async () => {
      const before = reached();
      const res = await post("/api/generate", body);
      assert.equal(res.status, 403);
      assert.equal(reached(), before);
    });
  }

  it("refuses a body over 1 MB, whatever length it claims", async () => {
    const before = reached();
    const big = JSON.stringify({ model: "gemma4:e4b", prompt: "x".repeat(1_100_000) });
    const got = await raw(port, `POST /api/generate HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n${big.length.toString(16)}\r\n${big}\r\n0\r\n\r\n`);
    assert.match(got, /^HTTP\/1\.1 403/);
    assert.equal(reached(), before);
  });

  it("a refused call right after an allowed one on the same connection never reaches Ollama", async () => {
    const before = reached();
    const got = await raw(port, `GET /api/tags HTTP/1.1\r\nHost: x\r\n\r\nPOST /api/pull HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}`);
    assert.match(got, /HTTP\/1\.1 200/);
    assert.match(got, /HTTP\/1\.1 (403|429)/);
    assert.deepEqual(ollama.seen.slice(before).map((s) => s.url), ["/api/tags"]);
  });

  it("one call at a time: a second one gets 429 and never reaches Ollama; then the next passes", async () => {
    const before = reached();
    const first = post("/api/generate", { model: "gemma4:e4b", slow: true });
    await ollama.nextHeld();
    const second = await fetch(url + "/api/tags");
    assert.equal(second.status, 429); // after waiting its second
    assert.equal(reached(), before + 1);
    ollama.release();
    assert.equal((await first).status, 200);
    await later(20);
    assert.equal((await fetch(url + "/api/tags")).status, 200);
  });

  it("a hang-up stops the call to Ollama, and frees the gate", async () => {
    const controller = new AbortController();
    const call = post("/api/generate", { model: "gemma4:e4b", slow: true });
    await ollama.nextHeld(); // so this one has the gate, and the next one waits
    const abortable = fetch(url + "/api/generate", { method: "POST", body: JSON.stringify({ model: "gemma4:e4b", slow: true }), signal: controller.signal }).catch(() => null);
    void abortable;
    await later(50);
    ollama.release(); // the first one ends; the second now reaches Ollama
    await (await call).text();
    const upstream = (await ollama.nextHeld()).req;
    let closed = false;
    upstream.socket.on("close", () => (closed = true));
    controller.abort();
    await later(100);
    assert.ok(closed);
    assert.equal((await fetch(url + "/api/tags")).status, 200);
  });

  it("a caller that hangs up while waiting doesn't leave the gate busy", async () => {
    const first = post("/api/generate", { model: "gemma4:e4b", slow: true });
    await ollama.nextHeld();
    const socket = net.connect(port, "127.0.0.1", () => socket.write("GET /api/tags HTTP/1.1\r\nHost: x\r\n\r\n"));
    socket.on("error", () => {});
    await later(50);
    socket.destroy();
    await later(20);
    ollama.release();
    await (await first).text();
    await later(50);
    assert.equal((await fetch(url + "/api/tags")).status, 200);
  });

  it("a hang-up while the body is still arriving doesn't stop the gate", async () => {
    const socket = net.connect(port, "127.0.0.1", () => socket.write("POST /api/generate HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{\"model\":"));
    socket.on("error", () => {});
    await later(50);
    socket.destroy();
    await later(50);
    assert.equal((await fetch(url + "/api/tags")).status, 200);
  });

  for (const [what, keep] of [["forever", -1], ["a day", "24h"], ["a number", 99999], ["16 minutes", "16m"]]) {
    it(`refuses keep_alive of ${what}`, async () => {
      const before = reached();
      assert.equal((await post("/api/generate", { model: "gemma4:e4b", prompt: "", keep_alive: keep })).status, 403);
      assert.equal(reached(), before);
    });
  }

  for (const [what, body] of [
    ["capitals", '{"model":"gemma4:e4b","KEEP_ALIVE":0}'],
    ["mixed case", '{"model":"gemma4:e4b","Keep_Alive":"-1"}'],
    ["two of them", '{"model":"gemma4:e4b","keep_alive":"15m","Keep_Alive":0}'],
  ]) {
    it(`refuses an odd keep_alive in ${what}`, async () => {
      const before = reached();
      assert.equal((await post("/api/generate", body)).status, 403);
      assert.equal(reached(), before);
    });
  }

  it("allows the worker's own keep_alive", async () => {
    assert.equal((await post("/api/generate", { model: "gemma4:e4b", prompt: "", keep_alive: "15m" })).status, 200);
  });

  it("logs only the method, a known path or 'other', and the outcome: never a body", async () => {
    await post("/api/generate", { model: "showme-evil", prompt: "my secret words" });
    await raw(port, `GET /my-secret-path HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    const text = JSON.stringify(logs);
    assert.doesNotMatch(text, /secret/);
    for (const l of logs) assert.deepEqual(Object.keys(l).sort(), ["event", "method", "path", "why"].filter((k) => k in l).sort());
    assert.ok(logs.some((l) => l.event === "gate-refused" && l.path === "other"));
  });
});
