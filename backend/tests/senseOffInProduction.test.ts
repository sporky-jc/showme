// Sense stays off in production (the owner, Dec 17;
// tasks/production-readiness-plan.md, step 1): production's deploy turns on
// no sense feature, gives the tagger no budget and no sense keys, and
// refuses to write a .env that turns sense on.
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const workflow = readFileSync(fileURLToPath(new URL("../../.github/workflows/promote-production.yml", import.meta.url)), "utf8");
// The guard, as written in the step that writes production's .env: from its
// spaces line to the end of its case, nothing of the YAML around it
const guard = workflow.match(/^\s*features_plain=[\s\S]*?^\s*esac$/m)?.[0] ?? "";

const runGuard = (features: string) =>
  spawnSync("bash", ["-c", guard], { env: { PATH: process.env.PATH, FEATURES: features }, encoding: "utf8" });

describe("production's deploy", () => {
  it("turns on no feature, gives the tagger no budget, and passes no sense keys", () => {
    expect(workflow).toMatch(/^\s+FEATURES: ""$/m);
    expect(workflow).toMatch(/^\s+TAGGER_NEURONS_PER_DAY: "0"$/m);
    expect(workflow).not.toContain("CLOUDFLARE_SENSE_");
  });

  it("refuses a .env that turns on a sense feature", () => {
    expect(guard).toMatch(/^\s*features_plain=/);
    expect(guard).not.toContain("${{");
    expect(guard).not.toContain("run:");
    expect(runGuard("").status).toBe(0);
    expect(runGuard("classCodes").status).toBe(0);
    for (const features of ["senseHighlights", "senseCoach", "classCodes,senseCoach", "senseHighlights,classCodes", " senseHighlights", "classCodes, senseCoach"]) {
      const run = runGuard(features);
      expect(run.status, features).not.toBe(0);
      expect(run.stdout, features).toContain("Sense stays off in production");
    }
  });
});
