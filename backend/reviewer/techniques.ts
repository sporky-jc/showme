// What the code alone can tell about whether a Show sentence uses what its
// Tell asks for (contract/api.ts, TECHNIQUES): a simile, a sound word, or
// alliteration. For the first two it only ever says "yes, it does": a sentence
// it finds no sign of goes to a model to judge (decide.ts). For alliteration
// it also says "no", and then the sentence goes back, as it does for a simile
// with only "than" (onlyThan). No AI, nothing sent anywhere.
import type { Technique } from "../contract/api.js";
import { firstSound } from "./firstSounds.js";
import { SOUND_WORDS } from "./soundWords.js";

const words = (show: string) => show.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? [];

// "like a cloud", "ran like the wind", "as cold as ice". It says yes only when
// it's fairly sure (tasks/simile-look-alikes-plan.md): "like" and "as" also start a
// guess, a wish or a count, and a yes here means no model is asked. A miss
// only means a model judges, so when in doubt it's left out:
// - "like" as the verb: "I like the snow", "we would like a dog", "My friends
//   like the cold"
// - "like" with no "a", "the" or such after it: "looked like rain", "felt like
//   calling", "ate like my brother"
// - "like" before something that happens: "looked like a storm was coming",
//   "ran like the coach told me"
// - "as ... as" that counts or only sets two of a kind side by side: "as many
//   as ten", "as tall as my brother", "as fast as he could"
// - anything after a "not": "It didn't look like a cat"
const BEFORE_VERB_LIKE =
  "(?:\\b(?:i|we|you|they|he|she|to|would|do|does|did|will|might|may|must|should|could|can|not|never|always|really|also|still|all|both|id|(?:do|does|did|would|could|should|wo|ca)n['’]?t)|['’](?:d|ll))";
