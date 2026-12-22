// The gate in front of Ollama for staging's worker
// (tasks/claude-ollama-gate-plan.md, README.md "The gate"). Staging's
// worker can list the models, load them and ask questions, and nothing
// else: no copying, pulling, creating or deleting models. Production's
// worker doesn't use it.
//
// - Only four calls, matched exactly as sent, to a fixed path from this
//   table (never the incoming path).
// - Only the three models it's set up with, and the body it checked is the
//   one sent on.
// - One call at a time. A call that comes while one is running waits up
//   to a second for it to end (the worker's next call can come just as an
//   answer finishes), then gets 429 ("busy"). No queue builds up.
// - It logs the method, a known path or "other", and the outcome. Never a
//   body.
import http from "node:http";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";

export const ROUTES = {
  "GET /api/tags": "/api/tags",
  "GET /api/ps": "/api/ps",
  "POST /api/generate": "/api/generate",
  "POST /v1/chat/completions": "/v1/chat/completions",
};
export const MAX_BODY = 1_000_000;
export const BUSY_WAIT_MS = 1_000;

export const createGate = ({ upstream, models, log = () => {}, maxBody = MAX_BODY, busyWaitMs = BUSY_WAIT_MS }) => {
  const allowed = new Set(models);
  const base = upstream.replace(/\/+$/, "");
  let busy = false;

  const refuse = (res, status, method, path, why) => {
    log({ event: "gate-refused", method, path, why });
    res.writeHead(status, { "content-type": "application/json", connection: "close" });
    res.end(JSON.stringify({ error: status === 429 ? "busy" : "not allowed" }));
  };

  // The body, counted as it arrives: null if it's over the limit
  const readBody = (req) =>
    new Promise((resolve, reject) => {
      const parts = [];
      let size = 0;
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > maxBody) {
          resolve(null);
          req.removeAllListeners("data");
          req.resume();
          return;
        }
        parts.push(chunk);
      });
      req.on("end", () => resolve(Buffer.concat(parts)));
      req.on("error", reject);
    });

  // The checked body, or the reason it's refused
  const checkBody = (bytes) => {
    let body;
    try {
      body = JSON.parse(bytes.toString("utf8"));
    } catch {
      return { why: "not-json" };
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return { why: "not-json" };
    // Ollama reads keys without minding case, so exactly one may read "model"
    if (Object.keys(body).filter((k) => k.toLowerCase() === "model").length !== 1) return { why: "model" };
    if (typeof body.model !== "string" || !allowed.has(body.model)) return { why: "model" };
    return { body };
  };

  const server = http.createServer(async (req, res) => {
    const method = req.method;
    const path = ROUTES[`${method} ${req.url}`];
    if (!path) return refuse(res, 403, method, "other", "route");
    for (const until = Date.now() + busyWaitMs; busy && Date.now() < until; ) await new Promise((done) => setTimeout(done, 10));
    if (busy) return refuse(res, 429, method, path, "busy");
    busy = true;
    const stop = new AbortController();
    // Staging hung up: stop the call to Ollama too
    res.on("close", () => stop.abort());
    try {
      const bytes = await readBody(req);
      if (bytes === null) return refuse(res, 403, method, path, "too-big");
      let body;
      if (method === "POST") {
        const checked = checkBody(bytes);
        if (!checked.body) return refuse(res, 403, method, path, checked.why);
        body = JSON.stringify(checked.body);
      } else if (bytes.length > 0) {
        return refuse(res, 403, method, path, "body");
      }
      let answer;
      try {
        answer = await fetch(base + path, {
          method,
          headers: body ? { "content-type": "application/json" } : {},
          body,
          redirect: "error",
          signal: stop.signal,
        });
      } catch {
        if (!res.destroyed) refuse(res, 502, method, path, "ollama");
        return;
      }
      log({ event: "gate-passed", method, path });
      res.writeHead(answer.status, { "content-type": answer.headers.get("content-type") || "application/json" });
      if (!answer.body) return res.end();
      await new Promise((done) => {
        const stream = Readable.fromWeb(answer.body);
        stream.on("error", () => {
          res.destroy();
          done();
        });
        stream.on("end", done);
        res.on("close", done);
        stream.pipe(res);
      });
    } finally {
      busy = false;
    }
  });
  // No CONNECT and no upgrades: close them
  server.on("connect", (_req, socket) => socket.destroy());
  server.on("upgrade", (_req, socket) => socket.destroy());
  server.on("clientError", (_error, socket) => socket.destroy());
  return server;
};

// Run as a service (scribbles-ollama-gate.service)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  const host = env.GATE_HOST || "127.0.0.2";
  const port = Number(env.GATE_PORT || 435);
  const upstream = env.OLLAMA_UPSTREAM || "http://127.0.0.1:434";
  const models = (env.GATE_MODELS || "llama-guard3:8b,gemma4:e4b,qwen3.5:9b").split(",").map((m) => m.trim()).filter(Boolean);
  const log = (line) => console.log(JSON.stringify({ at: new Date().toISOString(), ...line }));
  createGate({ upstream, models, log }).listen(port, host, () => log({ event: "gate-started" }));
}
