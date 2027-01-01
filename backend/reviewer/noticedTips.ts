// Scribbles' tip, in words that fit the sentence (tasks/better-tips-plan.md):
// "Check how you spelled "wer"" for "Check your spelling", or "That's a
// simile" on a Tell that asks for a metaphor. Only the words a child reads
// change, as the page is read: what was decided, and the tip that's saved,
// stay the same. No AI; the words are written here, by people.
//
// Only for a tip Scribbles chose himself (controllers/routes.ts): a teacher
// who picked "Check your spelling" may mean another word.
import { wordToAsk } from "./realWord.js";
import type { Technique } from "../contract/api.js";
import tellList from "../public/tellList.js";
import { mechanicsIssues, type MechanicsIssue } from "./mechanics.js";
import { checkRules } from "./rules.js";
import { isNameWithCapitalOnly, misspelledWords } from "./spelling.js";
import { alliterationIn, hasSimile, onlyThan, sharesTwoSounds } from "./techniques.js";
import { CLEAN_UP_TIPS, type TipId } from "./tips.js";
import { FIRST_NAMES, SENSITIVE_WORDS, UNKIND_ANYWHERE, UNKIND_WORDS, UNSAFE_WORDS } from "./words.js";

// Our examples in tips.ts say a long wait is "a million years" and that the
// sun smiled: on the Tells about those very things, that's the answer. By
// the Tell's key (public/tellList.ts)
export const EXAMPLE_FOR: Partial<Record<number, string>> = {
  86: "Stretch it until it can't be true, like \"My shoes weigh more than a truck.\"",
  121: "Stretch it until it can't be true, like \"My shoes weigh more than a truck.\"",
  88: "Make the sun act like a person. What does it want to do?",
};

const listed = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0]);

