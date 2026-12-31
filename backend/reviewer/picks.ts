// The stories and heroes an allusion Tell gives to pick from
// (public/tellList.ts, `picks`), found in a child's sentence by code: whole
// words, no AI (tasks/allusion-picks-plan.md).
import type { Pick } from "../contract/api.js";
import tellList from "../public/tellList.js";

// Other ways to write a pick, so a child who writes about the right story
// isn't sent back for its name. ("Sponge Bob", with its capitals, reads as a
// full name: its tip says to write "SpongeBob", utils/storyNames.ts)
export const ALSO: Record<string, string[]> = {
  Superman: ["Super Man", "Kryptonite"],
  Batman: ["Bat Man"],
  SpongeBob: ["Sponge Bob"],
  "Scooby-Doo": ["Scooby"],
  "Dr. Dolittle": ["Dolittle"],
  "the Wild Robot": ["Roz"],
  Odysseus: ["Odyssey"],
  Dorothy: ["Oz"],
  "Beauty and the Beast": ["Belle", "the Beast"],
  Wonderland: ["Alice"],
  "the Batcave": ["Bat Cave"],
  "Peter Pan": ["Neverland", "Lost Boys", "Lost Boy"],
  "Baby Yoda": ["Grogu"],
  "Winnie the Pooh": ["Pooh"],
};
// Everyday words too, so only with their capitals: "a toothless monster" and
// "a winter wonderland" name nothing
const NEEDS_CAPITALS = new Set(["Super Man", "Bat Man", "Toothless", "Wild Things", "Wonderland", "Alice", "Oz", "Belle", "the Beast", "Bat Cave", "Lost Boys", "Lost Boy"]);

// Accents and curly quotes don't matter, nor do hyphens, dots and spaces
// ("Scooby Doo", "spiderman", "Wall E")
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").replace(/[’‘]/g, "'");
const BREAK = /[\s.·•–-]+/;
const escaped = (word: string) => word.replace(/[^\p{L}\p{N}]/gu, "\\$&");
interface Form { pick: Pick; form: string; find: RegExp; capitals: boolean }
const formsOf = (pick: Pick): Form[] =>
  [pick.name.replace(/^the /, ""), ...(ALSO[pick.name] ?? [])].map((form) => ({
    pick,
    form,
    capitals: NEEDS_CAPITALS.has(form),
    find: new RegExp(`(?<![\\p{L}\\p{N}])${plain(form).split(BREAK).filter(Boolean).map(escaped).join(`${BREAK.source.slice(0, -1)}*`)}(?:'?s|')?(?![\\p{L}\\p{N}])`, "giu"),
  }));
const FORMS = new Map(tellList.flatMap(({ tell, picks }) => (picks ? [[tell, picks.flatMap(formsOf)] as const] : [])));

const hasCapitals = (found: string, form: string) =>
  found.split(BREAK).every((word, at) => /^the$/i.test(form.split(" ")[at]) || /^\p{Lu}/u.test(word));

// The Tell's picks found in the sentence, and one that only misses its
// capitals; undefined when the Tell gives none
export const picksIn = (tell: string, show: string): { found: Pick[]; lower?: string } | undefined => {
  const forms = FORMS.get(tell);
  if (!forms) return undefined;
  const text = plain(show);
  const found = new Set<Pick>();
  let lower: string | undefined;
  for (const { pick, form, find, capitals } of forms) {
    const all = text.match(find) ?? [];
    if (all.some((words) => !capitals || hasCapitals(words, form))) found.add(pick);
    else if (all.length) lower ??= form;
  }
  return { found: [...found], ...(lower ? { lower } : {}) };
};

// ... as a fact for the decider: only on a Tell that gives picks
export const pickFact = (tell: string, show: string): { pick?: "yes" | "no" } => {
  const picks = picksIn(tell, show);
  return picks ? { pick: picks.found.length ? "yes" : "no" } : {};
};

const listed = (names: string[]) => `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

// What the "allusion" tip says on a Tell that gives picks; undefined keeps
// its own words
export const pickTip = (tell: string, show: string): string | undefined => {
  const picks = picksIn(tell, show);
  if (!picks) return undefined;
  if (picks.found.length) return `Show how it’s like ${picks.found[0].name}. What is the same?`;
  const these = `se one of these: ${listed(tellList.find((t) => t.tell === tell)!.picks!.map(({ name }) => name))}.`;
  // (It may be an everyday word: "a toothless monster")
  return picks.lower ? `If you mean ${picks.lower}, use a capital. Or u${these}` : `U${these}`;
};
