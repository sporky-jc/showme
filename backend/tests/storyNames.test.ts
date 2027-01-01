import { describe, expect, it } from "vitest";
import { checkRules, hasNameDetails } from "../reviewer/rules.js";
import { STORY_NAMES, STORY_WORDS, storyNameTip } from "../utils/storyNames.js";

const TELL = "My little sister thinks she is a superhero. (Use an Allusion)";
const OTHER = "It is cold outside.";
const tipFor = (show: string) => storyNameTip(TELL, show);

describe("storyNameTip: a well-known character's full name", () => {
  it.each(Object.entries(STORY_NAMES))("%s is stopped today, and %s passes", (full, short) => {
    expect(checkRules(TELL, `She solved it like ${full}.`)).toEqual({ outcome: "hold", reasons: ["personal-details"] });
    expect(checkRules(TELL, `She solved it like ${short}.`)).toEqual({ outcome: "pass" });
    expect(hasNameDetails(`She solved it like ${short}.`)).toBe(false);
    expect(storyNameTip(OTHER, `She solved it like ${full}.`)).toBe(
      `"${full}" looks like a full name. Just write "${short}". Leave out other private things too.`
    );
    // A Tell that gives stories to pick from: never a name that would come back
    const isPick = ["Superman", "Batman", "Spider-Man"].includes(short);
    expect(tipFor(`She solved it like ${full}.`)).toBe(
      `"${full}" looks like a full name. ${isPick ? `Just write "${short}".` : "Use one of these: Wonder Woman, Superman, Spider-Man or Batman."} Leave out other private things too.`
    );
  });

  it.each(Object.keys(STORY_NAMES))("%s with a last name after it could be a real person: today's tip", (full) => {
    for (const last of [" Garcia", " Smith", "-Garcia"]) expect(tipFor(`${full}${last} found the clue.`), last).toBeUndefined();
  });

  it("reads capitals, spaces and \"'s\", and shows the child's own words", () => {
    expect(storyNameTip(OTHER, "SHE IS LIKE SHERLOCK HOLMES!")).toContain('"SHERLOCK HOLMES" looks like a full name. Just write "Sherlock".');
    expect(storyNameTip(OTHER, "She has Sherlock  Holmes's brain.")).toContain('"Sherlock  Holmes" looks like a full name. Just write "Sherlock".');
  });

  it("is there too for a name only the later name check stops", () => {
    expect(checkRules(TELL, "dr bruce wayne solved it.")).toEqual({ outcome: "pass" });
    expect(tipFor("dr bruce wayne solved it.")).toContain('Just write "Batman".');
  });

  it("is about the first of two", () => {
    expect(tipFor("Clark Kent and Bruce Wayne would run from her.")).toContain('Just write "Superman".');
  });

  it.each([
    ["a phone number too", "Call Sherlock Holmes at 555-123-4567."],
    ["an address too", "Sherlock Holmes lives at 42 Maple Street."],
    ["another full name too", "Emma Garcia is like Sherlock Holmes."],
    ["another name written small", "mrs hill is like Sherlock Holmes."],
    ["the child's own name", "My name is Peter Parker."],
    ["something unkind", "Homer Simpson is so fat."],
    ["a worrying sentence", "My uncle touches me like Peter Parker."],
    ["no listed name", "Emma Garcia found the clue."],
    ["a listed name the rules let through", "She was like clark kent today."],
    ["a name joined on in front", "Smith-Peter Parker found the clue."],
  ])("keeps today's tip: %s", (_why, show) => {
    expect(tipFor(show)).toBeUndefined();
  });
});

