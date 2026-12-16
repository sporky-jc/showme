import { beforeEach, describe, expect, it, vi } from "vitest";
import { logger } from "firebase-functions/logger";

// The scheduled job (index.ts) with everything it calls stood in for: on
// the runs at :05, :15... only the review line moves; the watch, the sense
// tagger, the hosted model and the old reviewer wait for the next run, as
// every 10 minutes before (reviewer/tick.ts)
const calls: string[] = [];
vi.mock("../reviewer/watch.js", () => ({
  watchLine: vi.fn(async () => (calls.push("watch"), {})),
  watchLogEntry: () => ({ level: "info", message: "watch", fields: {} }),
}));
// "Remove" and "Delete my account" that are due (task 18): on every run
vi.mock("../controllers/timedRemovals.js", () => ({
  runRemovals: vi.fn(async () => (calls.push("removals"), {})),
  removalsLogLine: () => undefined,
}));
vi.mock("../tagger/settings.js", () => ({ taggerSetup: () => ({}) }));
vi.mock("../models/ownerSettings.js", () => ({ readOwnerSettings: async () => ({ senseTagger: true }) }));
vi.mock("../tagger/queue.js", () => ({
  tagApprovedSentences: vi.fn(async () => (calls.push("tagger"), { tagged: 0, unreadable: 0, gaveUp: 0 })),
}));
vi.mock("../reviewer/settings.js", () => ({ reviewerSetup: () => ({ mode: "suggest" }) }));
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
vi.spyOn(logger, "info").mockImplementation(() => {});
const warn = vi.spyOn(logger, "warn").mockImplementation(() => {});
const { reviewer } = await import("../index.js");
const { keepLine } = await import("../reviewer/line.js");

const runAt = (scheduleTime: string) => reviewer.run({ scheduleTime, jobName: "reviewer" } as Parameters<typeof reviewer.run>[0]);

describe("the scheduled job, every 5 minutes", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.stubEnv("WORKER_KEY", "test");
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "test");
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "test");
  });

  it("does everything, in the same order as before, at :00, :10, :20...", async () => {
    await runAt("2026-12-06T05:10:00Z");
    expect(calls).toEqual(["watch", "removals", "tagger", "line", "hosted", "old reviewer"]);
  });

  it("only moves the review line at :05, :15, :25...", async () => {
    await runAt("2026-12-06T05:15:00Z");
    expect(calls).toEqual(["removals", "line"]);
  });

  it("asks the hosted model, the watch and the tagger once in 10 minutes, as before", async () => {
    for (const m of ["00", "05", "10", "15", "20", "25"]) await runAt(`2026-12-06T05:${m}:00Z`);
    expect(calls.filter((c) => c === "line")).toHaveLength(6);
    expect(calls.filter((c) => c === "removals")).toHaveLength(6);
    for (const part of ["watch", "tagger", "hosted", "old reviewer"]) expect(calls.filter((c) => c === part)).toHaveLength(3);
  });

  it("warns when the line couldn't step some versions, and the rest of the run still goes on", async () => {
    vi.mocked(keepLine).mockImplementationOnce(async () => (calls.push("line"), { entered: 1, stepped: 3, settled: { teacher: 1 }, failed: 2 }));
    await runAt("2026-12-06T05:10:00Z");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("2 couldn't be looked at"), { reviewLineFailed: 2 });
    expect(calls).toEqual(["watch", "removals", "tagger", "line", "hosted", "old reviewer"]);
  });
});
