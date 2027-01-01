import { pickFact, pickTip } from "../reviewer/picks.js";
import { checkRules, hasNameDetails } from "../reviewer/rules.js";
import { inDictionaryLowerCase } from "../reviewer/spelling.js";

// Well-known characters whose full name the rules stop as a real person's,
// and the name to write instead. Only names everyone still knows when they're
// short: a Tell that asks for an allusion wants a story or hero everyone
// knows, and "like Peter" names no one (tasks/story-names-plan.md).
export const STORY_NAMES: Record<string, string> = {
  "Clark Kent": "Superman",
  "Bruce Wayne": "Batman",
  "Peter Parker": "Spider-Man",
  "Bruce Banner": "Hulk",
  "Carol Danvers": "Captain Marvel",
  "Sherlock Holmes": "Sherlock",
  "Ebenezer Scrooge": "Scrooge",
  "Huck Finn": "Huck",
  "Huckleberry Finn": "Huck",
  "Coraline Jones": "Coraline",
  "Mirabel Madrigal": "Mirabel",
  "Annabeth Chase": "Annabeth",
  "Bart Simpson": "Bart",
  "Homer Simpson": "Homer",
  "Albert Einstein": "Einstein",
  "Harry Houdini": "Houdini",
  "Sponge Bob": "SpongeBob",
};

// Characters with no short name that's still known ("Snow", "Robin"): words
// to write instead. The rules keep stopping the name, as the owner chose
// (Jan 1: "Keep rule, clearer tip").
export const STORY_WORDS: Record<string, string> = {
  "Snow White": "the princess from the seven dwarfs story",
  "Robin Hood": "the hero of Sherwood Forest",
  "Iron Man": "the hero in the iron suit",
  "Mary Poppins": "the nanny with the magic umbrella",
};

// No one's name, but the rules read "Eve" as one, and the owner keeps them so:
// less strict here could cost a worry (tasks/better-tips-plan.md, number 5)
const HOLIDAY = "Christmas Eve";
const HOLIDAY_WORDS = "the night before Christmas";

const SHORT = new Map(Object.entries({ ...STORY_NAMES, ...STORY_WORDS, [HOLIDAY]: HOLIDAY_WORDS }).map(([full, short]) => [full.toLowerCase(), short]));
const shortOf = (written: string) => SHORT.get(written.toLowerCase().replace(/\s+/g, " "))!;
const FULL = new RegExp(`(?<![\\p{L}-])(?:${[...SHORT.keys()].join("|").replace(/ /g, "\\s+")})(?![\\p{L}-])`, "giu");

// "Snow White Garcia" could be a real child, and her last name would stay
// when the words go in ("... story Garcia"), where the rules don't see it. So
// with a name from STORY_WORDS in the sentence, each name must be followed by
// an everyday word written small ("Snow White ran"), or by no word.
const LAST_NAME_STARTS = new Set(["von", "van", "de", "del", "della", "der", "den", "di", "da", "dos", "du", "la", "le", "el", "al", "bin", "ibn", "ben", "st", "ter", "ten"]);
const inWords = (name: string) => Object.values(STORY_WORDS).includes(shortOf(name));
// "snow white hills" is no one's name: those four need both capitals
const isName = (name: string) => !inWords(name) || /^\p{Lu}.*\s\p{Lu}/u.test(name);
const maybeLastName = (show: string, names: RegExpMatchArray[]) =>
  names.some((name) => inWords(name[0])) &&
  names.some((name) => {
    const next = show.slice(name.index! + name[0].length).match(/^[\s\p{Cf}]+([\p{L}\p{M}'’-]+)/u)?.[1];
    return next !== undefined && (!/^\p{Ll}/u.test(next) || LAST_NAME_STARTS.has(next) || !inDictionaryLowerCase(next.replace(/’/g, "'")));
  });

// The privacy tip's words for a sentence stopped only for such a name, or
// undefined to keep today's words: anything else the rules find, now or once
// the names are short, matters more. The rules themselves don't change, and
// nor does what a teacher is told.
export const storyNameTip = (tell: string, show: string): string | undefined => {
  const names = [...show.matchAll(FULL)].filter((name) => isName(name[0]));
  const first = names[0]?.[0];
  if (!first || maybeLastName(show, names)) return undefined;
  const now = checkRules(tell, show);
  const onlyDetails = now.outcome === "hold" ? now.reasons.every((reason) => reason === "personal-details") : hasNameDetails(show);
  const short = show.replace(FULL, (name) => (isName(name) ? shortOf(name) : name));
  if (!onlyDetails || checkRules(tell, short).outcome !== "pass" || hasNameDetails(short)) return undefined;
  if (shortOf(first) === HOLIDAY_WORDS) return `Write "${HOLIDAY_WORDS}" instead. Leave out other private things too.`;
  // Not one of the stories this Tell gives: the short name would only come back
  if (pickFact(tell, short).pick === "no") return `"${first}" looks like a full name. ${pickTip(tell, short)} Leave out other private things too.`;
  const say = inWords(first) ? `Write "${shortOf(first)}" instead.` : `Just write "${shortOf(first)}".`;
  return `"${first}" looks like a full name. ${say} Leave out other private things too.`;
};
