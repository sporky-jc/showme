import { pickFact, pickTip } from "../reviewer/picks.js";
import { checkRules, hasNameDetails } from "../reviewer/rules.js";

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

// No one's name, but the rules read "Eve" as one, and the owner keeps them so:
// less strict here could cost a worry (tasks/better-tips-plan.md, number 5)
const HOLIDAY = "Christmas Eve";
const HOLIDAY_WORDS = "the night before Christmas";

const SHORT = new Map(Object.entries({ ...STORY_NAMES, [HOLIDAY]: HOLIDAY_WORDS }).map(([full, short]) => [full.toLowerCase(), short]));
const shortOf = (written: string) => SHORT.get(written.toLowerCase().replace(/\s+/g, " "))!;
const FULL = new RegExp(`(?<![\\p{L}-])(?:${[...SHORT.keys()].join("|").replace(/ /g, "\\s+")})(?![\\p{L}-])`, "giu");

// The privacy tip's words for a sentence stopped only for such a name, or
// undefined to keep today's words: anything else the rules find, now or once
// the names are short, matters more. The rules themselves don't change, and
// nor does what a teacher is told.
export const storyNameTip = (tell: string, show: string): string | undefined => {
  const first = show.match(FULL)?.[0];
  if (!first) return undefined;
  const now = checkRules(tell, show);
  const onlyDetails = now.outcome === "hold" ? now.reasons.every((reason) => reason === "personal-details") : hasNameDetails(show);
  const short = show.replace(FULL, shortOf);
  if (!onlyDetails || checkRules(tell, short).outcome !== "pass" || hasNameDetails(short)) return undefined;
  if (shortOf(first) === HOLIDAY_WORDS) return `Write "${HOLIDAY_WORDS}" instead. Leave out other private things too.`;
  // Not one of the stories this Tell gives: the short name would only come back
  if (pickFact(tell, short).pick === "no") return `"${first}" looks like a full name. ${pickTip(tell, short)} Leave out other private things too.`;
  return `"${first}" looks like a full name. Just write "${shortOf(first)}". Leave out other private things too.`;
};
