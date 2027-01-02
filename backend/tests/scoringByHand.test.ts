// The long AI runs start only by hand: on a private repository each one costs
// money (tasks/go-private-prep-plan.md)
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

describe("the long AI runs", () => {
  for (const file of ["score-decider.yml", "measure-small-models.yml"]) {
    it(`${file} starts only by hand`, () => {
      const text = readFileSync(fileURLToPath(new URL(`../../.github/workflows/${file}`, import.meta.url)), "utf8");
      const on = text.split(/^on:\n/m)[1].split(/^\w/m)[0];
      expect([...on.matchAll(/^ {2}(\w+):/gm)].map((match) => match[1])).toEqual(["workflow_dispatch"]);
    });
  }
});
