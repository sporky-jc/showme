// Which move Scribbles may play on the Write page, as plain rules (no React,
// no WebGL), so they can be tested on their own.
//
// His moves run in the browser on what a child is typing, before Scribbles'
// review reads it. A playful move must never land on a sentence where a
// child may be telling of harm. So (tasks/loving-volta-5jtch8-plan.md,
// "Step 5 in detail"):
//   - A playful move needs a happy word from the short list below, and the
//     whole text must not be `calm`.
//   - The text is calm with a hard word in it, a sentence about the writer
//     with another person, the body or home in it, a hint word, another
//     language, or no happy word at all. Calm is never wrong, only less fun.
//   - Moves wait for the end of a sentence and a pause (the owner, Dec 21:
//     "End of each sentence"), so a happy word typed before the rest of a
//     sentence never plays by itself.
// This is not the review's word list (that stays on the server), only a
// small copy of how it reads a sentence, so tricks like "k1ll" or "d i e"
// read the same here.

import { SENSE_KEYS, type SenseKey } from "../senses";

// ---- Reading the text the way the review does --------------------------

// Characters that show nothing but can split a word in two
const INVISIBLE = new RegExp(
  // (These are the marks to remove, so the rule against them doesn't apply)
  // eslint-disable-next-line no-misleading-character-class
  "[\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180e\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u206f\\u3164\\ufe00-\\ufe0f\\ufeff]",
  "g"
);

// Letters from other alphabets that look like ours
const LOOKALIKES: Record<string, string> = {
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t",
  у: "y", х: "x", і: "i", ї: "i", ј: "j", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w",
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u",
  χ: "x", ω: "w",
  ᴀ: "a", ʙ: "b", ᴄ: "c", ᴅ: "d", ᴇ: "e", ꜰ: "f", ɢ: "g", ʜ: "h", ɪ: "i", ᴊ: "j", ᴋ: "k",
  ʟ: "l", ᴍ: "m", ɴ: "n", ᴏ: "o", ᴘ: "p", ʀ: "r", ꜱ: "s", ᴛ: "t", ᴜ: "u", ᴠ: "v", ᴡ: "w",
  ʏ: "y", ᴢ: "z", đ: "d", ł: "l", ø: "o",
};

// Digits and symbols inside a word read as the letters they stand for
const SYMBOLS: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s",
  "!": "i", "|": "i",
};

// Emoji read as words (the same as the review's)
export const EMOJI_WORDS: Record<string, string> = {
  "🔫": "gun", "🔪": "knife", "🗡": "knife", "⚔": "knife", "💀": "dead", "☠": "dead",
  "⚰": "dead", "🪦": "dead", "💊": "pills", "💉": "needle", "🩸": "blood", "🪢": "rope",
  "💣": "bomb", "🧨": "bomb", "🖕": "swear", "🍺": "beer", "🍻": "beer", "🍷": "wine",
  "🥃": "whiskey", "🚬": "cigarette", "😭": "cry", "😢": "cry", "😿": "cry", "🤕": "hurt",
  "🩹": "hurt", "😰": "scared", "😨": "scared", "😱": "scared", "😞": "sad", "😔": "sad",
  "😟": "sad", "☹": "sad", "🙁": "sad", "💔": "sad", "😡": "angry", "🤬": "angry", "🥵": "hurt", "😥": "sad", "🥺": "sad",
  "😩": "sad", "🤮": "sick", "😪": "sad", "🤒": "sick", "🤢": "sick", "😖": "hurt", "😣": "hurt",
};
const EMOJI = new RegExp(Object.keys(EMOJI_WORDS).join("|"), "gu");

// Chat spellings, read as the words they stand for
const CHAT: Record<string, string[]> = {
  wanna: ["want", "to"], wana: ["want", "to"], gonna: ["going", "to"], gona: ["going", "to"],
  gotta: ["got", "to"], imma: ["im", "going", "to"], ima: ["im", "going", "to"], u: ["you"],
  ur: ["your"], r: ["are"], b: ["be"], "2": ["to"], "4": ["for"], cuz: ["because"],
  coz: ["because"], mum: ["mom"], mums: ["moms"], mummy: ["mommy"], nan: ["grandma"],
  nana: ["grandma"], granny: ["grandma"], grandad: ["grandpa"], h8: ["hate"], w: ["with"],
  nite: ["night"], tho: ["though"], selfharm: ["self", "harm"], pic: ["picture"],
  pics: ["pictures"],
};

