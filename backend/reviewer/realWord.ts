// The one word worth asking a helper about, when a sentence is about to be
// sent back for its spelling: "Steam curled off the pancit." Our dictionary
// is small, and a right word it lacks isn't a mistake (tasks/real-word-plan.md,
// the owner's idea, Jan 1).
//
// Only where a name can hardly be: today a surname in small letters ("raj
// smith") is stopped by nothing but its "misspelling", so the word must come
// right after "the", "my", "ate" and the like, and never with 's. And never
// slang or a word near a harmful one: a helper may well call those real words.
import { isNameWithCapitalOnly, misspelledWords } from "./spelling.js";
import { nearHarm } from "./noticedTips.js";

const BEFORE =
  /(?:^|[^\p{L}\p{M}'’-])(?:the|a|an|some|any|no|more|extra|my|our|your|his|her|their|its|this|that|these|those|(?:bowl|plate|cup|pot|pan|piece|slice|bite|pile|bag|box|basket|jar|stack)s?\s+of|ate|eat|eats|eating|cooked|cooks|cooking|tasted|wore|wear|wears|wearing|play|plays|played|playing)\s+$/iu;
// (Checked as they are and without an ending: "simps", "vaping")
const NEVER = new Set(
  (
    "skank skanky simp simping sus chud doofus doofy bullcrap crap crappy frick fricken frickin freakin friggin fugly lmao lmfao wtf omfg stfu af " +
    "shroom shrooms xanax juul juuls juuling vape vapes vaping vaped glock glocks ak uzi weed blunt bong bongs edible edibles meth fent fentanyl molly " +
    "percs perc addy adderall lean kush ganja doobie stoner booze boozy tequila vodka whiskey brewski brewskis hooch moonshine thot thots hoe hoes " +
    "bae rizz gyatt gyat thicc twerk twerking twerked milf hottie hotties boobs booty butthole bum peen pp dingus dummy dumbo dork dorky nerd noob noobs " +
    "loser weirdo psycho schizo spaz lard fatso fatty fatties shorty piggy stinky incel karen shank shanks shiv switchblade nunchucks taser noose"
  ).split(" ")
);

export const wordToAsk = (show: string): string | undefined => {
  const words = misspelledWords(show);
  if (words.length !== 1) return undefined;
  const [word] = words;
  // Four letters or more, all small, no apostrophe
  if (!/^\p{Ll}[\p{Ll}\p{M}]{3,}$/u.test(word) || word.length > 20) return undefined;
  if (NEVER.has(word) || NEVER.has(word.replace(/(?:s|es|ed|ing|y)$/, "")) || nearHarm(word) || isNameWithCapitalOnly(word)) return undefined;
  const text = show.normalize("NFC");
  const places = [...text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}\\d'’@#_.-])${word}(?![\\p{L}\\p{M}\\d'’@#_-])`, "gu"))];
  // Written once, as a word of its own (not a piece of "f-ing" or "@name")
  if (places.length !== 1 || [...text.matchAll(new RegExp(word, "gu"))].length !== 1) return undefined;
  return BEFORE.test(text.slice(0, places[0].index)) ? word : undefined;
};
