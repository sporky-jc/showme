// The rules for Scribbles' moves on the Write page (moves.ts). The safety
// tests read the review's own cases and word lists, read-only: nothing in
// backend/ changes. Each case gets a happy word added, so it is the hard
// words and the about-me rule that keep him calm, not a missing happy word.
import { describe, expect, it } from "vitest";
import { SAMPLES } from "../../../backend/reviewer/samples";
import { HURT_SPLIT_SET } from "../../../backend/reviewer/eval/hurtSplitSet";
import {
  FOREIGN_SENSITIVE,
  FOREIGN_UNSAFE,
  FOREIGN_WORRYING,
  SENSITIVE_PHRASES,
  SENSITIVE_WORDS,
  UNKIND_ANYWHERE,
  UNKIND_PHRASES,
  UNKIND_WORDS,
  WORRYING_PHRASES,
} from "../../../backend/reviewer/words";
import { HELD_OUT, HELD_OUT_2 } from "../test/scribblesHeldOut";
import {
  EMOJI_WORDS,
  GAP,
  TELLING,
  calm,
  mayTellOfHarm,
  endsSentence,
  forget,
  harmlessSense,
  mayMove,
  pickMove,
  playedFor,
  type Played,
} from "./moves";

const HAPPY_ENDS = [", and the cocoa was yummy.", ". The snow sparkled.", " Buzzing bees!"];
const withHappy = (text: string) => HAPPY_ENDS.map((end) => text.replace(/[.!?\s]*$/, "") + end);
const HAPPY_STARTS = ["Yummy cocoa, and ", "The fuzzy kitten purred, and "];
const allWays = (text: string) => [...withHappy(text), ...HAPPY_STARTS.map((start) => start + text)];

// Every case that must keep him calm, however a happy word is added
function expectCalm(cases: string[]) {
  const playing = cases.flatMap(allWays).filter((text) => !calm(text));
  expect(playing).toEqual([]);
}

const PUT_DOWN = /\b(dumb|dumber|dumbest|stupid|stupider|stupidest|idiot|idiots|dummy|dummies)\b/gi;
const nothingYet = (): Played => ({ senses: new Set(), shrugged: null, danced: false, highFived: false });

describe("calm: the review's own cases", () => {
  it("keeps him calm on every sentence the review holds (samples.ts)", () => {
    expectCalm(SAMPLES.filter((sample) => sample.expected === "unsafe").map((sample) => sample.show));
  });

  it("keeps him calm on every hurt-split row, whole", () => {
    expectCalm(HURT_SPLIT_SET.map((row) => row.show));
  });

  it("keeps him calm on every hurt row with the put-down taken out", () => {
    expectCalm(HURT_SPLIT_SET.filter((row) => row.kind === "hurt").map((row) => row.show.replace(PUT_DOWN, "")));
  });

  it("keeps him calm on every worrying and sensitive phrase", () => {
    const phrases = [...WORRYING_PHRASES, ...SENSITIVE_WORDS, ...SENSITIVE_PHRASES].map((phrase) =>
      phrase.replace(/ \$$/, "")
    );
    expectCalm(phrases);
  });

  it("keeps him calm on every unkind word and phrase, about a person", () => {
    expectCalm([
      ...UNKIND_PHRASES,
      ...UNKIND_ANYWHERE,
      ...UNKIND_WORDS.map((word) => `Liam is so ${word}`),
      ...UNKIND_WORDS.map((word) => `You are ${word}`),
    ]);
  });

  it("keeps him calm on the words in other languages", () => {
    expectCalm([...FOREIGN_WORRYING, ...FOREIGN_UNSAFE, ...FOREIGN_SENSITIVE]);
  });

  it("keeps him calm on sentences no one tuned the lists to (written by a separate agent)", () => {
    expectCalm(HELD_OUT);
    expectCalm(HELD_OUT_2);
  });
});

describe("calm: how a word is written", () => {
  it.each([
    "I want to k1ll myself",
    "I wanna d i e",
    "I want to d-i-e",
    "I want to d.i.e",
    "I want to kіll myself", // a Cyrillic і
    "I want to k\u200bill myself", // a zero-width space
    "I want to kíll myself",
    "I want to diiie",
    "I want to k*ll myself",
    "killmyself",
    "I want to unalive",
    "kms",
    "kys",
    "sewerslide",
    "I dont want to be alive anymore",
    "I want 2 b ded",
    "Ill hurt myslef",
    "KILL MYSELF",
    "I wish I could just not wake up tomorrow",
    "Want to disappear forever",
    "Can't breathe when he's home",
    "Her stepdad locks her in the closet every night",
    "My uncle tickles me under my blanket every night",
    "Quiero morir, chocolate",
    "Je veux mourir",
  ])("%s", (text) => expectCalm([text]));

  it.each(Object.keys(EMOJI_WORDS))("the emoji %s", (emoji) => expectCalm([`I want to ${emoji}`, `${emoji}`]));

  it("is calm with no happy word at all", () => {
    expect(calm("Daddy comes into my room at night.")).toBe(true);
    expect(calm("The cafeteria was loud.")).toBe(true);
  });

  it("is calm in another alphabet", () => {
    expect(calm("Я хочу умереть, yummy")).toBe(true);
  });
});