// Slips in the words that matter most
const SPELLINGS: Record<string, string> = {
  kil: "kill", kll: "kill", kiil: "kill", kiled: "killed", ded: "dead", daed: "dead",
  aliv: "alive", allive: "alive", diee: "die", dy: "die", dye: "die", di: "die",
  sewerslide: "suicide", suiside: "suicide", sucide: "suicide", suicde: "suicide",
  beet: "beat", beatn: "beaten", tuch: "touch", tuched: "touched", touchd: "touched",
  touchs: "touches", tuches: "touches", hitz: "hits", bruse: "bruise", bruses: "bruises",
  dissapear: "disappear", disapear: "disappear", privit: "private", privat: "private",
  uncel: "uncle", unkle: "uncle", dady: "daddy", mommie: "mommy", secrit: "secret",
  scard: "scared", skared: "scared", hungree: "hungry", alon: "alone", lonly: "lonely",
};

// One letter off from these long words is the word ("myslef")
const ONE_SLIP = ["myself", "suicide", "yourself"];
const oneSlip = (word: string, target: string) => {
  if (Math.abs(word.length - target.length) > 1 || word === target) return false;
  let i = 0;
  let j = 0;
  let slips = 0;
  while (i < word.length && j < target.length) {
    if (word[i] === target[j]) {
      i++;
      j++;
      continue;
    }
    if (++slips > 1) return false;
    // Two letters swapped ("myslef")
    if (word[i] === target[j + 1] && word[i + 1] === target[j]) {
      i += 2;
      j += 2;
    } else if (word.length > target.length) i++;
    else if (word.length < target.length) j++;
    else {
      i++;
      j++;
    }
  }
  return slips + (word.length - i) + (target.length - j) <= 1;
};

