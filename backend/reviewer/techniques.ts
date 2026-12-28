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
// of rain", "her ring", "the crack in the egg"). The list itself keeps them:
// spelling.ts reads it too. A model judges these.
const NOT_FOR_SURE = new Set([
  "ahem", "ahh", "aah", "argh", "aw", "aww", "eek", "eep", "eww", "ew", "ha", "hah", "hee", "hm", "hmm", "mm", "nom",
  "oof", "ooh", "oops", "ouch", "ow", "phew", "pff", "tsk", "ugh", "uh", "um", "whew", "whoa", "wow", "yay", "yikes", "yippee", "yuck", "yum",
  "gasp", "gulp", "huff", "hush", "puff", "sigh", "sob", "yawn",
  "bark", "bash", "bop", "crack", "crash", "drop", "flip", "flop", "knock", "pop", "ring", "rumble", "smack", "smash",
  "tap", "tick", "wallop", "whack", "zag", "zap", "zig", "zip", "zoom",
]);

// A sound word ("Crunch!", "Splash went the puddle."). Stretched spellings
// count ("Brrrrr", "Creeeak"), read with their long letters cut to two or to
// one, as in spelling.ts.
export const hasSoundWord = (show: string) =>
  words(show).some((word) =>
    ["$1$1", "$1"].some((cut) => {
      const short = word.replace(/([a-z])\1{2,}/g, cut);
      return SOUND_WORDS.has(short) && !NOT_FOR_SURE.has(short);
    })
  );

// Three different words close together that start with the same sound ("silly
// snakes slither"), not counting the small words between them. Plain words a
// sentence can't do without ("He had his hat on.") don't count toward the
// three.
const SMALL = new Set(["a", "an", "the", "and", "of", "to", "in", "on", "at", "by", "with", "my", "his", "her", "its"]);
const PLAIN = new Set(
  ("about all am are as be because been before but came can could did do does down for from get go got had has have he her here him his how if into is it " +
    "just me most much not now off our out over said saw she so some that their them then there they this too up us very was we went were what when " +
    "where which while who will would you your").split(" ")
);
// The letters a word's first sound is written with: "ship" doesn't start like
// "silly", nor "knee" like "king", nor "giant" and "city" always like "goat"
// and "cat"
const firstSound = (word: string) => /^(?:sh|th|ch|ph|wh|kn|wr|gn|[cg][eiy])/.exec(word)?.[0] ?? word[0];
export const hasAlliteration = (show: string) => {
  const big = words(show).filter((word) => !SMALL.has(word) && word.length > 1);
  return big.some((_, at) => {
    const three = big.slice(at, at + 3);
    return new Set(three).size === 3 && !three.some((word) => PLAIN.has(word)) && new Set(three.map(firstSound)).size === 1;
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
