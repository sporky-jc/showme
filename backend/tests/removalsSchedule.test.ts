import { beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions/logger";

// The scheduled job (index.ts) and the timed step of "Remove" and "Delete
// my account" (task 18): the step runs on every run whatever the reviewer
// is doing, and neither can stop the other
const calls: string[] = [];
const state = { mode: "off", removals: "fine", tagger: "fine", features: "", tried: false };
vi.mock("../controllers/timedRemovals.js", () => ({
  runRemovals: vi.fn(async () => {
    calls.push("removals");
    if (state.removals === "throws") throw new Error("Brave Otter");
    return {};
  }),
  removalsLogLine: () => (state.removals === "busy" ? { level: "info", message: "Removals: counts" } : undefined),
}));
vi.mock("../backup/nightly.js", () => ({
  backupTick: vi.fn(async () => (calls.push("backup"), { tried: state.tried, entry: state.tried ? { level: "warn", message: "Backup: failed", fields: { backup: "failed" } } : undefined })),
}));
vi.mock("../reviewer/watch.js", () => ({
  watchLine: vi.fn(async () => (calls.push("watch"), {})),
  watchLogEntry: () => ({ level: "info", message: "watch", fields: {} }),
}));
vi.mock("../tagger/settings.js", () => ({ taggerSetup: () => ({}) }));
vi.mock("../models/ownerSettings.js", () => ({ readOwnerSettings: async () => ({ senseTagger: true }) }));
vi.mock("../tagger/queue.js", () => ({
  tagApprovedSentences: vi.fn(async () => {
    calls.push("tagger");
    if (state.tagger === "throws") throw new Error("down");
    return { tagged: 0, unreadable: 0, gaveUp: 0 };
  }),
}));
vi.mock("../reviewer/settings.js", () => ({ reviewerSetup: () => ({ mode: state.mode }) }));
vi.mock("../reviewer/line.js", () => ({
  keepLine: vi.fn(async () => (calls.push("line"), { entered: 0, stepped: 0, settled: {} })),
}));
vi.mock("../reviewer/hosted.js", () => ({
  askHosted: vi.fn(async () => (calls.push("hosted"), { asked: 0, saved: 0, held: 0, hidden: 0 })),
  lineTestAccount: () => null,
}));
vi.mock("../reviewer/queue.js", () => ({
  RUN_DEADLINE_MS: 240_000,
  reviewWaitingSentences: vi.fn(async () => (calls.push("old reviewer"), { reviewed: 0, stopped: "paused" })),
}));

vi.spyOn(logger, "error").mockImplementation(() => {});
const info = vi.spyOn(logger, "info").mockImplementation(() => {});
const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
const { reviewer } = await import("../index.js");

const runAt = (scheduleTime: string) => reviewer.run({ scheduleTime, jobName: "reviewer" } as Parameters<typeof reviewer.run>[0]);
const FULL = "2026-12-06T05:10:00Z";
const HALF = "2026-12-06T05:15:00Z";

describe("the timed step in the scheduled job", () => {
  beforeEach(() => {
    calls.length = 0;
    info.mockClear();
    warn.mockClear();
    Object.assign(state, { mode: "off", removals: "fine", tagger: "fine", tried: false });
    vi.stubEnv("WORKER_KEY", "test");
    vi.stubEnv("FEATURES", "");
  });

  it("runs on both kinds of run with the reviewer off and the family feature off", async () => {
    await runAt(FULL);
    await runAt(HALF);
    expect(calls).toEqual(["removals", "backup", "tagger", "removals"]);
  });

  it("runs with the reviewer on, before the reviewing", async () => {
    state.mode = "suggest";
    await runAt(HALF);
    expect(calls).toEqual(["removals", "line"]);
  });

  it("still runs when the reviewing then fails", async () => {
    state.tagger = "throws";
    await expect(runAt(FULL)).rejects.toThrow("down");
    expect(calls).toEqual(["removals", "backup", "tagger"]);
  });

  it("a fault in it never stops the reviewing, and its words aren't logged", async () => {
    state.mode = "suggest";
    state.removals = "throws";
    await runAt(FULL);
    expect(calls).toEqual(["watch", "removals", "backup", "tagger", "line", "old reviewer"]);
    expect(warn).toHaveBeenCalledWith("Removals: the timed step couldn't run");
    expect(JSON.stringify([...warn.mock.calls, ...info.mock.calls])).not.toContain("Otter");
  });

  it("logs its one line of counts only when there is one", async () => {
    await runAt(HALF);
    expect(info).not.toHaveBeenCalled();
    state.removals = "busy";
    await runAt(HALF);
    expect(info).toHaveBeenCalledWith("Removals: counts");
  });

  // A copy can take 2 of the run's 5 minutes (backup/nightly.ts)
  it("a run that tries the nightly copy moves the line, and leaves the slow steps to the next full run", async () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "a");
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "t");
    state.mode = "suggest";
    state.tried = true;
    await runAt(FULL);
    expect(calls).toEqual(["watch", "removals", "backup", "line"]);
    expect(warn).toHaveBeenCalledWith("Backup: failed", { backup: "failed" });
    calls.length = 0;
    state.tried = false;
    await runAt(FULL);
    expect(calls).toEqual(["watch", "removals", "backup", "tagger", "line", "hosted", "old reviewer"]);
  });
});
