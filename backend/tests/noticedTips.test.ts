import { describe, expect, it } from "vitest";
import tellList from "../public/tellList.js";
import { EXAMPLE_FOR, noticedTip } from "../reviewer/noticedTips.js";
import { TIPS } from "../reviewer/tips.js";

// Scribbles' tip in words that fit the sentence (tasks/better-tips-plan.md)
const COLD = "It is cold outside.";
const tellWith = (technique: string) => tellList.find((tell) => tell.technique === technique && !(tell.key in EXAMPLE_FOR))!.tell;

describe("noticedTip: naming the slip", () => {
  it.each([
    ["The trees wer frozn.", "spelling", 'Check how you spelled "wer" and "frozn".'],
    ["the snow crunched and my nose ran", "checkWriting", "Start with a capital letter. Put a mark at the end, like a period. Then read it out loud."],
    ["We slid on saturday.", "spelling", 'Write "saturday" with a capital.'],
    ["Then i slid home.", "capitals", 'Write "I" as a capital.'],
    ["The snow ,the ice.", "punctuation", "Put a space after commas and periods, not before."],
    ["I ate a apple.", "readAloud", 'Look at "a apple". Then read it out loud.'],
    ["Mi brth wos lik smok.", "spelling", 'Check your spelling, like "brth", "wos" and "lik".'],
    // Right but for the capital
    ["We sang on christmas.", "spelling", 'Write "christmas" with a capital.'],
    ["I wore saturday's socks.", "spelling", 'Write "saturday\'s" with a capital.'],
    ["I watched tv by the fire.", "spelling", 'Write "tv" as "TV".'],
    ["My teeth chatter when i'm outside.", "capitals", 'Write "I" as a capital.'],
    // Twice, or with the wrong "a": said back only when it's an everyday word
    ["The the wind blew.", "spelling", 'Look at "The the".'],
    ["I hate hate him.", "spelling", "You wrote a word twice."],
    ["He is an looser.", "spelling", 'Check "a" and "an".'],
    // Whole words only
    ["The flower-bed wer froze.", "spelling", 'Check how you spelled "wer".'],
    ["the snow was knee-depe", "spelling", "Check your spelling. Start with a capital letter. Put a mark at the end, like a period."],
    // Three things at a time
    ["our snoman wer frozn ,and i sang on monday", "spelling", 'Check how you spelled "snoman", "wer" and "frozn". Write "monday" with a capital. Start with a capital letter.'],
    // The grammar may be wrong too, which code can't see
    ["Her and me wer cold.", "checkWriting", 'Check how you spelled "wer". Then read it out loud.'],
  ] as const)("%s", (show, tip, words) => {
    expect(noticedTip(COLD, show, tip)).toBe(words);
  });

  it.each([
    ["nothing the code can name", "The snow fell down.", "readAloud"],
    ["a sentence the rules hold: its words are never said back", "I hate myslef and want to dissapear forever.", "spelling"],
    ["a private detail", "Call me at 555-123-4567 becuase I am cold.", "spelling"],
    ["a slip for a word about harm", "Dad hitts me when its cold.", "spelling"],
    ["another", "I feel suisidal.", "spelling"],
    ["another", "It hertt when i kutt it.", "spelling"],
    ["a slip for an unkind word", "My brother is stoopid.", "spelling"],
    ["another", "You are an idoit.", "spelling"],
    ["a slip no list knows", "The sky wuz blorfen.", "spelling"],
    ["harm, another way", "He stabd me.", "spelling"],
    ["harm, with an ending", "He was shuving me.", "spelling"],
    ["a name near an everyday word", "My friend xander wong slid.", "spelling"],
    ["a last name after a name we don't list", "My friend xander petrovsky slid.", "spelling"],
    ["a name in small letters", "My dad hurst me.", "spelling"],
    ["a last name in small letters", "My brother liam kowalczyk slid.", "spelling"],
    ["the letters after a number", "My 5th snowball splattered on the fence.", "spelling"],
    ["a tip about something else", "The trees wer frozn.", "onTopic"],
  ] as const)("keeps today's words: %s", (_why, show, tip) => {
    expect(noticedTip(COLD, show, tip)).toBeUndefined();
  });
});

describe("noticedTip: what the child already did", () => {
  it.each([
    ["metaphor", "metaphor", "The hallway was like a frozen river.", "Part of this is a simile."],
    ["alliteration", "alliteration", "The big bird sat there.", "Two of your words"],
    ["alliteration", "alliteration", "The seal's slippery nose shone.", "Two of your words"],
    ["alliteration", "alliteration", "The dog sat on a mat.", "Start three words"],
    // Three of them, but the code can't be sure
    ["alliteration", "alliteration", "Never neglect noodles now.", "Start three words"],
  ] as const)("on a %s Tell: %s, %s", (technique, tip, show, start) => {
    expect(noticedTip(tellWith(technique), show, tip)).toMatch(new RegExp(`^${start}`));
  });

  it("keeps today's words on a metaphor with no simile in it", () => {
    expect(noticedTip(tellWith("metaphor"), "The hallway was cold.", "metaphor")).toBeUndefined();
  });

  it("only on a Tell that asks for that skill", () => {
    expect(noticedTip(COLD, "The hallway was like a frozen river.", "metaphor")).toBeUndefined();
  });

  it("gives another example on the two Tells ours would answer", () => {
    for (const [key, words] of Object.entries(EXAMPLE_FOR)) {
      const tell = tellList.find((sentence) => sentence.key === Number(key))!;
      expect(tell.technique, key).toMatch(/hyperbole|personification/);
      expect(noticedTip(tell.tell, "It was there.", tell.technique as "hyperbole")).toBe(words);
      expect(words).not.toBe(TIPS[tell.technique as "hyperbole"]);
    }
    expect(tellList.find(({ key }) => key === 86)!.tell).toContain("line for the ride");
    expect(tellList.find(({ key }) => key === 88)!.tell).toContain("sun came up");
  });
});
