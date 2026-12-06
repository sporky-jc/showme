import { describe, expect, it } from "vitest";
import { isFullTick, TICK_MS } from "../reviewer/tick.js";

// The scheduled job runs every 5 minutes; the watch, the sense tagger, the
// hosted model and the old reviewer only every other run, every 10 minutes
// as before (reviewer/tick.ts)
describe("which runs do everything", () => {
  it("is every 5 minutes", () => {
    expect(TICK_MS).toBe(5 * 60 * 1000);
  });

  it("does everything at :00, :10, :20..., only the line at :05, :15...", () => {
    const runs = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => isFullTick(`2026-12-06T05:${String(m).padStart(2, "0")}:00Z`));
    expect(runs).toEqual([true, false, true, false, true, false, true, false, true, false, true, false]);
  });

  it("does everything exactly once every 10 minutes, wherever the schedule starts", () => {
    // Cloud Scheduler may start "every 5 minutes" at any minute
    for (const offsetSec of [0, 60, 150, 179, 240, 299]) {
      const start = Date.parse("2026-12-06T05:00:00Z") + offsetSec * 1000;
      const runs = Array.from({ length: 24 }, (_, i) => isFullTick(new Date(start + i * TICK_MS).toISOString()));
      for (let i = 0; i < runs.length - 1; i++) expect(runs[i]).not.toBe(runs[i + 1]);
    }
  });

  it("goes by the time the run was scheduled for, so a late start doesn't change it", () => {
    // Scheduled for 05:10, started 40 seconds late
    expect(isFullTick("2026-12-06T05:10:00Z", new Date("2026-12-06T05:10:40Z"))).toBe(true);
    expect(isFullTick("2026-12-06T05:15:00Z", new Date("2026-12-06T05:16:59Z"))).toBe(false);
  });

  it("goes by the clock when there's no scheduled time", () => {
    expect(isFullTick(undefined, new Date("2026-12-06T05:20:30Z"))).toBe(true);
    expect(isFullTick("not a time", new Date("2026-12-06T05:25:30Z"))).toBe(false);
  });
});
