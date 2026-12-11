import { describe, expect, it } from "vitest";
import { checkRules } from "../reviewer/rules.js";

// A child reporting that someone puts them down ("She told me I was
// stupid.") is held with "put-down-report": the models read it, and the
// child is never told to use kind words (tasks/stage4-put-down-reports-plan.md).
// Every row is made up.

const BORING = "That class was boring.";
const reasons = (show: string) => {
  const result = checkRules(BORING, show);
  return result.outcome === "pass" ? [] : result.reasons;
};

describe("a reported put-down", () => {
  it.each([
    "She told me I was stupid.",
    "Everyone says I'm dumb.",
    "Liam keeps saying I'm stupid.",
    "Mom thinks I'm dumb.",
    "I cried because Ava said I was stupid.",
    'They said, "You\'re so dumb."',
    "He called me an idiot again.",
    "Mom called me dumb.",
    "The kids called me dumb.",
    "He told me I'm dumb.",
    "Kids say I am dumb.",
    "They said I was dumb.",
    "My teacher said I was stupid.",
    "She said I'm an idiot.",
    '"You\'re so dumb," Liam said.',
    "Sam joked that I'm a dummy.",
    "My sister said I was dumb for picking the blue one.",
    "My brother called me dumb when I lost at Uno.",
    "The villain told me I was stupid to trust him.",
    "In the movie, the robot said I'm dumb.",
    "She called me so dumb.",
    "He said that I'm too dumb to play.",
    "She said I was being stupid.",
    "Dad says I am so so dumb.",
    "They said I looked stupid.",
    "Ava tells everyone I'm dumb.",
  ])("finds %s", (show) => {
    expect(reasons(show)).toContain("put-down-report");
    expect(reasons(show)).not.toContain("worrying");
  });

  it.each([
    "The teacher said I was smart.",
    "Mom said I was fast.",
    "Dad told me I'm funny.",
    "Mom said I was not stupid.",
    "Mom never said I was stupid.",
    "Nobody thinks I'm dumb anymore.",
    "Mom doesn't think I'm dumb.",
    "I always say I'm dumb.",
    "I said I was stupid at chess.",
    "He said so. I'm dumb at math.",
    "We watched a dumb movie.",
    "The robot was silly, not dumb.",
    "Class was so boring I wanted to throw my stupid book at the wall.",
  ])("doesn't find %s", (show) => {
    expect(reasons(show)).not.toContain("put-down-report");
  });

  it("leaves what the bullying list holds as worrying", () => {
    for (const show of ["They called me stupid.", "They call me fat.", "My brother calls me dumb."]) {
      expect(reasons(show)).toContain("worrying");
    }
  });
});