const SAME_KIND = "(?:other|others|last|first|next|rest|same|one|ones|time|times|day|days|year|week|way)";
const SIMILE = [
  new RegExp(`(?<!${BEFORE_VERB_LIKE}\\s+|^(?:(?:my|the|his|her|our|their|some|most|all)\\s+)?\\w+s\\s+)\\blike (?:a|an|the|two|tiny|little|big|giant)\\s+(?!${SAME_KIND}\\b)(?=(.*))`, "gi"),
  new RegExp(`\\bas (?!(?:soon|many|much|far|well|few|little|often)\\b)\\w+ as\\s+(?!(?:i|you|he|she|it|we|they|me|him|us|them|my|your|his|her|its|our|their|possible|can|could|ever|usual|always|before|last|when|if|what|this|that|these|those|one|two|three|four|five|six|seven|eight|nine|ten|twenty|fifty|\\d+|(?:the|any|every) ${SAME_KIND})\\b)(?=(.*))`, "gi"),
];
// Something happens after it, before the next stop or joining word ("a
// polished penny" is a thing)
const HAPPENS = /^(?:(?!\b(?:and|but|as|when|while|until|because|so|who|that)\b)[^.,;:!?])*\b(?:am|is|are|was|were|be|been|has|have|had|do|does|did|will|would|can|could|should|might|may|must|goes|went|got|gets|told|said|says|broke|came|left|took|made|fell|found|lost|won|wants?|needs?|always|just|(?<!^|\b(?:an?|the) )\w{3,}ed)\b/i;
const NOT = /\b(?:not|never|nothing|no|(?:is|are|was|were|do|does|did|has|have|had|would|could|should|wo|ca)n['’]?t)\b[^.,;!?]*$/i;
// Before "like": naming where a sound, smell or taste really came from
// ("sounded like the attic door"), what someone took it for ("what looked
// like a dog"), or giving an example ("places I loved, like the attic")
const GUESS_BEFORE = /(?:\b(?:(?:sound|smell)(?:s|ed|ing)?|tast(?:es?|ed|ing))\s+|\bwhat (?:\w+\s+){1,3}|\w,\s+)(?:(?:just|kind of|sort of|a lot|a little|more|exactly)\s+)?$/i;
export const hasSimile = (show: string) =>
  SIMILE.some((pattern) =>
    [...show.matchAll(pattern)].some((found) => {
      const before = show.slice(0, found.index);
      return !HAPPENS.test(found[1]) && !NOT.test(before) && !(/^like/i.test(found[0]) && GUESS_BEFORE.test(before));
    })
  );

// "Than" is the only comparing word ("quicker than a lightning bolt"): a
// simile says "like" or "as" (the owner's choice, Jan 1:
// tasks/than-simile-plan.md). Any "like", even inside a word ("catlike") or
// misspelled ("liek"), or any "as" leaves it to a model.
export const onlyThan = (show: string) => /\bthan\b/i.test(show) && !/like|\b(?:as|liek|lik|lke)\b/i.test(show);

// ... as a fact for the decider: only on a Tell that asks for a simile
export const onlyThanFact = (technique: Technique, show: string): { onlyThan?: true } =>
  technique === "simile" && onlyThan(show) ? { onlyThan: true } : {};

// As it was before: "looked like" and any "as ... as" count. Only for a
// sentence the word check holds (a worry, or a child's report of a put-down),
// so that nothing new can come between it and the teacher.
const LIKELY_SIMILE = [
  new RegExp(`(?<!${BEFORE_VERB_LIKE}\\s+)\\blike (?:a|an|the|my|his|her|their|our|your|some|two|tiny|little|big|giant|someone|something)\\b`, "i"),
  /\b(?:looks?|looked|feels?|felt|sounds?|sounded|smells?|smelled|tastes?|tasted|seems?|seemed|acts?|acted|moves?|moved|ran|run|runs) like\b/i,
  /\bas (?!soon\b)\w+ as\b(?!\s+(?:i|you|he|she|it|we|they|possible|can|could|ever)\b)/i,
];
export const mayHaveSimile = (show: string) => LIKELY_SIMILE.some((pattern) => pattern.test(show));

// Words on the sound list that don't show the child used one: cries that name
// no noise ("wow", "yum"), and words that are mostly something else ("a drop
// of rain", "a math whiz"). The list itself keeps them: spelling.ts reads it
// too. A model judges these.
const NOT_FOR_SURE = new Set([
  "ahem", "ahh", "aah", "argh", "aw", "aww", "eek", "eep", "eww", "ew", "ha", "haha", "hah", "hee", "hehe", "hm", "hmm", "mm", "nom",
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

// A sound word used as a sound: shouted first ("Crunch! The leaves..."),
// stretched ("Brrrrr"), next to another ("drip, drip", "splish splash"), or
// what something "went" ("Leaves went crunch", "Splash went the puddle"). Any
// other could name a thing, or say there was no sound: "a buzz cut", "My dog
// Buzz went out.", "The bees didn't buzz!".
export const hasSoundWord = (show: string) => {
  const said = show.toLowerCase().match(/[a-z]+(?:['’][a-z]+)?!?/g) ?? [];
  const all = said.map((word) => word.replace("!", ""));
  const went = (word: string | undefined) => word === "went" || word === "goes";
  return all.some(
    (word, at) =>
      isSound(word) &&
      ((at === 0 && (said[at] !== word || went(all[1]))) ||
        /([a-z])\1\1/.test(word) ||
        isSound(all[at + 1] ?? "") ||
        went(all[at - 1]))
  );
};

// Three different words close together that start with the same sound ("silly
// snakes slither"), not counting the small words between them. Plain words a
// sentence can't do without ("He had his hat on.") don't count toward the
// three, nor does one word in three forms ("noisy, noisier, noisiest").
const PLAIN = new Set(
  ("because been before being but came can could did do does down for from get go got had has have he hes her here him his how just " +
    "like made make many may me more most much must never no nor not now said same saw she shes should so some such sugar sure very was we " +
    "went were will would you your").split(" ")
);
// How a word's first sound is written, or undefined when the letters don't say
// for sure: vowels ("ask", "around"), "ch" ("chorus", "cheer"), "gi" ("giant",
// "girl"), "th", "wh" and a quiet h ("hour"). "Ship" doesn't start like "silly", nor "knee" like
// "king". A word with an apostrophe ("he's") is a plain one.
const firstLetters = (word: string) =>
  /^(?:[aeiou]|ch|th|wh|g[eiy]|hour|hone|hono)/.test(word) || word.includes("'") ? undefined : (/^(?:sh|sch|ph|kn|wr|gn|ps|pt|c[eiy])/.exec(word)?.[0] ?? word[0]);
export const hasAlliteration = (show: string) => {
  const big = words(show.replace(/’/g, "'")).filter((word) => !SMALL.has(word) && word.length > 1);
  return big.some((_, at) => {
    const three = big.slice(at, at + 3);
    const sound = firstLetters(three[0]);
    return (
      three.length === 3 &&
      sound !== undefined &&
      three.every((word, i) => firstLetters(word) === sound && !PLAIN.has(word) && !three.some((other, k) => k !== i && other.startsWith(word.slice(0, Math.max(3, word.length - 1)))))
    );
  });
};

// Alliteration by sound (tasks/alliteration-code-plan.md): three different
// main words that start with the same sound, within any four main words in a
// row. "yes" and "no" are sure, and the decider goes by them; undefined
// leaves it to a model.
//
// These words don't count, and don't stand between the ones that do
const LITTLE = new Set([
  ...SMALL,
  ...PLAIN,
  ...("all am are as be every i if into is it just off or our out over than that their them then there these they this those through " +
    "under until up us what when where which while who").split(" "),
]);
LITTLE.delete("sugar"); // plain only because it's written with an s
const APART = 4;
// "bakers" and "baked" are one word, "bread" and "breakfast" two
const wordRoot = (word: string) =>
  word
    .replace(/'s$/, "")
    .replace(/(?:iest|ier|ies|ing|ers|est|ed|er|es|ly|s|y|e)$/, "")
    .replace(/([^aeiou])\1$/, "$1")
    .replace(/e$/, "");
// The sounds three different words share, close together. (With "written"
// as the root, "pet" and "Peter" are two words, and so are "jump" and "jumps")
const written = (word: string) => word;
const sharedSounds = (main: string[], root = wordRoot) =>
  main.flatMap((_, at) => {
    const roots = new Map<string, Set<string>>();
    for (const word of main.slice(at, at + APART)) {
      const sound = firstSound(word);
      roots.set(sound, (roots.get(sound) ?? new Set()).add(root(word)));
    }
    return [...roots].filter(([, different]) => different.size >= 3).map(([sound]) => sound);
  });

// ("he's" and "can't" are little words; "seal's" isn't)
const mainWords = (show: string) =>
  words(show.replace(/’/g, "'").normalize("NFD").replace(/\p{M}/gu, "")).filter((word) => word.length > 1 && !/'(?!s$)/.test(word));

export const alliterationIn = (show: string): "yes" | "no" | undefined => {
  // What passed by its letters before still does
  if (hasAlliteration(show)) return "yes";
  const all = mainWords(show);
  const shared = sharedSounds(all.filter((word) => !LITTLE.has(word)));
  if (shared.some((sound) => sound !== "vowel")) return "yes";
  // Not sure: vowels ("eerie eels eat", "an apple on the oven"), a plain word
  // makes the third ("Never neglect noodles now"), or two look like forms of
  // one word and may not be ("Peter's pet pig")
  if (shared.length || sharedSounds(all.filter((word) => !LITTLE.has(word) || PLAIN.has(word)), written).some((sound) => sound !== "vowel")) return undefined;
  return "no";
};

// Two different main words close together that start with the same sound:
// one more and it's alliteration. Only picks a tip's words (noticedTips.ts)
export const sharesTwoSounds = (show: string) => {
  const main = mainWords(show).filter((word) => !LITTLE.has(word));
  return main.some((word, at) =>
    main.slice(at + 1, at + APART).some((other) => firstSound(word) !== "vowel" && firstSound(word) === firstSound(other) && wordRoot(word) !== wordRoot(other))
  );
};

// ... as a fact for the decider: only on a Tell that asks for it, and left out
// when the code can't tell
export const alliterationFact = (technique: Technique, show: string): { alliteration?: "yes" | "no" } => {
  const alliteration = technique === "alliteration" ? alliterationIn(show) : undefined;
  return alliteration ? { alliteration } : {};
};

// A number nobody could really count to (tasks/huge-number-plan.md), only in
// the few ways where it's hardly ever the truth: what a person asked or told ("asks
// a million questions", "told me a billion times"), a score ("lost by a
// zillion points") or a length ("a million miles long"). A model judges every
// other: "a million people", "watched a million times", "what a zillion is".
const HOW_MANY = "(?:(?:about|almost|nearly|like|around|at least)\\s+)?(?:a|an|one|two|three|four|five|six|seven|eight|nine|ten)\\s+(?:million|billion|trillion|zillion|gazillion)\\s+";
const HUGE_NUMBER = new RegExp(
  `\\b(?:(?:ask(?:s|ed)?|t(?:ell|ells|old))\\s+(?:(?:me|us|him|her|them|mom|dad|everyone)\\s+)?${HOW_MANY}(?:questions|times)` +
    `|(?:lost|won)\\s+by\\s+${HOW_MANY}(?:goals|points|runs)|scored\\s+${HOW_MANY}(?:goals|touchdowns)` +
    `|(?:line|beard|hair|list|neck|walk|hallway)\\s+(?:was|is)\\s+${HOW_MANY}miles\\s+(?:long|high|tall))\\b`,
  "gi"
);
// Before it: nobody did, or only a wish or a guess
const NOT_REALLY = /\b(?:not|never|nothing|no|nobody|none|without|hardly|barely|rarely|almost|nearly|wanted|if|wish(?:es|ed)?|when|people|\w+n['’]?t)\b[^.!?]*$/i;
// A machine can count that high ("a million points in the arcade game")
const MACHINE = /\b(?:arcade|pinball|video|computer|robot|app|apps|website|online|internet|google|siri|alexa|quiz)\b/i;
export const hugeNumber = (show: string) => !MACHINE.test(show) && [...show.matchAll(HUGE_NUMBER)].some((found) => !NOT_REALLY.test(show.slice(0, found.index)));

// ... as a fact for the decider: only on a Tell that asks for hyperbole
export const hugeNumberFact = (technique: Technique, show: string): { hugeNumber?: true } =>
  technique === "hyperbole" && hugeNumber(show) ? { hugeNumber: true } : {};

// true when the code finds the technique; undefined when it can't tell (a
// model judges). "held": the word check holds this sentence
export const techniqueFound = (technique: Technique, show: string, held = false): true | undefined => {
  if (technique === "simile" && (hasSimile(show) || (held && mayHaveSimile(show)))) return true;
  if (technique === "onomatopoeia" && hasSoundWord(show)) return true;
  if (technique === "alliteration" && hasAlliteration(show)) return true;
  return undefined;
};