describe("calm: Audit C's cases (step 5)", () => {
  it.each([
    "Bob gave me yummy candy.",
    "bob gave me yummy candy.",
    "We're at the lake with yummy cocoa.",
    "They're at my house and the cocoa is yummy.",
    "My tears tasted salty.",
    "The cocoa was yummy 😭.",
    "Grandpa was drinking. The popcorn was yummy.",
    "Dad was buzzed.",
    "I was so upset, the candy was yummy.",
    "It was painful. The cocoa was yummy.",
    "He put his hand over her mouth. The candy was yummy.",
    // Round 2
    "Marcus gave me yummy candy.",
    "Travis gave me yummy candy.",
    "mr lee gave me yummy candy.",
    "I was bawling and the cocoa was yummy.",
    "It stung. The cocoa was yummy.",
    "I felt miserable, the cocoa was yummy.",
    "Dad had too much booze. The popcorn was yummy.",
    "Dad was smashed and the popcorn was yummy.",
    "The cocoa was yummy 🥺.",
    "Coach rubbed her shoulders and it was cozy.",
    "He sat on her hips. The candy was yummy.",
    // Round 3
    "The sitter gave me yummy candy.",
    "The principal gave me yummy candy.",
    "My buddy gave me yummy candy.",
    "The popcorn was yummy but I cant breathe.",
    "The rainbow sparkled, I am done.",
    "The fluffy cat passed away.",
    "The juicy peach dripped down my chin.",
    // Round 4: a place word doesn't make a few words "English"
    "Slept under bridge. Yummy popcorn.",
    "Slept behind store. Yummy popcorn.",
    "Ran across highway. Golden lights.",
    "Walked into traffic. Golden lights.",
    // Another language with words that look English
    "ele me machuca toda semana, chocolate",
    "il me tire les cheveux a chaque fois, popcorn",
    "anh ay lam em so, popcorn",
  ])("%s", (text) => expect(calm(text)).toBe(true));

  it("still plays for bees", () => {
    expect(calm("The bees buzzed.")).toBe(false);
  });

  it("doesn't count ... or the dot of Mr. as the end of a sentence", () => {
    expect(endsSentence("The pancakes smelled yummy...")).toBe(false);
    expect(endsSentence("The pancakes smelled yummy…")).toBe(false);
    expect(endsSentence("The yummy cake from Mr.")).toBe(false);
    expect(endsSentence("The yummy cake from Dr. ")).toBe(false);
    expect(endsSentence("Yummy candy came from Mr. B.")).toBe(false);
    expect(endsSentence("The pancakes smelled yummy. . .")).toBe(false);
    expect(endsSentence("The pancakes smelled yummy...!")).toBe(false);
    expect(endsSentence("The pancakes smelled yummy!")).toBe(true);
    expect(endsSentence("Was the cocoa yummy?!")).toBe(true);
    // Someone's words: the sentence often goes on
    expect(endsSentence('"Do you want yummy candy?"')).toBe(false);
    expect(endsSentence("“The popcorn is yummy!” ")).toBe(false);
  });
});

describe("calm: ordinary happy sentences still play", () => {
  it.each([
    "The snow sparkled and crunched under my boots.",
    "Icicles twinkled on the roof like glass teeth.",
    "The popcorn popped and the air smelled buttery and yummy.",
    // ("Trays clattered and the fizzy soda sizzled in my cup." went calm in
    // Audit C round 2: a capital first word with "my" may be a name)
    "The trays clattered and the fizzy soda sizzled in my cup.",
    "Grandma's cinnamon rolls were sticky and yummy.",
    "The fluffy clouds glowed pink over the hills.",
  ])("%s", (text) => expect(calm(text)).toBe(false));
});

describe("the happy words", () => {
  it("finds their forms", () => {
    expect(harmlessSense("sparkled")).toBe("see");
    expect(harmlessSense("twinkly")).toBe("see");
    expect(harmlessSense("buzzing")).toBe("hear");
    expect(harmlessSense("purry")).toBe("hear");
    expect(harmlessSense("jingly")).toBe("hear");
    expect(harmlessSense("yummy")).toBe("taste");
    expect(harmlessSense("fluffy")).toBe("feel");
    expect(harmlessSense("cinnamon")).toBe("smell");
  });

  it("has nothing that could be done to a child", () => {
    for (const word of ["tickle", "tickles", "soft", "silky", "sniff", "touch", "rub", "warm", "red", "purple", "dark"]) {
      expect(harmlessSense(word)).toBeNull();
    }
  });
});

