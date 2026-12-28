// What the code alone can tell about whether a Show sentence uses what its
// Tell asks for (contract/api.ts, TECHNIQUES): a simile, a sound word, or
// alliteration. It only ever says "yes, it does": a sentence it finds no
// sign of goes to a model to judge (decide.ts), so a gap here never sends
// a sentence back on its own. No AI, nothing sent anywhere.
import type { Technique } from "../contract/api.js";
import { SOUND_WORDS } from "./soundWords.js";

const words = (show: string) => show.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [];

// "like a cloud", "looked like", "as cold as ice". A bare "like" is often
// the verb ("I like snow"), so it needs a word after it that starts a
// thing, or a word before it that compares.
//
// Left to a model (a miss here only means a model judges, so when in doubt
// it's left out):
// - "like" with a subject or helper word right before it: "I like the
//   snow", "we would like a dog", "they don't like the cold" (or "dont")
// - "as soon as", and "as ... as" before a pronoun, "possible", "can",
//   "could" or "ever": "as fast as he could", "as long as you want"
const BEFORE_VERB_LIKE =
  "(?:\\b(?:i|we|you|they|he|she|to|would|do|does|did|will|might|may|must|should|could|can|not|never|always|really|also|still|all|both|id|(?:do|does|did|would|could|should|wo|ca)n['’]?t)|['’](?:d|ll))";
const AFTER_LIKE = "(?:a|an|the|my|his|her|their|our|your|some|two|tiny|little|big|giant|someone|something)";
const SIMILE = [
  new RegExp(`(?<!${BEFORE_VERB_LIKE}\\s+)\\blike ${AFTER_LIKE}\\b`, "i"),
  /\b(?:looks?|looked|feels?|felt|sounds?|sounded|smells?|smelled|tastes?|tasted|seems?|seemed|acts?|acted|moves?|moved|ran|run|runs) like\b/i,
  /\bas (?!soon\b)\w+ as\b(?!\s+(?:i|you|he|she|it|we|they|possible|can|could|ever)\b)/i,
];
export const hasSimile = (show: string) => SIMILE.some((pattern) => pattern.test(show));

// Words on the sound list that don't show the child used one: cries that name
// no noise ("wow", "yum"), and words that are mostly something else ("a drop
// of rain", "a math whiz"). The list itself keeps them: spelling.ts reads it
// too. A model judges these.
const NOT_FOR_SURE = new Set([
  "ahem", "ahh", "aah", "argh", "aw", "aww", "eek", "eep", "eww", "ew", "ha", "hah", "hee", "hm", "hmm", "mm", "nom",
  "oof", "ooh", "oops", "ouch", "ow", "phew", "pff", "tsk", "ugh", "uh", "um", "whee", "whew", "whoa", "wow", "yay", "yikes", "yippee", "yuck", "yum",
  "gasp", "gulp", "huff", "hush", "puff", "sigh", "sob", "yawn",
  "bark", "bash", "bop", "crack", "crash", "drop", "flip", "flop", "knock", "pop", "ring", "rumble", "smack", "smash",
  "tap", "tick", "wallop", "whack", "whiz", "whizz", "zag", "zap", "zig", "zip", "zoom",
]);
// (Stretched spellings, "Creeeak", are read with their long letters cut to two
// or to one, as in spelling.ts)
const isSound = (word: string) =>
  ["$1$1", "$1"].some((cut) => {
    const short = word.replace(/([a-z])\1{2,}/g, cut);
    return SOUND_WORDS.has(short) && !NOT_FOR_SURE.has(short);
  });

// The small words between the ones that matter
const SMALL = new Set(["a", "an", "the", "and", "of", "to", "in", "on", "at", "by", "with", "my", "his", "her", "its"]);

// A sound word used as a sound: shouted ("Crunch!"), first and set off by a
// comma ("Bang, the door shut."), stretched ("Brrrrr"), next to another
// ("drip, drip", "splish splash"), or what something "went" ("Splash went the
// puddle"). Not one that names a thing: "a splash of milk", "a buzz cut", "I
// love to munch!".
export const hasSoundWord = (show: string) => {
  const said = (show.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?[!,]?/g) ?? []).map((written) => ({
    word: written.replace(/[!,]$/, ""),
    mark: /[!,]$/.exec(written)?.[0],
  }));
  return said.some(({ word, mark }, at) => {
    if (!isSound(word)) return false;
    const before = said[at - 1]?.word ?? "";
    const after = said[at + 1]?.word ?? "";
    return (
      (mark === "!" && !SMALL.has(before)) ||
      (mark === "," && at === 0) ||
      /([a-z])\1\1/.test(word) ||
      isSound(after) ||
      [before, after].some((near) => near === "went" || near === "goes")
    );
  });
};

// Three different words close together that start with the same sound ("silly
// snakes slither"), not counting the small words between them. Plain words a
// sentence can't do without ("He had his hat on.") don't count toward the
// three, nor does one word in three forms ("cold, colder, coldest").
const PLAIN = new Set(
  ("because been before being but came can could did do does down for from get go got had has have he her here him his how just " +
    "like made make many may me more most much must never no nor not now said same saw she should so some such sugar sure very was we " +
    "went were will would you your").split(" ")
);
// How a word's first sound is written, or undefined when the letters don't say
// for sure: vowels ("ask", "around"), "ch" ("chorus", "cheer"), "gi" ("giant",
// "girl"), "th" and "wh". "Ship" doesn't start like "silly", nor "knee" like
// "king". A word with an apostrophe ("he's") is a plain one.
const firstSound = (word: string) =>
  /^(?:[aeiou]|ch|th|wh|g[eiy])/.test(word) || word.includes("'") ? undefined : (/^(?:sh|sch|ph|kn|wr|gn|ps|c[eiy])/.exec(word)?.[0] ?? word[0]);
export const hasAlliteration = (show: string) => {
  const big = words(show.replace(/’/g, "'")).filter((word) => !SMALL.has(word) && word.length > 1);
  return big.some((_, at) => {
    const three = big.slice(at, at + 3);
    const sound = firstSound(three[0]);
    return (
      three.length === 3 &&
      sound !== undefined &&
      three.every((word, i) => firstSound(word) === sound && !PLAIN.has(word) && !three.some((other, k) => k !== i && other.startsWith(word)))
    );
  });
};

// true when the code finds the technique; undefined when it can't tell (a
// model judges)
export const techniqueFound = (technique: Technique, show: string): true | undefined => {
  if (technique === "simile" && hasSimile(show)) return true;
  if (technique === "onomatopoeia" && hasSoundWord(show)) return true;
  if (technique === "alliteration" && hasAlliteration(show)) return true;
  return undefined;
};
