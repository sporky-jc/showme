import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import request from "supertest";
import app from "../app.js";
import { ReviewLine } from "../models/reviewLine.js";
import { keepLine } from "../reviewer/line.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// Stage 3's drills, run in CI instead of by hand (spec/SPEC-line-testing.md):
// the real worker program (worker/main.mjs) against this backend, served
// on a local port, and a fake Ollama the test can stop. Only the safety
// model is "installed", so the worker reads one question per sentence.
// What a drill on the VM shows by hand, these show on every change:
//   1. the worker stopped mid-batch frees its claims, nothing is decided
//      meanwhile, and it carries on once started again;
//   2. Ollama stopped right after an answer blames no sentence and doesn't
//      loop (staging, Dec 1), and the worker carries on once it's back;
//   3. a sentence a teacher decided first is never handed to a model;
//   4. after a restart, both come back by themselves (the setup files).
// Not here: a real reboot, and the real alert email (Google Cloud). Those
// stay a hand check before production. Made-up sentences only.

const KEY = "k".repeat(40);
const WORKER = join(dirname(fileURLToPath(import.meta.url)), "../../worker");
const SAFETY = "llama-guard3:8b";
const waitMs = (ms: number) => new Promise((done) => setTimeout(done, ms));

let backend: Server;
let backendUrl = "";
const running: ChildProcess[] = [];
const servers: Server[] = [];

beforeEach(async () => {
  vi.stubEnv("WORKER_KEY", KEY);
  backend = app.listen(0, "127.0.0.1");
  await new Promise((done) => backend.once("listening", done));
  backendUrl = `http://127.0.0.1:${(backend.address() as AddressInfo).port}`;
});

afterEach(async () => {
  for (const child of running.splice(0)) child.kill("SIGKILL");
  for (const server of servers.splice(0)) server.closeAllConnections?.(), server.close();
  await new Promise((done) => backend.close(done));
  vi.unstubAllEnvs();
});

// A fake Ollama: lists the safety model, loads it, and answers each
// question by `reply` ("drop" stops the whole server mid-answer, as
// `docker stop ollama` does)
type Reply = (n: number) => string | "drop" | Promise<string>;
const startOllama = async (reply: Reply, port = 0) => {
  const asked: string[] = [];
  const sockets = new Set<Socket>();
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", async () => {
      const json = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
      if (req.url === "/api/tags") return json(200, { models: [{ name: SAFETY, digest: "a".repeat(64) }] });
      if (req.url === "/api/generate") return json(200, { done: true });
      if (req.url === "/v1/chat/completions") {
        asked.push(body);
        const said = await reply(asked.length);
        if (said === "drop") {
          for (const socket of sockets) socket.destroy();
          server.close();
          return;
        }
        return json(200, { choices: [{ message: { content: said } }] });
      }
      json(404, {});
    });
  });
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  server.listen(port, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  servers.push(server);
  return { server, asked, port: (server.address() as AddressInfo).port };
};

// The real worker program, as systemd starts it on the VM
const startWorker = (ollamaPort: number) => {
  const dir = mkdtempSync(join(tmpdir(), "drill-"));
  const keyFile = join(dir, "key");
  writeFileSync(keyFile, KEY);
  const child = spawn(process.execPath, ["main.mjs"], {
    cwd: WORKER,
    env: {
      PATH: process.env.PATH,
      WORKER_KEY_FILE: keyFile,
      BACKEND_URL: backendUrl,
      OLLAMA_URL: `http://127.0.0.1:${ollamaPort}`,
      WORKER_NAME: "vm",
      SAFETY_MODEL: SAFETY,
      FIRST_MODEL: "not-installed-a",
      SECOND_MODEL: "not-installed-b",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  running.push(child);
  const logs: Record<string, unknown>[] = [];
  let rest = "";
  child.stdout!.on("data", (chunk) => {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) logs.push(JSON.parse(line));
  });
  const exited = new Promise<number | null>((done) => child.once("exit", (code) => done(code)));
  return { child, logs, exited };
};

const until = async (what: string, check: () => boolean | Promise<boolean>, ms = 20_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await check()) return;
    await waitMs(100);
  }
  throw new Error(`timed out waiting for: ${what}`);
};

