import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// .github/scripts/quiet-hours.sh: what the pull request preview workflow asks
// before it tells QA Wolf (CLAUDE.md: no QA Wolf pull request runs on
// weekdays from 8:30am to 5:30pm Pacific)
const script = fileURLToPath(new URL("../../.github/scripts/quiet-hours.sh", import.meta.url));
const at = (iso: string) =>
  execFileSync("bash", [script], { env: { ...process.env, NOW: String(Date.parse(iso) / 1000) }, encoding: "utf8" }).trim();

describe("quiet hours", () => {
  it.each([
    // Winter (PST, UTC-8): Tuesday 8 December 2026
    ["2026-12-08T16:29:00Z", "open", "8:29am on a weekday"],
    ["2026-12-08T16:30:00Z", "quiet", "8:30am on a weekday"],
    ["2026-12-08T20:00:00Z", "quiet", "noon on a weekday"],
    ["2026-12-09T01:29:00Z", "quiet", "5:29pm on a weekday"],
    ["2026-12-09T01:30:00Z", "open", "5:30pm on a weekday"],
    // Friday evening in Pacific time is already Saturday in UTC
    ["2026-12-12T00:00:00Z", "quiet", "4pm on a Friday"],
    ["2026-12-12T02:00:00Z", "open", "6pm on a Friday"],
    ["2026-12-12T20:00:00Z", "open", "noon on a Saturday"],
    ["2026-12-13T20:00:00Z", "open", "noon on a Sunday"],
    // Monday morning in UTC is still Sunday night in Pacific time
    ["2026-12-14T07:00:00Z", "open", "11pm on a Sunday"],
    // Summer (PDT, UTC-7): Wednesday 15 July 2026
    ["2026-07-15T15:29:00Z", "open", "8:29am in summer"],
    ["2026-07-15T15:30:00Z", "quiet", "8:30am in summer"],
    ["2026-07-16T00:29:00Z", "quiet", "5:29pm in summer"],
    ["2026-07-16T00:30:00Z", "open", "5:30pm in summer"],
  ])("%s is %s (%s)", (iso, answer) => {
    expect(at(iso)).toBe(answer);
  });
});
