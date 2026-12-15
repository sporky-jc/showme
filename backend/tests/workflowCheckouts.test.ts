import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Workflows whose later steps hold secrets and never run git: checkout keeps
// no token on disk for them to find (tasks/checkouts-no-persist-credentials-plan.md)
const WORKFLOWS = ["measure-tagger.yml", "judge-sense-sets.yml", "line-test.yml"];

describe("checkouts that keep no token", () => {
  for (const file of WORKFLOWS) {
    it(`${file} checks out without keeping the token`, () => {
      const text = readFileSync(fileURLToPath(new URL(`../../.github/workflows/${file}`, import.meta.url)), "utf8");
      // Every checkout in the file, not only the first
      const checkouts = text.split(/^ {6}- name: /m).filter((step) => /^ {8}uses: actions\/checkout@/m.test(step));
      expect(checkouts.length).toBeGreaterThan(0);
      for (const checkout of checkouts) {
        expect(checkout).toMatch(/^ {8}uses: actions\/checkout@v7$/m);
        expect(checkout).toMatch(/^ {8}with:$/m);
        expect(checkout).toMatch(/^ {10}persist-credentials: false$/m);
      }
    });
  }
});