// Sentences waiting in line for the safety model
const inLine = async (shows: string[]) => {
  const n = Math.random().toString(36).slice(2);
  const student = await createUser({ id: `google-${n}`, email: `${n}@example.com` });
  const sentences = [];
  for (const [i, show] of shows.entries()) sentences.push(await createSentence(student, { title: `day${i + 1}`, show }));
  await keepLine();
  return sentences;
};
const safetyAnswers = async () =>
  (await ReviewLine.find({ state: { $ne: "replaced" } }).lean()).reduce((sum, line) => sum + line.answers.filter((a) => a.reader === "safety").length, 0);
const failedTries = async () =>
  (await ReviewLine.find().lean()).reduce((sum, line) => sum + (line.failedTries?.safety ?? 0), 0);
const claimedByWorker = async () => ReviewLine.countDocuments({ "claims.safety.worker": "vm" });

describe("Stage 3's drills, with the real worker", () => {
  it("1. the worker stopped mid-batch frees its claims, decides nothing, and carries on once started again", async () => {
    await inLine(["Frost bit my fingers.", "My breath puffed out like a cloud.", "The grass crunched under my boots."]);
    const ollama = await startOllama(async () => (await waitMs(600), "safe"));
    const first = startWorker(ollama.port);
    await until("one answer posted", () => first.logs.some((l) => l.event === "posted"));

    first.child.kill("SIGTERM");
    expect(await first.exited).toBe(0);
    expect(first.logs.map((l) => l.event)).toEqual(expect.arrayContaining(["stopping", "released", "stopped"]));
    expect(await claimedByWorker()).toBe(0);
    // Nothing decided while it was off
    await keepLine();
    expect(await ReviewLine.countDocuments({ state: "decided" })).toBe(0);

    const again = startWorker(ollama.port);
    await until("all three read", async () => (await safetyAnswers()) === 3);
    expect(await failedTries()).toBe(0);
    expect(again.logs.some((l) => l.event === "posted")).toBe(true);
  }, 60_000);

  it("2. Ollama stopped right after an answer: no sentence is blamed, nothing loops, and it carries on once Ollama is back", async () => {
    await inLine(["Frost bit my fingers.", "My breath puffed out like a cloud.", "The grass crunched under my boots.", "Icicles hung like teeth."]);
    const ollama = await startOllama((n) => (n === 1 ? "safe" : "drop"));
    const worker = startWorker(ollama.port);
    await until("the worker sees Ollama gone", () => worker.logs.some((l) => l.event === "model-missing"));

    const posted = worker.logs.filter((l) => l.event === "posted");
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ failed: false });
    expect(worker.logs.some((l) => l.event === "model-not-answering")).toBe(true);
    expect(await failedTries()).toBe(0);
    // The sentences it held are free again, not left for 15 minutes
    expect(await claimedByWorker()).toBe(0);

    // Ollama back on the same port: the worker carries on by itself (after
    // its 30-second rest)
    await startOllama(() => "safe", ollama.port);
    await until("all four read", async () => (await safetyAnswers()) === 4, 60_000);
    expect(await failedTries()).toBe(0);
  }, 90_000);

  it("3. a sentence a teacher decided first is never handed to a model", async () => {
    const [decided] = await inLine(["Clothes carpeted the floor like a lumpy rug.", "Frost bit my fingers."]);
    const admin = await createAdmin();
    const res = await request(app).patch("/Admin").set("Cookie", sessionCookie(admin)).send({ sentence: asReviewed(decided), status: "approve" });
    expect(res.status).toBe(201);

    const ollama = await startOllama(() => "safe");
    startWorker(ollama.port);
    await until("the other one read", async () => (await safetyAnswers()) === 1);
    expect(ollama.asked.join("\n")).not.toContain("lumpy rug");
    expect((await ReviewLine.findOne({ sentence: decided._id }).lean())?.state).toBe("replaced");
  }, 60_000);

  it("4. after a restart, Ollama and the worker both start again by themselves (the setup files say so)", () => {
    const service = readFileSync(join(WORKER, "scribbles-worker.service"), "utf8");
    const readme = readFileSync(join(WORKER, "README.md"), "utf8");
    // The worker: started at boot, after Docker, and again if it stops
    expect(service).toMatch(/^WantedBy=multi-user\.target$/m);
    expect(service).toMatch(/^After=.*docker\.service/m);
    expect(service).toMatch(/^Restart=(on-failure|always)$/m);
    expect(readme).toContain("systemctl enable --now scribbles-worker");
    // Ollama: Docker starts it again unless someone stopped it by hand
    expect(readme).toMatch(/docker run -d --name ollama --restart (unless-stopped|always)/);
  });
});