// The only words a slip is said back for: plain ones, far from harm, from
// what's private and from names. A list of what NOT to say back always has
// gaps ("stabd", "xander petrovsky"); with this one, a slip it doesn't know
// just gets the tip's own words. Extend it with everyday words only.
const EVERYDAY = (
  "about across after again all almost along alone already also always and animal animals another answer any anything apple are around asked " +
  "away baby back backyard balloon balloons basketball be beach bear beautiful because bedroom been before began beginning behind being " +
  "believe below beneath beside best better between bicycle big birthday blanket blue book boots both bought branches bread breakfast " +
  "breath breathe breeze bright brightly bring brother brought brown bubbles build building built bus busy but butterfly buy called came " +
  "can cannot can't careful carried caught ceiling chair chattered chattering chilly chocolate climb climbed climbing closed clothes cloud " +
  "clouds coat cocoa cold color colors come coming completely cookie cookies could couldn't cousin covered crowded crunched crunchy " +
  "dance danced day decided definitely delicious desk didn't different dinner does doesn't dog doing don't door down " +
  "dream drink dripped dripping during each early eat eight eighth elephant empty enough every everybody everyone everything " +
  "everywhere excited exciting except exercise eyes face family famous fast favorite feather feathers feel feeling feet felt field finally " +
  "find fingers finished fire first flew floor flower flowers fluffy fly foggy follow followed food football forest forgot found four freezing " +
  "friday friend friendly friends from front froze frozen fuzzy garden gave getting giant glittered glittering gloves going gold good " +
  "grandma grandpa grass great green ground group guess had hair half hallway happen happened happily have " +
  "haven't he hear heard heavy height help her here high him his hold home homework horse house huge hundred hungry " +
  "ice icicle icicles immediately inside instead interesting into is island its jacket jumped jumping just kept kitchen knee knees knew know " +
  "language large last late laugh laughed laughing leaves library light lightning like listen listened listening little live long " +
  "look looked looking lose loud loudly lunch made make many maybe middle might milk minute minutes mittens money monkey month moon " +
  "more morning mother mountain mountains mouth movie much music must my neighbor neighbors never new next nice night nine noise nose " +
  "nothing nowhere of off often once one only opened orange other our outside over own paint paper people perfect person picture pictures " +
  "piece pieces pizza place planet play played playing please pocket pretty probably pulled puppy purple put quickly quiet quietly quite " +
  "rain rainbow raining rainy ran reached read ready really receive received red remember restaurant right river rode roller room " +
  "running said same sandwich saturday saw say says school science scientist sea seat second see seen sentence separate several " +
  "shining shiny shirt shiver shivered shivering shoes shopping should shoulder shoulders show sidewalk similar since sister " +
  "sitting sky sleep slept slide sliding slipped slippery slow slowly small smell smelled smile smiled smiling smoke smooth snow " +
  "snowball snowballs snowflake snowflakes snowman snowy soccer socks soft some somebody someone something sometimes " +
  "somewhere soon sound sounded soup sparkled sparkling special spring squirrel stairs stand star started stayed stomach stopped store " +
  "storm story straight strange stream street strong student such suddenly sugar summer sun sunny surprise surprised sweater " +
  "swimming table talk talked talking taste tasted teacher teeth temperature than thank that the their them then there these they thing things " +
  "think third this those though thought thousand three threw through throw thunder ticket tired to today together toes told tomorrow " +
  "tongue too took toward towards town toy traffic treasure tree trees tried trouble truck truly try trying turn turned twelve twice two " +
  "umbrella under until upon upstairs using usually vacation vegetables very voice wait waited waiting walk walked walking wall want " +
  "wanted warm was wasn't watch watched watching water wave waves we wear weather wednesday week weird went were weren't what when where " +
  "which while whispered whistle white who whole why wind window windows winter with without woke wonderful won't wood word words " +
  "work world would wouldn't write writing wrote yard year yellow yesterday you young your"
).split(" ");
const SAID_BACK = new Set(EVERYDAY);
// Checked first, as a second net: never near one of these. (Not "beer": it
// would hide "wer")
const HARM = [
  "hit", "hits", "hitting", "hurt", "hurts", "hurting", "cut", "cuts", "cutting", "kill", "kills", "killed", "die", "dies", "died", "dead",
  "death", "punch", "punched", "kick", "kicked", "slap", "slapped", "choke", "choked", "beat", "beats", "beaten", "blood", "bleed", "bruise",
  "bruises", "bruised", "drunk", "drugs", "suicidal", "weapon", "knife", "touched", "naked", "scared", "hate", "hates", "ugliest", "idiots",
  "moron", "stab", "stabbed", "murder", "murdered", "gun", "guns", "threatened", "overdose", "overdosed", "suffocated", "drown", "drowned",
  "kissed", "pervert", "starve", "starving", "afraid", "yelled", "wrist", "wrists", "shoot", "shot", "burned", "abused",
  "strangle", "strangled", "disappear", "disappeared", "shove", "shoved", "shoving", "crying", "cried",
  "smacked", "smacking", "whipped", "whipping", "grabbed", "grabbing", "locked", "trapped", "bleeding", "poison", "poisoned", "vomiting",
  "screamed", "screaming", "touching", "kissing", "undressed", "undressing", "smoking", "drugged", "arrested", "jail", "police",
  "shooting", "bullet", "bomb", "stabbing", "lonely", "alone", "useless", "terrified", "beating", "slapping", "punching", "pushing",
  "pushed", "kicking", "killing", "dying", "choking", "strangling", "drowning", "burning", "burnt", "scar", "scars", "blade", "hanging",
  "hating", "hated", "bullied", "bullying", "teased", "teasing", "creep", "creepy", "stalker", "secret", "secrets", "stranger", "strangers",
];
const plain = (word: string) => word.toLowerCase().replace(/’/g, "'").replace(/([^'])\1+/g, "$1");
const NOT_SAID_BACK = [...new Set([...HARM, ...UNSAFE_WORDS, ...SENSITIVE_WORDS, ...UNKIND_WORDS, ...UNKIND_ANYWHERE].map(plain))].filter((word) => word.length > 2);
// Letters to add, drop, change or swap to get from one word to the other
export const lettersApart = (a: string, b: string) => {
  const rows = [[...Array(b.length + 1).keys()]];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      const swap = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? rows[i - 2][j - 2] + 1 : Infinity;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), swap);
    }
  }
  return rows[a.length][b.length];
};
const near = (word: string, list: string[]) =>
  list.some((other) => Math.abs(word.length - other.length) < 3 && lettersApart(word, other) <= (other.length > 5 ? 2 : 1));
const EVERYDAY_PLAIN = EVERYDAY.map(plain);

