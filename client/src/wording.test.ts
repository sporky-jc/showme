import { describe, expect, it } from "vitest";
import indexHtml from "../index.html?raw";

// What the site says has to be true. There is no class and no personal
// teacher: one reviewer reads every sentence as Scribbles (a Show ME teacher
// today, the AI teacher later). The gallery holds everyone's approved
// sentences. And there is no daily limit: "your next Tell" is just the next
// one. This keeps the old, misleading wording from creeping back into
// anything the site shows.
const MISLEADING = [
  /your teacher/i,
  /class gallery/i,
  /the class made/i,
  /classmate/i,
  /today'?s tell/i,
  /today(&apos;|')s sentence/i,
  /every day brings/i,
  /back to today/i,
  /show and tell/i,
  // Kids get in with their family's code, on a slip: there are no classes
  /your class/i,
  /class code/i,
  // The paper a kid gets in with is their sign-in badge, not a slip
  /\b(your|my|their|a|this|old|print|the) slips?\b/i,
  /\bslips? (for|is ready)\b/i,
];

// American spelling, as the house rules ask (CLAUDE.md). The British forms
// most likely to slip in, each with its endings ("colours", "realised").
// A list, not a rule like "-ise": "promise" and "noise" are fine.
const BRITISH = new RegExp(
  "\\b(" +
    [
      "colour", "favourite", "flavour", "neighbour", "honour", "humour", "behaviour", "rumour",
      "harbour", "labour", "centre", "theatre", "metre", "litre", "fibre", "grey", "practise", "realise",
      "recognise", "organise", "apologise", "memorise", "summarise", "cancelled", "cancelling", "travelled",
      "travelling", "traveller", "programme", "mum", "whilst", "learnt", "spelt", "dreamt", "jewellery",
      "pyjamas", "cosy", "tyre", "catalogue", "defence", "licence",
    ].join("|") +
    ")(s|d|r|rs|ed|ing|ly|ful|less)?\\b",
  "i"
);

// The app's own files, as written, without the tests
const sources = import.meta.glob(["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}", "!./test/**"], {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// Comments are for developers, not visitors; drop them before looking
const withoutComments = (code: string) =>
  code.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

// Sense words are what kids write, and a kid may spell them either way
// ("grey" counts as a See word), and Scribbles' moves read a kid's "mum" as
// "mom": those lists aren't the site's own words
const KIDS_WORDS = /\/(senses|senseWordsAdded|scribbles\/moves)\.ts$/;

describe("the site's wording", () => {
  it("finds the app's files to check", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(20);
  });

  it.each(MISLEADING.map((pattern) => [String(pattern), pattern] as const))(
    "never says %s",
    (_name, pattern) => {
      const found = Object.entries(sources)
        .filter(([, code]) => pattern.test(withoutComments(code)))
        .map(([file]) => file);
      if (pattern.test(indexHtml)) found.push("index.html");
      expect(found).toEqual([]);
    }
  );

  it("knows a British spelling when it sees one, and leaves American ones alone", () => {
    for (const word of ["favourite", "colours", "realised", "grey", "Mum", "travelling"]) expect(word).toMatch(BRITISH);
    for (const word of ["favorite", "colors", "promise", "noise", "center", "gray", "mummy", "traveling"]) {
      expect(word).not.toMatch(BRITISH);
    }
  });

  it("uses American spelling in everything the site shows", () => {
    const found = Object.entries(sources)
      .filter(([file]) => !KIDS_WORDS.test(file))
      .flatMap(([file, code]) => {
        const word = BRITISH.exec(withoutComments(code));
        return word ? [`${file}: ${word[0]}`] : [];
      });
    const inHtml = BRITISH.exec(indexHtml);
    if (inHtml) found.push(`index.html: ${inHtml[0]}`);
    expect(found).toEqual([]);
  });
});
