import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { questionVersion } from "../reviewer/asks.js";

// The two scripts, run for real, so one set's answers are never scored as
// the other's. The model is a pretend one that always says "safe".
// Loading both scripts takes over 5 seconds on a busy machine
vi.setConfig({ testTimeout: 30_000 });
const digest = "a".repeat(64);
let dir: string;
let server: Server;
let said: string[];
let runs = 0;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "answers-"));
  said = [];
  server = createServer((req, res) => {
    req.resume();
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(req.url === "/api/tags" ? { models: [{ name: "m", digest }] } : { choices: [{ message: { content: "safe" } }] }));
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((line) => void said.push(String(line)));
  vi.spyOn(process, "exit").mockImplementation((code) => {
    throw new Error(`exit ${code}`);
  });
  vi.stubEnv("GITHUB_STEP_SUMMARY", "");
  vi.stubEnv("ANSWERS_DIR", dir);
  vi.stubEnv("PART", "1/1");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  server.close();
  rmSync(dir, { recursive: true });
});

const run = (script: "collect-answers" | "score-decider", set: string) => {
  vi.stubEnv("SET", set);
  // A new name each time, so the script runs again
  const path = `../scripts/${script}.ts?run=${++runs}`;
  return import(/* @vite-ignore */ path) as Promise<unknown>;
};

describe("answers to the new skills' set", () => {
  it("are saved with the set's name and the question's version, and scored only as that set", async () => {
    const file = join(dir, "answers-safety-1.json");
    vi.stubEnv("LOCAL_AI_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv("LOCAL_MODEL", "m");
    vi.stubEnv("READER", "safety");
    vi.stubEnv("ANSWERS_FILE", file);
    await run("collect-answers", "new-skills");
    const saved = JSON.parse(readFileSync(file, "utf8"));
    expect(saved).toMatchObject({ set: 100, setName: "new-skills", checklistVersion: questionVersion("checklist") });
    expect(saved.answers).toHaveLength(100);

    await run("score-decider", "new-skills");
    expect(said.join("\n")).toContain("## The new skills");
    await expect(run("score-decider", "")).rejects.toThrow("exit 1");
    expect(said.join("\n")).toContain('is for the "new-skills" set, not "decider"');
  });

  it("are never the decider's own, saved before there were two sets", async () => {
    writeFileSync(join(dir, "answers-safety-1.json"), JSON.stringify({ reader: "safety", model: "m", digest, set: 60, answers: [] }));
    await expect(run("score-decider", "new-skills")).rejects.toThrow("exit 1");
    await run("score-decider", "");
    expect(said.join("\n")).toContain("## Score the decider");
  });

  it("stop at a set nobody knows", async () => {
    await expect(run("score-decider", "nope")).rejects.toThrow("exit 1");
  });
});
