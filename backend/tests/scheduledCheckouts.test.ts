import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Hand-run and scheduled workflows whose later steps hold secrets and never run
// git: checkout keeps no token on disk for them to find
// (tasks/scheduled-checkouts-no-persist-credentials-plan.md)
const WORKFLOWS = ["class-week.yml", "scribbles-watch.yml", "shadow-report.yml", "measure-reviewer.yml", "seed-staging.yml", "refresh-qawolf-test-pass.yml"];
// How many checkouts in each file fetch only the scripts (none elsewhere)
const SPARSE: Record<string, number> = { "refresh-qawolf-test-pass.yml": 1 };

describe("hand-run and scheduled checkouts that keep no token", () => {
  for (const file of WORKFLOWS) {
    it(`${file}: every checkout keeps no token`, () => {
      const text = readFileSync(fileURLToPath(new URL(`../../.github/workflows/${file}`, import.meta.url)), "utf8");
      // Split at every step ("- name:" or not), so one step's lines never count for another
      const checkouts = text.split(/^ {6}- /m).filter((step) => /^ {8}uses: actions\/checkout@/m.test(step));
      // Every checkout line in the file is a named step this test sees (an
      // unnamed "- uses:" checkout isn't matched above, so the counts differ)
      const lines = text.split("\n").filter((line) => !line.trimStart().startsWith("#") && line.includes("actions/checkout@"));
      expect(checkouts.length).toBeGreaterThan(0);
      expect(checkouts.length).toBe(lines.length);
      for (const checkout of checkouts) {
        expect(checkout).toMatch(/^ {8}uses: actions\/checkout@v7$/m);
        expect(checkout).toMatch(/^ {8}with:$/m);
        expect(checkout).toMatch(/^ {10}persist-credentials: false$/m);
      }
      const sparse = checkouts.filter((step) => /^ {10}sparse-checkout: \.github\/scripts$/m.test(step));
      expect(sparse.length).toBe(SPARSE[file] ?? 0);
    });
  }
});
