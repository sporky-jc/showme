import { describe, expect, it } from "vitest";
import {
  SENSE_KEYS,
  SENSE_TIPS,
  leastUsedSense,
  repeatedTellWord,
  senseCounts,
  sensePieces,
  senseWords,
  wordsOf,
} from "./senses";
import type { SenseKey, SenseTag } from "./senses";

describe("senseWords", () => {
  it("finds the word that uses each sense", () => {
    expect(senseWords("His tail thumped the floor like a drum and he licked my salty cheek.")).toEqual({
      see: null,
      hear: "thumped",
      feel: "licked",
      smell: null,
      taste: "salty",
    });
  });

  it("matches whole words only, so telling words don't count as senses", () => {
    // "red" in tired and bored, "fur" in furious, "see" in seemed
    expect(senseWords("He was tired and bored and seemed furious today")).toEqual({
      see: null,
      hear: null,
      feel: null,
      smell: null,
      taste: null,
    });
  });

  it("counts every form of a word family", () => {
    const found = senseWords("Sparkly snow crackled while a puppy nuzzled my sniffly nose");
    expect(found.see).toBe("sparkly");
    expect(found.hear).toBe("crackled");
    expect(found.feel).toBe("nuzzled");
    expect(found.smell).toBe("sniffly");
  });

  it("hears crunching boots, and tastes crunchy food", () => {
    expect(senseWords("Snow crunched under my boots").hear).toBe("crunched");
    expect(senseWords("Snow crunched under my boots").taste).toBeNull();
    expect(senseWords("The crunchy toast").taste).toBe("crunchy");
  });

  it("ignores capitals and curly apostrophes", () => {
    expect(senseWords("BRIGHT lights! I couldn’t hear a thing").see).toBe("bright");
    expect(wordsOf("couldn’t")).toEqual(["couldn't"]);
  });

  it("finds nothing in an empty sentence", () => {
    expect(Object.values(senseWords("   "))).toEqual([null, null, null, null, null]);
  });
});

describe("repeatedTellWord", () => {
  it("finds the telling word copied from the Tell", () => {
    expect(repeatedTellWord("The dog was so happy", "The dog was happy.")).toBe("happy");
    expect(repeatedTellWord("My hands were COLD and red", "It is cold outside.")).toBe("cold");
  });

  it("is null when the Show sentence shows instead", () => {
    expect(repeatedTellWord("His tail thumped like a drum", "The dog was happy.")).toBeNull();
  });

  it("only counts telling words that are in this Tell", () => {
    // "happy" tells, but this Tell is about the cold
    expect(repeatedTellWord("I was happy to get inside", "It is cold outside.")).toBeNull();
  });

  it("ignores the Tell's ordinary words", () => {
    expect(repeatedTellWord("The dog ran", "The dog was happy.")).toBeNull();
  });
});

describe("senseCounts", () => {
  it("counts the sentences that use each sense, once per sentence", () => {
    expect(
      senseCounts([
        "His tail thumped and thumped like a drum",
        "Bright snow crunched and squeaked under my boots",
        "The dog was happy",
      ])
    ).toEqual({ see: 1, hear: 2, feel: 0, smell: 0, taste: 0 });
  });

  it("is all zeros with no sentences", () => {
    expect(senseCounts([])).toEqual({ see: 0, hear: 0, feel: 0, smell: 0, taste: 0 });
  });
});

describe("leastUsedSense", () => {
  it("picks the sense used least", () => {
    expect(leastUsedSense({ see: 3, hear: 2, feel: 4, smell: 1, taste: 2 })).toBe("smell");
  });

  it("breaks a tie with the earlier sense", () => {
    expect(leastUsedSense({ see: 2, hear: 0, feel: 1, smell: 0, taste: 0 })).toBe("hear");
    expect(leastUsedSense({ see: 0, hear: 0, feel: 0, smell: 0, taste: 0 })).toBe("see");
  });
});

describe("SENSE_TIPS", () => {
  it("has questions for every sense", () => {
    for (const sense of SENSE_KEYS) expect(SENSE_TIPS[sense].length).toBeGreaterThan(0);
  });
});

describe("sensePieces", () => {
  it("splits a sentence into its words, marking each one that uses a sense", () => {
    expect(sensePieces("Frost crunched under my boots, and my ears were cold.")).toEqual([
      { text: "Frost ", sense: null },
      { text: "crunched", sense: "hear" },
      { text: " under my boots, and my ears were ", sense: null },
      { text: "cold", sense: "feel" },
      { text: ".", sense: null },
    ]);
  });

  it("keeps every character, so the pieces read as the whole sentence", () => {
    const sentence = "The kitchen’s garlic smell made my mouth water!";
    expect(sensePieces(sentence).map((piece) => piece.text).join("")).toBe(sentence);
  });

  it("is one plain piece when no word uses a sense", () => {
    expect(sensePieces("Show 1")).toEqual([{ text: "Show 1", sense: null }]);
  });

  it("is nothing for an empty sentence", () => {
    expect(sensePieces("")).toEqual([]);
  });
});