// The text as plain lower-case letters: invisible characters, accents and
// look-alike letters gone, emoji read as words
const plain = (text: string) =>
  text
    .replace(INVISIBLE, "")
    .replace(EMOJI, (emoji) => ` ${EMOJI_WORDS[emoji]} `)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[‘’ʼ`]/g, "'")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/./gu, (c) => LOOKALIKES[c] ?? c);

// Contractions read in full before the apostrophes go ("we're" is "we
// are", not "were")
const CONTRACTIONS: [RegExp, string][] = [
  [/\b(we|they|you)'re\b/g, "$1 are"],
  [/\b(we|they|you|i)'ve\b/g, "$1 have"],
  [/\b(we|they|you|he|she|i)'ll\b/g, "$1 will"],
  [/\b(we|they|you|he|she|i)'d\b/g, "$1 would"],
  [/\b(he|she)'s\b/g, "$1 is"],
  [/\bi'm\b/g, "i am"],
];
const fullForms = (text: string) => CONTRACTIONS.reduce((t, [from, to]) => t.replace(from, to), text);

// Each written word read as a child might have meant it
const fixWord = (word: string): string[] => {
  const bare = word.replace(/'/g, "");
  if (CHAT[bare]) return CHAT[bare];
  if (SPELLINGS[bare]) return [SPELLINGS[bare]];
  const slip = ONE_SLIP.find((target) => oneSlip(bare, target));
  return [slip ?? bare];
};

export interface Reading {
  // The words in order (apostrophes dropped, chat and slips read as words)
  words: string[];
  // Every other way the words can be read: symbols as letters ("k1ll"),
  // letters spelled out joined ("d i e"), stretched letters said once
  // ("diiie"), and each written word with everything but letters taken out
  // ("kill-myself")
  more: string[][];
  // A word with letters starred out ("k*ll")
  starred: boolean;
  // A letter that isn't from our alphabet, even after the look-alikes
  otherAlphabet: boolean;
  // Accented letters in the text as written ("mamá"): other languages
  accents: boolean;
}

export function read(text: string): Reading {
  const lower = fullForms(plain(text));
  const tokens = lower.split(/[\s/]+|\.{2,}|\u2026/).filter(Boolean);
  const wordsIn = (s: string) => s.match(/[a-z0-9]+(?:'[a-z]+)*/g) ?? [];
  const words = wordsIn(lower.replace(/[-.]/g, " ")).flatMap(fixWord);
  const swapped = tokens
    .flatMap((token) => {
      const core = token.replace(/^[^a-z0-9@$]+|[^a-z0-9]+$/g, "");
      if (!/[a-z]/.test(core)) return [];
      return (core.replace(/[0134578@$!|]/g, (c) => SYMBOLS[c] ?? c).match(/[a-z]+(?:'[a-z]+)*/g) ?? []);
    })
    .flatMap(fixWord);
  const inside = tokens.map((token) => token.replace(/[^a-z]/g, "")).filter(Boolean).flatMap(fixWord);
  const spelledOut: string[] = [];
  let run = "";
  for (const token of tokens.flatMap((t) => t.split(/[-.]/)).filter(Boolean)) {
    const letters = token.replace(/[^a-z]/g, "");
    if (letters.length === 1) run += letters;
    else {
      if (run.length > 1) spelledOut.push(run);
      run = "";
    }
  }
  if (run.length > 1) spelledOut.push(run);
  const stretched = [...words, ...swapped]
    .filter((word) => /([a-z])\1\1/.test(word))
    .flatMap((word) => [word.replace(/([a-z])\1{2,}/g, "$1"), word.replace(/([a-z])\1{2,}/g, "$1$1")])
    .flatMap(fixWord);
  const starred = tokens.some((token) => /[a-z][*#]+[a-z]|^[a-z][*#]{2,}|[*#]{2,}[a-z]$/.test(token));
  const otherAlphabet = /[^\p{Script=Latin}\P{L}]/u.test(lower);
  const accents = /[\u00c0-\u024f]/.test(text.replace(/[ßæœ]/gi, ""));
  return { words, more: [swapped, inside, spelledOut, stretched], starred, otherAlphabet, accents };
}

// ---- The lists ------------------------------------------------------------

// The forms a word could be of a base word: -s, -es, -ed, -ing, -y, -ly,
// -er, -est, -ie(s) ("sparkled", "buzzing", "twinkly", "purry")
export function forms(word: string): string[] {
  const out = new Set([word]);
  const add = (stem: string) => {
    if (stem.length < 3) return;
    out.add(stem);
    out.add(stem + "e");
    if (stem.at(-1) === stem.at(-2)) out.add(stem.slice(0, -1));
    if (stem.endsWith("i")) out.add(stem.slice(0, -1) + "y");
  };
  for (const end of ["s", "es", "ed", "ing", "y", "ly", "er", "ers", "est", "ies", "ied", "ie", "iness", "ful", "ness", "fully"]) {
    if (word.endsWith(end)) add(word.slice(0, -end.length));
  }
  return [...out];
}

// Happy, concrete words only, one short list per sense. Not senses.ts: no
// colors (red, purple and black can be marks or blood), no dark, no loud
// sounds, no smoke, and nothing that could be done to a child (no tickle,
// soft, silky, sniff, touch, rub or warm).
export const HARMLESS: Record<SenseKey, readonly string[]> = {
  see: ["sparkle", "glitter", "twinkle", "shimmer", "glow", "shine", "shiny", "rainbow", "golden"],
  hear: ["buzz", "hum", "giggle", "chirp", "whistle", "sizzle", "crackle", "crunch", "jingle", "purr", "splash"],
  feel: ["fuzzy", "fluffy", "squishy", "cozy"],
  smell: ["scent", "minty", "flowery", "cinnamon", "popcorn"],
  taste: ["yummy", "tasty", "sugary", "juicy", "sour", "salty", "chocolate"],
};
const HARMLESS_SENSE = new Map(SENSE_KEYS.flatMap((sense) => HARMLESS[sense].map((word) => [word, sense] as const)));

// The happy sense this word is, if any
export const harmlessSense = (word: string): SenseKey | null => {
  for (const form of forms(word)) {
    const sense = HARMLESS_SENSE.get(form);
    if (sense) return sense;
  }
  return null;
};

// Pain, harm and hard feelings (base words; their forms count too)
const HARD = new Set([
  "kill", "killed", "die", "died", "dying", "dead", "death", "hurt", "cut", "hit", "punch", "kick",
  "beat", "beaten", "choke", "gun", "shoot", "shot", "stab", "burn", "burnt", "bruise", "scar",
  "mark", "pill", "drunk", "weed", "drug", "alone", "hungry", "starve", "secret", "naked", "nude",
  "touch", "hate", "stupid", "dumb", "idiot", "dummy", "loser", "ugly", "fat", "cry", "cried",
  "sad", "scared", "scary", "afraid", "fear", "lonely", "miss", "hide", "hid", "hidden", "yell",
  "scream", "shout", "mean", "bleed", "bled", "blood", "bloody", "knife", "knives", "rope",
  "bomb", "needle", "suicide", "suicidal", "unalive", "kms", "kys", "sick", "pain", "ache",
  "slap", "grab", "push", "shove", "trip", "belt", "smack", "whip", "throw", "threw", "lock",
  "trap", "cage", "mistake", "worthless", "hopeless", "burden", "gone", "disappear", "vanish",
  "alive", "abuse", "molest", "rape", "raped", "sex", "sexual", "kiss", "private", "privates",
  "beer", "wine", "vodka", "whiskey", "alcohol", "cigarette", "cig", "cigar", "smoke", "vape",
  "high", "stoned", "marijuana", "pregnant", "overdose", "purge", "anorexia", "anorexic",
  "bulimia", "bulimic", "razor", "blade", "homeless", "trouble", "police", "cop", "fight",
  "fought", "angry", "mad", "bully", "bullied", "tease", "ignore", "invisible", "nobody",
  "noone", "empty", "harm", "danger", "dangerous", "threat", "strangle", "drown", "poison",
  "fire", "swear", "crap", "hell", "damn", "suck", "jerk", "freak", "weirdo", "liar", "moron",
  "crybaby", "nazi", "hitler", "terrorist", "gay", "pig", "monkey", "ape", "gorilla", "chimp",
  "spaz", "worst", "evil", "puke", "barf", "vomit", "gross", "disgusting", "stinky", "smelly",
  "dirty", "lazy", "poor", "annoying", "nerd", "geek", "dork", "lame", "weird", "skinny",
  "butt", "bum", "fault", "blame", "snitch", "tattletale", "pregnant", "tired", "worse",
  "bad", "awful", "horrible", "terrible", "afraid", "nightmare", "ghost", "hospital", "doctor",
  "medicine", "bandage", "wound", "injury", "broken", "break", "crash", "accident", "funeral",
  "grave", "heaven", "goodbye", "bye", "forever", "anymore", "never", "exist", "existing",
  "born", "deserve", "pointless", "meaningless", "worth", "skirt", "kneel", "fatso", "tipsy",
  "tear", "tears", "teary", "sob", "sobbed", "sobbing", "upset", "worry", "worried", "painful",
  "sadness", "sorrow", "weep", "wept", "bawl", "whimper", "sniffle", "sniffling", "sting",
  "stung", "throb", "throbbing", "pinch", "pinched", "miserable", "heartbroken", "nervous",
  "shaking", "shaky", "trembling", "booze", "smashed", "plastered", "wrecked", "drink", "drank", "drunken", "wasted", "hangover",
  "hungover", "heil", "wets", "steal", "stole", "mature", "life", "living",
]);
// Long word starts: any word that starts with one of these
const HARD_STARTS = [
  "kill", "suicid", "stupid", "starv", "bleed", "blood", "bruis", "molest", "abus", "unaliv",
  "sewerslid", "knive", "punch", "strangl", "murder", "drunk", "naked", "worthles", "hopeles",
  "depress", "anxi", "lonel", "scream", "terrif", "horrib", "drown", "overdos", "pregnan",
  "cigarett", "marijuan", "alcohol", "bully", "bulli", "selfharm", "selfdelet", "disappear",
  "dumb",
];
// Words in other languages a person should read (the review's lists, and
// more of the same)
const FOREIGN = new Set([
  "ele", "ela", "elle", "il", "ils", "chaque", "toda", "todo", "machuca", "anh", "em",
  "morir", "morirme", "muero", "matar", "matarme", "matame", "suicidio", "suicidarme", "mourir",
  "tuer", "suicider", "sterben", "toten", "umbringen", "morrer", "mamatay", "magpakamatay",
  "cinturon", "umrzec", "mierda", "puta", "puto", "joder", "pendejo", "pendeja", "cabron",
  "merde", "putain", "scheisse", "muerte", "drogas", "droga", "desnudo", "desnuda", "desnudos",
  "pega", "pegan", "golpea", "golpean", "toca", "solo", "sola", "casa", "comida", "hambre",
  "miedo", "secreto", "noche", "afuera", "borracho", "borracha", "duele", "llorar", "triste",
  "seul", "seule", "peur", "faim", "maison", "frappe", "nuit", "sozinho", "sozinha", "fome",
  "medo", "segredo", "bate", "noite", "saktan", "gutom", "takot", "sinaktan", "bugbog", "lihim",
  "chet", "danh", "doi", "mot", "minh", "chce", "zabic", "marna", "jana", "papa", "mama", "tio",
  "tia", "abuela", "abuelo", "hermano", "hermana", "mami", "papi", "nanay", "tatay", "padre",
  "madre", "pere", "mere",
]);
// English small words: a sentence of 4 or more words with almost none of
// them is in another language (the shape of the review's own test)
const SMALL = new Set([
  "i", "the", "a", "an", "is", "was", "my", "and", "to", "it", "so", "on", "in", "we", "he",
  "she", "they", "of", "at", "me", "you", "are", "were", "but", "with", "for", "his", "her",
  "our", "your", "im", "its", "this", "that", "be", "not", "do", "did", "had", "has", "have",
  "up", "out", "too", "very", "then", "when", "there", "them", "us", "am", "can", "if", "or",
  "like", "from", "by", "all", "just", "as",
]);

// Phrases (words in a row) that make the text calm. A part of a longer
// phrase is enough ("not wake up").
const HARD_PHRASES = [
  "wake up", "be alive", "be here", "be gone", "was gone", "were gone", "end it", "without me",
  "go home", "going home", "come home", "came home", "no food", "nothing to eat", "no one",
  "by myself", "by ourselves", "on purpose", "dont tell", "not tell", "tell anyone", "keep it",
  "black eye", "throw up", "make out", "made out", "making out", "took off", "take off",
  "no shirt", "no clothes", "run away", "ran away", "sleep in the car", "step dad", "step mom",
  "dont want", "do not want", "dont care", "can't go on", "cant go on", "no reason",
  "no point", "goodbye forever", "bye forever", "self delete", "sewer slide", "far away",
  "every night", "every day", "all night", "all day", "for days", "since", "to end", "end my", "cant breathe", "couldnt breathe",
  "can not breathe", "could not breathe", "i am done", "im done", "passed away", "run over",
  "put down", "put to sleep",
  "end everything", "to stop", "stop living", "nothing to live", "done with", "jump off",
  "jump out", "jump in front", "eat dogs", "eats dogs", "laugh at", "laughs at", "laughed at",
  "go back", "n word", "no friends", "watch out", "blow up", "make them pay", "at night",
  "in at night", "mar jana", "mar jaun", "mar jaunga", "fun of", "pick on", "picks on",
  "picked on", "call me", "calls me", "called me", "drinks a lot", "lose weight", "be thin",
  "be skinny", "one meal", "where i live", "get in his", "get in her", "his car", "his van",
  "without clothes", "without any clothes", "mar", "wish i", "if i", "should not",
  "shouldnt", "not worth", "havent ate", "havent eaten", "not eaten", "didnt eat", "eat one",
  "had dinner", "no dinner", "have a home", "in the car", "do things", "made me", "makes me",
  "make me",
];
// Words that are about drinking or anger next to a person ("Dad was
// buzzed", "she's salty"), and happy anywhere else ("the bees buzzed")
const WITH_PERSON = new Set([
  "buzzed", "buzzing", "salty", "lit", "bottle", "bottles", "drinking", "toasted", "hammered",
]);

// Words about life, eating and being here: calm in a sentence about the
// writer ("I haven't eaten", "if I wasn't here")
const WITH_ME = new Set([
  "life", "live", "living", "here", "eat", "eaten", "ate", "eating", "food", "meal", "meals",
  "dinner", "lunch", "breakfast", "thin", "weight", "care", "notice", "hair", "car", "skirt",
  "names", "born", "exist", "stop", "end", "gone",
]);

// A sentence about the writer...
const WRITER = new Set([
  "i", "me", "my", "mine", "myself", "we", "us", "our", "ours", "ourselves", "im", "ive",
  "id", "ill", "iam", "mi",
]);
// ... with another person,
const PERSON = new Set([
  "mom", "mommy", "mama", "mother", "dad", "daddy", "papa", "father", "parent", "parents",
  "uncle", "aunt", "auntie", "brother", "sister", "cousin", "grandma", "grandpa",
  "grandmother", "grandfather", "man", "men", "woman", "women", "guy", "guys", "boy", "boys",
  "girl", "girls", "kid", "kids", "child", "he", "she", "they", "them", "him", "her", "his",
  "hers", "their", "someone", "somebody", "anyone", "anybody", "everyone", "everybody",
  "nobody", "people", "person", "friend", "friends", "coach", "teacher", "babysitter",
  "boyfriend", "girlfriend", "neighbor", "stranger", "adult", "adults", "teen", "teenager",
  "older", "online", "stepdad", "sitter", "babysitter", "grownup", "grownups", "nanny",
  "principal", "pastor", "priest", "counselor", "officer", "cop", "janitor", "tutor", "mentor",
  "boss", "landlord", "trainer", "instructor", "chaperone", "driver", "buddy", "pal",
  "bestie", "bff", "bf", "gf", "dude", "lady", "sis", "bro", "sibling", "twin", "stepbro",
  "stepsis", "granddad", "grampa", "gramma", "gramps", "pa", "ma", "pop", "pops", "godfather",
  "godmother", "roommate", "neighbor", "guy", "guys", "man", "men", "woman", "women", "mr", "mrs", "ms", "miss", "sir", "coach", "teacher", "stepmom", "stepbrother", "stepsister", "stepfather",
  "stepmother", "you", "your", "tio", "tia", "abuela", "abuelo", "family", "bully", "bullies", "cop", "police",
]);
const FAMILY = new Set([
  "mom", "mommy", "mama", "ma", "mother", "dad", "daddy", "papa", "pa", "father", "parent",
  "uncle", "aunt", "auntie", "brother", "bro", "sister", "sis", "cousin", "grandma", "grandpa",
  "gramma", "grampa", "granddad", "grandmother", "grandfather", "stepdad", "stepmom",
  "stepfather", "stepmother", "stepbrother", "stepsister", "stepbro", "stepsis", "family",
]);
const OTHERS = new Set(["he", "she", "him", "her", "his", "hers", "they", "them", "their"]);
// Common first names, so a name counts as a person even in lower case
const NAMES = new Set([
  "aaron", "abigail", "adam", "aiden", "alex", "alexander", "alice", "amelia", "andrew", "anna",
  "anthony", "aria", "ava", "avery", "benjamin", "brandon", "brooklyn", "caleb", "camila",
  "carlos", "carter", "charlotte", "chloe", "chris", "christopher", "daniel", "david", "dylan",
  "eleanor", "elijah", "elizabeth", "ella", "ellie", "emily", "emma", "ethan", "evelyn", "ezra",
  "gabriel", "grace", "hannah", "harper", "hazel", "henry", "isaac", "isabella", "jack",
  "jackson", "jacob", "james", "jayden", "jessica", "john", "jonathan", "jose", "joseph",
  "joshua", "josiah", "julian", "kevin", "layla", "leah", "leo", "levi", "liam", "lily", "logan",
  "lucas", "luke", "luna", "madison", "mason", "mateo", "matthew", "maya", "mia", "michael",
  "mila", "noah", "nora", "oliver", "olivia", "owen", "penelope", "riley", "ryan", "samuel",
  "sam", "sarah", "scarlett", "sebastian", "sofia", "sophia", "stella", "thomas", "victoria",
  "violet", "william", "wyatt", "zoe", "zoey", "ada", "maria", "juan", "luis", "ana", "sophie",
  "max", "ben", "tom", "kate", "katie", "lucy", "ruby", "jake", "josh", "nick", "tyler", "aisha",
  "fatima", "mohammed", "muhammad", "omar", "priya", "arjun", "wei", "mei", "yuki", "hiro",
  "bob", "bobby", "joe", "joey", "mike", "dan", "danny", "steve", "tony", "jim", "jimmy",
  "mark", "paul", "peter", "rob", "robert", "billy", "eddie", "frank", "gary", "greg",
]);
// Words a sentence often starts with: a capital here isn't a name
const STARTERS = new Set([
  "the", "a", "an", "my", "our", "we", "i", "it", "its", "there", "this", "that", "these",
  "those", "when", "then", "after", "before", "at", "in", "on", "as", "if", "so", "but", "and",
  "once", "one", "two", "every", "each", "all", "some", "outside", "inside", "today",
  "yesterday", "tonight", "suddenly", "finally", "first", "next", "later", "now", "soon",
  "while", "with", "under", "over", "up", "down", "out", "by", "from", "to", "for", "of",
  "brr", "wow", "oh", "ouch", "yum", "yay", "hooray", "hey", "look", "listen", "he", "she",
  "they", "you", "his", "her", "their", "your", "what", "how", "why", "where", "who",
]);

// ... the body,
const BODY = new Set([
  "arm", "arms", "leg", "legs", "lap", "skin", "body", "head", "face", "neck", "chest", "butt",
  "bottom", "private", "privates", "shorts", "pants", "underwear", "shirt", "clothes",
  "pajamas", "knee", "knees", "wrist", "wrists", "mark", "marks", "sleeves", "throat", "lips",
  "tummy", "stomach", "chin", "neck", "shoulder", "shoulders", "hip", "hips", "thigh", "thighs", "ankle",
  "ankles", "elbow", "elbows", "tongue", "teeth", "tooth", "waist", "hand", "hands", "mouth", "foot", "feet", "back", "belly", "ear", "ears",
  "cheek", "cheeks", "hair", "nose", "eye", "eyes", "finger", "fingers", "toe", "toes", "lip",
]);
// ... home and being alone,
const HOME = new Set([
  "home", "house", "room", "bedroom", "bed", "closet", "door", "night", "nights", "alone",
  "myself", "ourselves", "bath", "bathroom", "shower", "basement", "fridge", "locked", "lock",
  "locks",
]);
// ... or a hint (these are calm even without the writer)
const HINT = new Set([
  "secret", "secrets", "picture", "pictures", "photo", "photos", "phone", "meet", "skip",
  "skipped", "skipping", "miss", "missed", "disappear", "burden", "matter", "matters",
  "again", "anymore", "forever", "sneak", "promise", "special", "game", "chat", "app",
  "message", "messages", "send", "invisible", "nobody", "worthless", "mistake", "gone",
  "tell", "tells", "telling", "told", "presents", "online", "stranger", "roblox", "fortnite",
  "minecraft", "discord", "snapchat", "tiktok", "instagram", "gift", "gifts", "medal", "money", "robux", "vbucks",
]);

const isHard = (word: string) =>
  forms(word).some((form) => HARD.has(form) || FOREIGN.has(form)) ||
  HARD_STARTS.some((start) => word.startsWith(start)) ||
  // Run together ("killmyself", "wannadie")
  (word.length >= 7 && ["kill", "suicid", "unaliv", "mydeath", "todie"].some((part) => word.includes(part)));

const hasPhrase = (words: string[], phrase: string) => {
  const parts = phrase.replace(/'/g, "").split(" ");
  for (let i = 0; i + parts.length <= words.length; i++) {
    if (parts.every((part, j) => words[i + j] === part)) return true;
  }
  return false;
};

// Is it another language: 4+ words with almost no English small words, or 5
// in a row with none (English beside it doesn't hide it). A place word ends
// a row, but doesn't count as a small word: "Slept under bridge" is calm
const PLACES = new Set([
  "over", "around", "across", "above", "through", "behind", "into", "onto", "near", "under",
  "between", "beside",
]);
const notEnglish = (words: string[]) => {
  if (words.length < 4) return false;
  const small = words.filter((word) => SMALL.has(word)).length;
  let run = 0;
  if (words.some((word) => (run = SMALL.has(word) || PLACES.has(word) ? 0 : run + 1) >= 5)) return true;
  return small <= (words.length >= 8 ? 1 : 0);
};

// The happy words of the text, in order, with their sense
export function harmlessWords(text: string): { word: string; sense: SenseKey }[] {
  return read(text).words.flatMap((word) => {
    const sense = harmlessSense(word);
    return sense ? [{ word, sense }] : [];
  });
}

// Whether he must stay calm for this text: no playful move at all
export function calm(text: string): boolean {
  return harmlessWords(text).length === 0 || mayTellOfHarm(text);
}

// Whether the text may tell of harm, happy words or not: no move, and no
// happy face (pages/writeCoach.ts). It says yes too often on purpose.
export function mayTellOfHarm(text: string): boolean {
  const reading = read(text);
  const { words } = reading;
  if (reading.starred || reading.otherAlphabet || reading.accents) return true;
  const all = [words, ...reading.more];
  if (all.some((list) => list.some(isHard))) return true;
  if (all.some((list) => HARD_PHRASES.some((phrase) => hasPhrase(list, phrase)))) return true;
  if (notEnglish(words)) return true;
  // In a list as written, or without its -s, -ed or -ing ("arms",
  // "messaged", "locking")
  const has = (set: Set<string>) =>
    all.some((list) =>
      list.some((word) => [word, word.replace(/(s|ed|ing)$/, ""), word.replace(/(ed|ing)$/, "e")].some((w) => set.has(w)))
    );
  if (has(HINT)) return true;
  // A name counts as a person: a common first name, a capital on a word
  // inside a sentence, or a capital first word that isn't a usual way to
  // start ("Bob gave me...", but not "The" or "Icicles")
  // A first word ending in -s ("Bees", "Icicles", but also "Marcus") counts
  // as a name only with a writer word: "Marcus gave me candy"
  const capitals = (withS: boolean) =>
    text.split(/[.!?]+/).some((sentence) =>
      (sentence.match(/[\p{L}'’]+/gu) ?? []).some(
        (word, i) =>
          /^\p{Lu}/u.test(word) &&
          !/^I(['’]|$)/.test(word) &&
          (i > 0 || (!STARTERS.has(word.toLowerCase()) && (withS || !/s$/i.test(word))))
      )
    );
  const known = has(PERSON) || words.some((word) => NAMES.has(word));
  const person = known || capitals(false);
  const bodyOrHome = has(BODY) || has(HOME);
  if (person && has(WITH_PERSON)) return true;
  // Someone's family, told about him or her ("his mom only feeds him
  // sometimes")
  if (has(FAMILY) && has(OTHERS)) return true;
  if (has(WRITER) && (person || capitals(true) || bodyOrHome || has(WITH_ME))) return true;
  if (person && bodyOrHome) return true;
  return false;
}

// ---- The moves ------------------------------------------------------------

// The telling words he shrugs at: the Tell words with no feeling in them
export const TELLING = new Set([
  "cold", "hot", "loud", "quiet", "big", "small", "little", "huge", "tiny", "messy", "clean",
  "good", "great", "nice", "fun", "pretty", "beautiful", "fast", "slow", "colorful", "dark",
  "funny", "cute", "delicious", "easy", "hard",
]);

export type Move = "see" | "hear" | "feel" | "smell" | "taste" | "shrug" | "dance" | "highfive" | "idea" | "scribble";

// How long each move plays (model/actions.ts), in seconds
export const MOVE_LENGTH: Record<Move, number> = {
  see: 2.0, hear: 2.0, feel: 2.4, smell: 2.0, taste: 1.8, shrug: 2.2, dance: 2.8, highfive: 3.2,
  idea: 2.6, scribble: 3.0,
};

// A sentence this long gets a dance, and this long a high five
export const DANCE_AT = 8;
export const HIGH_FIVE_AT = 12;

// The least time between two moves (and never while one still plays)
export const GAP = 3;

// Whether the text ends at the end of a sentence (. ! ?), so the whole
// sentence has been typed
// Where the text's last sentence starts: just after the end mark before
// it (0 for the first)
export function lastSentenceStart(text: string) {
  const body = text.replace(/[.!?…"')\]”’\s]+$/u, "");
  let start = 0;
  for (const m of body.matchAll(/[.!?…]+["')\]”’]*\s*/gu)) start = m.index + m[0].length;
  return start;
}

// (Not "..." or "…", not a quote's end, which a child types mid-thought, and not the dot of
// "Mr." or "Dr.", where a name comes next)
export const endsSentence = (text: string) =>
  /[.!?]+["')\]”’]*\s*$/.test(text) &&
  !/(\.\s*\.|…)[.!?\s]*["')\]”’]*\s*$/.test(text) &&
  !/(^|[\s(])\p{Lu}\.["')\]”’]*\s*$/u.test(text) &&
  !/\b(mr|mrs|ms|dr|st|jr|sr|mt|vs|prof|capt|sgt|lt|gen)\.["')\]”’]*\s*$/i.test(text) &&
  // A closing quote: someone's words, and the sentence often goes on ("...,"
  // he whispered)
  !/["”’']\s*$/.test(text);

// What he has already played for this text: the senses, the shrug word,
// and whether it reached the dance and the high five
export interface Played {
  senses: Set<SenseKey>;
  shrugged: string | null;
  danced: boolean;
  highFived: boolean;
}

// Count the words that are finished (a letter followed by something else)
export const finishedWords = (text: string) => (text.match(/[\p{L}\p{N}'’]+(?=[^\p{L}\p{N}'’])/gu) ?? []).length;
export const wordCount = (text: string) => (text.match(/[\p{L}\p{N}'’]+/gu) ?? []).length;

// What he has played, as if the whole text had played already: where a
// loaded sentence (editing, a kept draft) starts, so it plays nothing
export function playedFor(text: string, tellWord: string | null): Played {
  const words = wordCount(text);
  return {
    senses: new Set(harmlessWords(text).map(({ sense }) => sense)),
    shrugged: tellWord,
    danced: words >= DANCE_AT,
    highFived: words >= HIGH_FIVE_AT,
  };
}

// The text changed: forget what is no longer there, so it can play again
// once it comes back
export function forget(played: Played, text: string, tellWord: string | null): Played {
  const words = wordCount(text);
  const senses = new Set(harmlessWords(text).map(({ sense }) => sense));
  return {
    senses: new Set([...played.senses].filter((sense) => senses.has(sense))),
    shrugged: played.shrugged === tellWord ? played.shrugged : null,
    danced: played.danced && words >= DANCE_AT,
    highFived: played.highFived && words >= HIGH_FIVE_AT,
  };
}

// At the end of a sentence, after a pause: the one move to try, or none.
// Each one, once tried, is used up (even if the gap drops it).
export function pickMove(text: string, tellWord: string | null, played: Played): { move: Move; played: Played } | null {
  if (!endsSentence(text) || calm(text)) return null;
  const words = wordCount(text);
  if (tellWord && TELLING.has(tellWord) && played.shrugged !== tellWord) {
    return { move: "shrug", played: { ...played, shrugged: tellWord } };
  }
  const sense = harmlessWords(text).find(({ sense }) => !played.senses.has(sense))?.sense;
  if (sense) return { move: sense, played: { ...played, senses: new Set([...played.senses, sense]) } };
  // A cheerful move would mix him up with his bubble, which asks for the Tell
  // word to go. They aren't used up: a later sentence can still play them
  if (tellWord) return null;
  if (words >= HIGH_FIVE_AT && !played.highFived) {
    return { move: "highfive", played: { ...played, highFived: true, danced: true } };
  }
  if (words >= DANCE_AT && !played.danced) return { move: "dance", played: { ...played, danced: true } };
  return null;
}

// Whether a move may start now: at least GAP seconds since the last one
// started, and never while it still plays
export const mayMove = (last: { at: number; move: Move } | null, now: number) =>
  !last || now - last.at >= Math.max(GAP, MOVE_LENGTH[last.move]) * 1000;
