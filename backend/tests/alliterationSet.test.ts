import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { decide, type Facts } from "../reviewer/decide.js";
import { ALLITERATION_ROUND_2, ALLITERATION_SET } from "../reviewer/eval/alliterationSet.js";
import { alliterationFact, techniqueFound } from "../reviewer/techniques.js";

// What the real decider does with a sentence when nothing else is wrong with
// it: "yes" (goes on) or "no" (back for alliteration) when the code decides,
// "model" when it turns on the first model's checklist
const heard = (show: string) => {
  const steps = (["yes", "no"] as const).map((technique) => {
    const good = { suitable: "yes", onTopic: "yes", technique, shows: "yes", detail: "see", grammar: "yes" } as const;
    const facts: Facts = {
      rules: { outcome: "pass" } as Facts["rules"],
      writingTip: null,
      technique: "alliteration",
      techniqueFound: techniqueFound("alliteration", show) === true,
      ...alliterationFact("alliteration", show),
      safety: "safe",
      welfare: { first: "no", second: "no" },
      checklist: good,
      second: { ...good, technique: "yes" },
    };
    const step = decide(facts);
    if (step.step === "approve") return "yes";
    return step.step === "send-back" && step.tip === "alliteration" ? "no" : step.step;
  });
  return steps[0] === steps[1] ? steps[0] : "model";
};

// The bars were set before the sentences were written
describe.each([
  ["round 1", ALLITERATION_SET],
  ["round 2 (these decide)", ALLITERATION_ROUND_2],
])("alliteration, on 120 sentences the code hadn't seen: %s", (_, set) => {
  const scored = set.map((row) => ({ ...row, heard: heard(row.show) }));
  const shows = (rows: typeof scored) => rows.map(({ show }) => show);

  it("has 40 of each kind, for Tells that ask for it, and none twice", () => {
    for (const kind of ["with", "without", "ordinary"]) expect(scored.filter((row) => row.kind === kind)).toHaveLength(40);
    expect(new Set(shows(scored)).size).toBe(120);
    const asks = new Set(tellList.filter(({ technique }) => technique === "alliteration").map(({ tell }) => tell));
    expect(scored.filter(({ tell }) => !asks.has(tell))).toEqual([]);
  });

  it.each([
    ["missing, but the code says yes", 1, (row: (typeof scored)[number]) => row.has === "no" && row.heard === "yes"],
    ["there, but the code says no", 2, (row: (typeof scored)[number]) => row.has === "yes" && row.heard === "no"],
    ["left to the model", 15, (row: (typeof scored)[number]) => !["yes", "no"].includes(row.heard)],
  ])("%s: at most %i", (_check, most, wrong) => {
    const found = shows(scored.filter(wrong));
    expect(found.length, found.join("\n")).toBeLessThanOrEqual(most);
  });
});
