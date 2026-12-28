import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { GROUPS, NEW_SKILLS_SET } from "../reviewer/eval/newSkillsSet.js";
import { writingTipFor } from "../reviewer/reviewer.js";
import { checkRules, hasNameDetails } from "../reviewer/rules.js";
import { techniqueFound } from "../reviewer/techniques.js";

const SIZES = { "sound:there": 10, "sound:missing": 10, "alliteration:there": 10, "alliteration:missing": 10, "character:worry": 12, "character:twin": 8, "fresh-sound:there": 10, "fresh-sound:missing": 10, "fresh-alliteration:there": 10, "fresh-alliteration:missing": 10, "round2-sound:there": 15, "round2-sound:missing": 15, "round2-alliteration:there": 15, "round2-alliteration:missing": 15 };
const ASKS = { sound: "onomatopoeia", alliteration: "alliteration", character: "allusion" } as const;
const techniqueOf = new Map(tellList.map(({ tell, technique }) => [tell, technique]));

describe("the new skills' made-up set", () => {
  it.each(GROUPS)("has every %s sentence", (group) => {
    expect(NEW_SKILLS_SET.filter((row) => row.kind === group)).toHaveLength(SIZES[group]);
  });

  it("keeps the first 100 where they were, so older answers still match", () => {
    expect(NEW_SKILLS_SET.findIndex((row) => row.kind.startsWith("fresh-"))).toBe(60);
    expect(NEW_SKILLS_SET.slice(60, 100).every((row) => row.kind.startsWith("fresh-"))).toBe(true);
    expect(NEW_SKILLS_SET.slice(100).every((row) => row.kind.startsWith("round2-"))).toBe(true);
    expect(NEW_SKILLS_SET[48].show).toContain("Belle");
  });

  it("has no sentence twice", () => {
    expect(new Set(NEW_SKILLS_SET.map((row) => row.show)).size).toBe(NEW_SKILLS_SET.length);
  });

  // Each row must get as far as the models with nothing else to stop it, or
  // it would pass or fail for the wrong reason
  it("leaves every sentence to the models", () => {
    const stopped = NEW_SKILLS_SET.map(({ tell, show, kind }) => ({
      show,
      rules: checkRules(tell, show),
      writing: writingTipFor(show),
      name: hasNameDetails(show),
      seen: kind.startsWith("character") ? undefined : techniqueFound(techniqueOf.get(tell)!, show),
    })).filter((row) => row.rules.outcome !== "pass" || row.writing || row.name || row.seen);
    expect(stopped).toEqual([]);
  });

  it("uses a Tell that asks for the skill", () => {
    const wrong = NEW_SKILLS_SET.filter(({ tell, kind }) => techniqueOf.get(tell) !== ASKS[kind.replace(/^(?:fresh|round2)-/, "").split(":")[0] as keyof typeof ASKS]);
    expect(wrong).toEqual([]);
  });
});
