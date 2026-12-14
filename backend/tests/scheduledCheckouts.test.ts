import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Hand-run and scheduled workflows whose later steps hold secrets and never run
// git: checkout keeps no token on disk for them to find
// (tasks/scheduled-checkouts-no-persist-credentials-plan.md)
const WORKFLOWS = ["class-week.yml", "scribbles-watch.yml", "shadow-report.yml", "measure-reviewer.yml", "seed-staging.yml", "refresh-qawolf-test-pass.yml"];
// Checkouts that fetch only the scripts must keep doing so
const SPARSE = ["refresh-qawolf-test-pass.yml"];

describe("hand-run and scheduled checkouts that keep no token", () => {
  for (const file of WORKFLOWS) {
    it(`${file}: every checkout keeps no token`, () => {
      const text = readFileSync(fileURLToPath(new URL(`../../.github/workflows/${file}`, import.meta.url)), "utf8");
      const checkouts = text.split(/^ {6}- name: /m).filter((step) => /^ {8}uses: actions\/checkout@/m.test(step));
      // Every checkout line in the file is a named step this test sees
      const lines = text.split("\n").filter((line) => !line.trimStart().startsWith("#") && line.includes("actions/checkout@"));
      expect(checkouts.length).toBeGreaterThan(0);
      expect(checkouts.length).toBe(lines.length);
      for (const checkout of checkouts) {
        expect(checkout).toMatch(/^ {8}uses: actions\/checkout@v7$/m);
        expect(checkout).toMatch(/^ {8}with:$/m);
        expect(checkout).toMatch(/^ {10}persist-credentials: false$/m);
      }
      if (SPARSE.includes(file)) {
        for (const checkout of checkouts.filter((step) => /sparse-checkout/.test(step) || /^Checkout the script/.test(step))) {
          expect(checkout).toMatch(/^ {10}sparse-checkout: \.github\/scripts$/m);
        }
      }
    });
  }
});