// The gallery's sense finder shows a card when any of its words uses the
// pressed sense. A word on two senses' lists ("lick": feel and taste) must
// then light in the pressed one, or the card has nothing lit in it.
describe("sensePieces with a sense pressed", () => {
  const CONE = "My cone melted faster than I could lick it, and my hands got sticky.";
  const lit = (text: string, pressed?: SenseKey, tags?: SenseTag[]) =>
    sensePieces(text, tags, pressed).filter((piece) => piece.sense).map((piece) => [piece.text, piece.sense]);

  it("lights a word in the pressed sense when it uses that sense too", () => {
    expect(lit(CONE)).toEqual([["lick", "feel"], ["sticky", "feel"]]);
    expect(lit(CONE, "feel")).toEqual([["lick", "feel"], ["sticky", "feel"]]);
    expect(lit(CONE, "taste")).toEqual([["lick", "taste"], ["sticky", "feel"]]);
  });

  it("leaves a word that doesn't use the pressed sense in its own", () => {
    expect(lit(CONE, "hear")).toEqual(lit(CONE));
    expect(lit("Frost crunched under my boots, and my ears were cold.", "taste")).toEqual([
      ["crunched", "hear"],
      ["cold", "feel"],
    ]);
  });

  it("keeps a tagged word in its tagged sense, whatever is pressed", () => {
    const tags = [{ word: "sweet", sense: "smell" as const }];
    expect(lit("The roses were sweet.", "taste", tags)).toEqual([["sweet", "smell"]]);
    expect(lit("One lick was enough.", "taste", [{ word: "lick", sense: "feel" as const }])).toEqual([["lick", "feel"]]);
  });

  it("changes nothing when no sense is pressed", () => {
    const tags = [{ word: "sweet", sense: "smell" as const }];
    for (const text of [CONE, "The roses were sweet.", "Frost crunched under my boots.", "Show 1", ""]) {
      expect(sensePieces(text, tags, null)).toEqual(sensePieces(text, tags));
      expect(sensePieces(text, undefined, undefined)).toEqual(sensePieces(text));
    }
  });

  it("still reads as the whole sentence", () => {
    expect(sensePieces(CONE, undefined, "taste").map((piece) => piece.text).join("")).toBe(CONE);
  });

  it("lights a word of the pressed sense in every sentence that sense finds", () => {
    const sentences = [CONE, "My dog gave me a big lick.", "The soup smelled of garlic.", "Rain drummed on the cold roof.", "A sour lemon made me squint."];
    for (const sense of SENSE_KEYS)
      for (const text of sentences)
        if (senseWords(text)[sense]) expect(sensePieces(text, undefined, sense).some((piece) => piece.sense === sense)).toBe(true);
    // With the sense tagger's words, too
    const tags = [{ word: "wailed", sense: "hear" as const }, { word: "sweet", sense: "smell" as const }];
    const tagged = "Wind wailed, and one lick of the sweet cone was enough.";
    for (const sense of SENSE_KEYS)
      if (senseWords(tagged, tags)[sense]) expect(sensePieces(tagged, tags, sense).some((piece) => piece.sense === sense)).toBe(true);
  });
});

describe("sense tags from the sense tagger", () => {
  const tags = [
    { word: "wailed", sense: "hear" as const },
    { word: "sweet", sense: "smell" as const },
  ];

  it("lights a tagged word the list doesn't know, and puts its tagged sense first", () => {
    const show = "Wind wailed, and the roses smelled sweet.";
    expect(sensePieces(show, tags).filter((piece) => piece.sense).map((piece) => [piece.text, piece.sense])).toEqual([
      ["wailed", "hear"],
      ["smelled", "smell"],
      ["sweet", "smell"],
    ]);
    // Without tags, the list alone: "sweet" is a taste, "wailed" isn't known
    expect(sensePieces(show).filter((piece) => piece.sense).map((piece) => [piece.text, piece.sense])).toEqual([
      ["smelled", "smell"],
      ["sweet", "taste"],
    ]);
  });

  it("counts a tagged word for its tagged sense only", () => {
    const found = senseWords("Wind wailed and the cake was sweet.", tags);
    expect(found.hear).toBe("wailed");
    expect(found.smell).toBe("sweet");
    expect(found.taste).toBeNull();
  });

  it("reads tags whatever their case or apostrophes", () => {
    expect(senseWords("It WAILED.", [{ word: "Wailed", sense: "hear" }]).hear).toBe("wailed");
  });
});
