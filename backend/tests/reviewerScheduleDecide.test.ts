import { beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions/logger";

// The scheduled job (index.ts) in "decide" (tasks/decide-mode-plan.md, PR
// 4), with everything it calls stood in for: the watch, the line and the
// hosted model run as in "suggest"; Scribbles' own decisions are applied
// straight after the line moves; the old reviewer doesn't run.
const calls: string[] = [];
vi.mock("../reviewer/watch.js", () => ({
  watchLine: vi.fn(async () => (calls.push("watch"), {})),
  watchLogEntry: () => ({ level: "info", message: "watch", fields: {} }),
}));
vi.mock("../controllers/timedRemovals.js", () => ({
  runRemovals: vi.fn(async () => (calls.push("removals"), {})),
  removalsLogLine: () => undefined,
}));
vi.mock("../tagger/settings.js", () => ({ taggerSetup: () => null }));
vi.mock("../models/ownerSettings.js", () => ({ readOwnerSettings: async () => ({ senseTagger: false }) }));
vi.mock("../tagger/queue.js", () => ({ tagApprovedSentences: vi.fn() }));
let mode = "decide";
vi.mock("../reviewer/settings.js", () => ({ reviewerSetup: () => ({ mode }) }));
vi.mock("../reviewer/line.js", () => ({
  keepLine: vi.fn(async () => (calls.push("line"), { entered: 0, stepped: 0, settled: {} })),
}));
vi.mock("../reviewer/apply.js", () => ({
  applyLineDecisions: vi.fn(async () => (calls.push("apply"), { approved: 0, sentBack: 0, skipped: {} })),
}));
vi.mock("../reviewer/hosted.js", () => ({
  askHosted: vi.fn(async () => (calls.push("hosted"), { asked: 0, saved: 0, held: 0, hidden: 0 })),
  lineTestAccount: () => null,
}));
vi.mock("../reviewer/queue.js", () => ({
  RUN_DEADLINE_MS: 240_000,
  reviewWaitingSentences: vi.fn(async () => (calls.push("old reviewer"), { reviewed: 0 })),
}));

vi.spyOn(logger, "error").mockImplementation(() => {});
vi.spyOn(logger, "info").mockImplementation(() => {});
const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
const { reviewer } = await import("../index.js");
const { applyLineDecisions } = await import("../reviewer/apply.js");

const runAt = (scheduleTime: string) => reviewer.run({ scheduleTime, jobName: "reviewer" } as Parameters<typeof reviewer.run>[0]);

describe("the scheduled job in decide", () => {
  beforeEach(() => {
    calls.length = 0;
    mode = "decide";
    vi.stubEnv("WORKER_KEY", "test");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "test");
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "test");
  });

  it("at :00, :10...: the watch, the line, Scribbles' decisions, then the hosted model; no old reviewer", async () => {
    await runAt("2026-12-06T05:10:00Z");
    expect(calls).toEqual(["watch", "removals", "line", "apply", "hosted"]);
  });

  it("at :05, :15...: the line and Scribbles' decisions", async () => {
    await runAt("2026-12-06T05:15:00Z");
    expect(calls).toEqual(["removals", "line", "apply"]);
  });

  it("without the worker's key, neither the line nor Scribbles' decisions run", async () => {
    vi.stubEnv("WORKER_KEY", "");
    await runAt("2026-12-06T05:10:00Z");
    expect(calls).toEqual(["removals"]);
  });

  it("never applies anything in suggest", async () => {
    mode = "suggest";
    await runAt("2026-12-06T05:10:00Z");
    expect(calls).toEqual(["watch", "removals", "line", "hosted", "old reviewer"]);
  });

  it("an error applying decisions doesn't stop the hosted model; a warning says so", async () => {
    vi.mocked(applyLineDecisions).mockRejectedValueOnce(new Error("database away"));
    await runAt("2026-12-06T05:10:00Z");
    expect(calls).toEqual(["watch", "removals", "line", "hosted"]);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/Scribbles couldn't apply/), expect.objectContaining({ scribblesApplyStopped: "Error" }));
  });
});