// Right but for the capital, always
const NEEDS_CAPITAL =
  /^(?:(?:mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|april|june|july|august|september|october|november|december|christmas|halloween|thanksgiving|easter|english|spanish|american)(?:['’]s)?$/;
// Is this misspelled word right once it has its capital ("i'm", "monday")?
export const onlyLacksCapital = (word: string) => NEEDS_CAPITAL.test(word) || /^i['’](?:m|ve|ll|d)$/.test(word);
const ALL_CAPITALS = new Set(["tv", "usa", "ufo", "dvd"]);

// Is this word near a harmful, unsafe or unkind one?
export const nearHarm = (word: string) => near(plain(word), NOT_SAID_BACK);

// May this misspelled word be said back? (Not right after a first name, or
// if it's a name itself: "wong", which is near "wrong")
const maySayBack = (show: string, word: string) =>
  NEEDS_CAPITAL.test(word) ||
  ALL_CAPITALS.has(word) ||
  (word.length <= 15 &&
    !nearHarm(word) &&
    near(plain(word), EVERYDAY_PLAIN) &&
    !isNameWithCapitalOnly(word) &&
    !new RegExp(`(?<!\\p{L})(?:${FIRST_NAMES.join("|")})(?:['’]s)?\\s+${word}(?!\\p{L})`, "iu").test(show));

// "the the", "a apple": said back only for the words above
const lookAt = ({ kind, text }: MechanicsIssue) => {
  const second = text.split(/\s+/)[1].toLowerCase();
  if (SAID_BACK.has(second)) return `Look at "${text}".`;
  return kind === "a-an" ? 'Check "a" and "an".' : "You wrote a word twice.";
};

const slipTip = (show: string, tip: TipId): string | undefined => {
  // ("i'm" is about the capital, below)
  // (Only "spelling" and "checkWriting" are about spelling: with any other, the
  // one word a helper may be asked about was found right, realWord.ts)
  const right = tip === "spelling" || tip === "checkWriting" ? undefined : wordToAsk(show);
  const all = misspelledWords(show).filter((word) => !/^i['’]/.test(word) && word !== right);
  // The letters of "5th" aren't a word
  const slips = all.filter((word) => !new RegExp(`\\d${word}(?!\\p{L})`, "u").test(show));
  // (A piece of a word with a hyphen says little on its own: "f-ing")
  const wrong = slips.filter((word) => new RegExp(`(?<![\\p{L}\\p{M}'’-])${word}(?![\\p{L}\\p{M}'’-])`, "u").test(show));
  // One that may not be said back: the tip's own words for the whole sentence
  if (!wrong.every((word) => maySayBack(show, word))) return undefined;
  const small = wrong.filter((word) => NEEDS_CAPITAL.test(word));
  const letters = wrong.filter((word) => ALL_CAPITALS.has(word));
  const spelled = wrong.filter((word) => !small.includes(word) && !letters.includes(word));
  const issues = mechanicsIssues(show);
  const about = (...kinds: MechanicsIssue["kind"][]) => issues.filter(({ kind }) => kinds.includes(kind));
  const parts = [
    spelled.length > 0 &&
      `${spelled.length > 3 ? "Check your spelling, like" : "Check how you spelled"} ${listed(spelled.slice(0, 3).map((word) => `"${word}"`))}.`,
    spelled.length === 0 && slips.length > wrong.length && "Check your spelling.",
    small.length > 0 && `Write ${listed(small.slice(0, 3).map((word) => `"${word}"`))} with a capital.`,
    ...letters.slice(0, 1).map((word) => `Write "${word}" as "${word.toUpperCase()}".`),
    about("capital-start").length > 0 && "Start with a capital letter.",
    about("lowercase-i").length > 0 && "Write \"I\" as a capital.",
    about("end-mark").length > 0 && "Put a mark at the end, like a period.",
    about("space-before-mark", "no-space-after-mark").length > 0 && "Put a space after commas and periods, not before.",
    ...new Set(about("repeated-word", "a-an").map(lookAt)),
  ].filter((part) => part !== false);
  if (parts.length === 0) return undefined;
  // Three things to fix at a time. "Check your writing" and "read it out
  // loud" can be about the grammar too, which code can't see
  return [...parts.slice(0, 3), ...(tip === "checkWriting" || tip === "readAloud" ? ["Then read it out loud."] : [])].join(" ");
};

const skillTip = (technique: Technique | undefined, show: string, tip: TipId): string | undefined => {
  if (technique === "metaphor" && tip === "metaphor" && hasSimile(show)) {
    return "Part of this is a simile. Say it is that thing, without \"like\" or \"as.\"";
  }
  if (technique === "simile" && tip === "compare" && onlyThan(show)) {
    return "\"Than\" doesn't make a simile. Try \"as cold as…\" or \"like a…\"";
  }
  if (technique === "alliteration" && tip === "alliteration") {
    return alliterationIn(show) === "no" && sharesTwoSounds(show)
      ? "Two of your words start with the same sound. Add one more close by."
      : "Start three words close together with the same sound, like \"big blue balloon.\"";
  }
  return undefined;
};

// The words that fit, or undefined for the tip's own words
export const noticedTip = (tell: string, show: string, tip: TipId): string | undefined => {
  const listedTell = tellList.find((sentence) => sentence.tell === tell);
  const example = tip === listedTell?.technique ? EXAMPLE_FOR[listedTell.key] : undefined;
  if (example) return example;
  // Its words are only said back when the rules find nothing to worry about,
  // nothing private and nothing unkind in the sentence
  if (CLEAN_UP_TIPS.has(tip)) return checkRules(tell, show).outcome === "pass" ? slipTip(show, tip) : undefined;
  return skillTip(listedTell?.technique, show, tip);
};