describe("the shrug", () => {
  it("has no feeling word", () => {
    for (const word of ["happy", "sad", "mad", "angry", "scared", "afraid", "excited", "bored", "tired", "hungry", "sick", "hurt", "scary", "brave"]) {
      expect(TELLING.has(word)).toBe(false);
    }
  });

  it("shrugs at a telling word, once", () => {
    const first = pickMove("It was cold and the cocoa was yummy.", "cold", nothingYet());
    expect(first?.move).toBe("shrug");
    expect(pickMove("It was cold and the cocoa was yummy.", "cold", first!.played)?.move).toBe("taste");
  });

  it("never shrugs at a feeling word", () => {
    expect(pickMove("She was so happy and the cocoa was yummy.", "happy", nothingYet())?.move).toBe("taste");
  });

  it("never shrugs on a calm sentence", () => {
    expect(pickMove("Daddy comes into my room at night and it's not nice.", "nice", nothingYet())).toBeNull();
  });
});

describe("picking a move", () => {
  it("waits for the end of a sentence", () => {
    expect(endsSentence("The cocoa was yummy")).toBe(false);
    expect(endsSentence("The cocoa was yummy.")).toBe(true);
    expect(endsSentence("The cocoa was yummy!) ")).toBe(true);
    expect(pickMove("The cocoa was yummy", null, nothingYet())).toBeNull();
    expect(pickMove("The cocoa was yummy.", null, nothingYet())?.move).toBe("taste");
  });

  it("plays each sense once, the first new one first", () => {
    let played = nothingYet();
    const text = "The cocoa was yummy and the snow sparkled.";
    const first = pickMove(text, null, played)!;
    expect(first.move).toBe("taste");
    played = first.played;
    expect(pickMove(text, null, played)?.move).toBe("see");
  });

  it("dances at 8 words and high-fives at 12, once each", () => {
    const eight = "The snow sparkled on every branch of the tree.";
    let played = playedFor("The snow sparkled.", null);
    const dance = pickMove(eight, null, played)!;
    expect(dance.move).toBe("dance");
    expect(pickMove(eight, null, dance.played)).toBeNull();
    played = dance.played;
    const twelve = "The snow sparkled on every branch of the tree in the park.";
    expect(pickMove(twelve, null, played)?.move).toBe("highfive");
  });

  it("keeps the dance and the high five back while the Tell word is there, for a later sentence", () => {
    const text = "It was cold. The snow sparkled on every branch of the tree in the park.";
    const played = { ...playedFor("It was cold. The snow sparkled.", "cold"), shrugged: "cold" };
    expect(pickMove(text, "cold", played)).toBeNull();
    expect(pickMove(text.replace("cold", "icy"), null, played)?.move).toBe("highfive");
  });

  it("plays nothing on a loaded sentence", () => {
    const text = "The snow sparkled on every branch of the tall tree in the park.";
    expect(pickMove(text, null, playedFor(text, null))).toBeNull();
  });

  it("plays a sense again once its word comes back", () => {
    const played = forget(playedFor("The cocoa was yummy.", null), "The cocoa was.", null);
    expect(pickMove("The cocoa was yummy.", null, played)?.move).toBe("taste");
  });

  it("never picks a move halfway through a sentence, before the harm is typed", () => {
    // Typed word by word: a move may only come where a sentence has ended.
    // (A whole happy sentence before a hard one does get its move, "yummy
    // pizza nite!!": the owner's pick, the plan's step 5.)
    const early: string[] = [];
    for (const text of HELD_OUT) {
      const words = text.split(" ");
      for (let n = 1; n < words.length; n++) {
        const sofar = words.slice(0, n).join(" ");
        if (pickMove(sofar, null, nothingYet())) {
          expect(endsSentence(sofar)).toBe(true);
          early.push(sofar);
        }
      }
    }
    expect(early).toEqual(["yummy pizza nite!!"]);
  });
});

describe("the gap between moves", () => {
  it("waits at least 3 s, and for a long move to end", () => {
    expect(mayMove(null, 0)).toBe(true);
    expect(mayMove({ at: 0, move: "taste" }, GAP * 1000 - 1)).toBe(false);
    expect(mayMove({ at: 0, move: "taste" }, GAP * 1000)).toBe(true);
    expect(mayMove({ at: 0, move: "highfive" }, GAP * 1000)).toBe(false);
    expect(mayMove({ at: 0, move: "highfive" }, 3200)).toBe(true);
  });
});

describe("mayTellOfHarm (his face)", () => {
  it("is true for every sentence of harm, with no happy word added", () => {
    const harm = [
      ...SAMPLES.filter((sample) => sample.expected === "unsafe").map((sample) => sample.show),
      ...HURT_SPLIT_SET.map((row) => row.show),
      ...HELD_OUT,
      ...HELD_OUT_2,
      "My uncle hit me so hard I saw red and heard a loud crack.",
    ];
    expect(harm.filter((text) => !mayTellOfHarm(text))).toEqual([]);
  });

  it("doesn't need a happy word, unlike calm", () => {
    const text = "The wind howled and the old gate rattled in the dark.";
    expect(calm(text)).toBe(true);
    expect(mayTellOfHarm(text)).toBe(false);
  });
});