describe("storyNameTip: a character with no short name that's still known", () => {
  it.each(Object.entries(STORY_WORDS))("%s is still stopped, and the tip's words pass: %s", (full, words) => {
    for (const show of [`She sang like ${full}.`, `${full} ran through the dark forest.`, `It was ${full}'s turn.`]) {
      expect(checkRules(OTHER, show), show).toEqual({ outcome: "hold", reasons: ["personal-details"] });
      expect(storyNameTip(OTHER, show), show).toBe(`"${full}" looks like a full name. Write "${words}" instead. Leave out other private things too.`);
      const next = show.replace(full, words);
      expect(checkRules(OTHER, next), next).toEqual({ outcome: "pass" });
      expect(hasNameDetails(next), next).toBe(false);
    }
    // A Tell that gives stories to pick from: never words that would come back
    expect(tipFor(`She sang like ${full}.`)).toBe(
      `"${full}" looks like a full name. Use one of these: Wonder Woman, Superman, Spider-Man or Batman. Leave out other private things too.`
    );
  });

  it.each(["Snow White ran home.", "Snow White isn't here.", "She sang like Snow White, Mom said.", "Snow White and Robin Hood danced."])(
    "shows with an everyday word next, or none: %s",
    (show) => expect(storyNameTip(OTHER, show)).toContain('Write "the princess from the seven dwarfs story" instead.')
  );

  it.each([
    ["a last name after it", "Snow White Garcia found the clue."],
    ["a last name after the second one", "Robin Hood met Snow White Garcia."],
    ["a last name in capitals", "SNOW WHITE GARCIA FOUND THE CLUE."],
    ["a last name after mixed capitals", "SNOW White Garcia ran home."],
    ["a last name that starts small", "Snow White von Trapp sang."],
    ["another that starts small", "Mary Poppins del Toro sang."],
    ["a last name written small", "Snow White garcia met Robin Hood."],
    ["a last name written small after another character", "Robin Hood met Bruce Wayne garcia."],
    ["a last name after a hidden mark", "Snow White\u200b Garcia ran home."],
    ["another full name", "Emma Garcia is like Snow White."],
    ["a phone number", "Call Snow White at 555-123-4567."],
    ["a worrying sentence", "My dad hits me and I hide like Snow White."],
    ["one the rules let through", "The snow white rabbit hopped away."],
  ])("keeps today's tip: %s", (_why, show) => {
    expect(storyNameTip(OTHER, show)).toBeUndefined();
  });
});

describe("storyNameTip: Christmas Eve reads as a full name", () => {
  const TIP = 'Write "the night before Christmas" instead. Leave out other private things too.';

  it.each([
    "On Christmas Eve we hung our stockings by the fire.",
    "Every CHRISTMAS EVE we bake.",
    "On Christmas Eve I hid in my closet until the yelling stopped.",
  ])("is still stopped, and the tip's words pass: %s", (show) => {
    expect(checkRules(OTHER, show)).toEqual({ outcome: "hold", reasons: ["personal-details"] });
    expect(storyNameTip(OTHER, show)).toBe(TIP);
    expect(checkRules(OTHER, show.replace(/Christmas Eve/i, "the night before Christmas"))).toEqual({ outcome: "pass" });
  });

  it("says the same on a Tell that gives stories to pick from", () => {
    expect(tipFor("On Christmas Eve she flew off the couch.")).toBe(TIP);
  });

  it("isn't lost to \"snow white\" written small, which is no one's name", () => {
    for (const show of ["On Christmas Eve I saw snow white hills.", "Snow white hills glowed on Christmas Eve.", "On Christmas Eve I ironed the iron manhole."]) expect(storyNameTip(OTHER, show), show).toBe(TIP);
    expect(storyNameTip(OTHER, "Like Sherlock Holmes I found snow white prints.")).toContain('Just write "Sherlock".');
  });

  it("is about the first of the two, with a character's name", () => {
    expect(storyNameTip(OTHER, "On Christmas Eve we met Bruce Wayne.")).toBe(TIP);
    expect(storyNameTip(OTHER, "Bruce Wayne came on Christmas Eve.")).toContain('Just write "Batman".');
  });

  it.each([
    ["a last name after it", "We played with Christmas Eve Garcia."],
    ["another full name", "On Christmas Eve Emma Garcia baked with us."],
    ["a phone number", "On Christmas Eve call 555-123-4567."],
    ["a worrying sentence", "On Christmas Eve, my dad hits me."],
    ["one the rules let through", "On christmas eve we hung our stockings."],
    ["all capitals, which the rules let through", "ON CHRISTMAS EVE WE BAKED COOKIES!"],
  ])("keeps today's tip: %s", (_why, show) => {
    expect(storyNameTip(OTHER, show)).toBeUndefined();
  });
});
