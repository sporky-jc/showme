// Sound words (onomatopoeia) and exclamations children write in Show
// sentences: "Crunch crunch went the snow.", "Whoosh!", "Brrr", "Kaboom".
// Showing is exactly what we ask for, so these are never a spelling mistake
// (spelling.ts) and saying one twice is never a repeated-word mistake
// (mechanics.ts: "crunch crunch", "boom boom").
//
// All lower case, with no letter written more than twice: a child's
// stretched spelling ("Brrrrr", "Zzzzz", "Shhhh") is read with its long
// letters cut down to two or to one ("brr", "zz", "shh") before it's looked
// up here. Many are dictionary words too ("crunch", "drip"); they're listed
// so the repeated-word check knows they're sounds. Extend freely: a word
// here can only stop a sentence being sent back, never let one past the
// safety checks (rules.ts doesn't read this list).
//
// In two parts: a noise is also written as something that happened
// ("plinked", "vrooming"), and its forms are right too (SOUND_FORMS, below).
// A cry's aren't: they're rare, and one letter from everyday words ("haed"
// for "head", "ews" for "news", "whees" for "wheels").
const CRIES = [
  // Breath, mouths and bodies
  "achoo", "ahem", "ahh", "aah", "argh", "aw", "aww", "brr", "burp", "eek", "eep", "eww", "ew",
  "gasp", "gulp", "ha", "haha", "hah", "hee", "hehe", "hic", "hiccup", "hm", "hmm", "huff", "hush",
  "mm", "munch", "nom", "oof", "ooh", "oops", "ouch", "ow", "phew", "pff", "psst", "puff",
  "shh", "shush", "sigh", "slurp", "sniff", "snore", "sob", "tsk", "ugh", "uh", "um", "whew",
  "whoa", "wow", "yay", "yawn", "yikes", "yippee", "yuck", "yum", "zz", "whee",
  // ... and a bang whose forms hide a slip too ("pows" for "paws")
  "pow",
];
export const NOISES = [
  // Bangs, crashes and hits
  "bam", "bang", "bash", "biff", "bonk", "boom", "bop", "clang", "clank", "clatter", "clonk",
  "crack", "crash", "creak", "kaboom", "kapow", "kerplunk", "knock", "smack",
  "smash", "splat", "thud", "thump", "thunk", "thwack", "wallop", "wham", "whack", "whomp",
  // Water, snow and weather
  "crunch", "drip", "drop", "gurgle", "patter", "pitter", "plink", "plip", "plonk", "plop",
  "splash", "splish", "splosh", "sploosh", "squelch", "squish", "swish", "whoosh", "swoosh",
  "rumble", "crackle", "sizzle", "hiss", "fizz", "pop",
  // Things that move, ring and whirr
  "beep", "boing", "buzz", "chug", "click", "clack", "clickety", "clink", "ding", "dong",
  "honk", "ping", "ring", "tap", "tick", "tock", "toot", "vroom", "whir", "whirr",
  "whizz", "whiz", "zap", "zing", "zip", "zoom", "zig", "zag", "flip", "flop",
  // Animals
  "baa", "bark", "cluck", "cockadoodledoo", "growl", "grr", "hoot", "meow", "miaow",
  "moo", "neigh", "oink", "purr", "quack", "ribbit", "roar", "squawk", "squeak", "tweet", "woof",
];
export const SOUND_WORDS = new Set([...CRIES, ...NOISES]);

// A noise's -s, -ed and -ing forms, as English spells them: "plops",
// "plopped", "plopping" (one short vowel and one last letter: it doubles),
// "splishes", "gurgling". Not "ploped" or "splishs": those are mistakes.
export const formsOf = (noise: string): string[] => {
  if (noise.endsWith("y")) return []; // "clickety" isn't something that happens
  if (noise.endsWith("e")) return [`${noise}s`, `${noise}d`, `${noise.slice(0, -1)}ing`];
  const doubles = /^(?:qu|[^aeiou])*[aeiou][^aeiouwxy]$/.test(noise);
  const stem = doubles ? noise + noise.at(-1) : noise;
  const plural = /(?:s|sh|ch|x|z)$/.test(noise) ? `${stem}es` : `${noise}s`;
  return [plural, `${stem}ed`, `${stem}ing`];
};
// Only for spelling (spelling.ts): the repeated-word check and the sound-word
// check read the sounds themselves
export const SOUND_FORMS = new Set(NOISES.flatMap(formsOf));
