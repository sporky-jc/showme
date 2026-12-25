// Two open-source libraries the rule checks (rules.ts) ask as well, after
// their own checks. Like every rule, they can only hold a sentence for a
// person: a miss here is still caught by our own lists, the AI or the
// teacher, and a false alarm costs the teacher a glance.
//
//   - obscenity: bad words, slurs and adult words, including ones disguised
//     with look-alike letters or stretched out ("fuuuck"). Its list has
//     slurs ours doesn't.
//   - compromise: reads a sentence as English and finds people's names, so
//     a full name is caught even when the first name isn't on our list
//     ("Harry Smith").
//
// Both run here on the server only, with nothing sent anywhere: neither
// reads files, uses the network or runs other programs. Their versions are
// pinned exactly in package.json, so nothing changes until we choose to
// update. Before updating either: take a version at least two weeks old,
// check `npm audit`, install with `--ignore-scripts`, and run these tests.
import nlp from "compromise";
import {
  DataSet,
  englishDataset,
  englishRecommendedTransformers,
  RegExpMatcher,
} from "obscenity";

// Words in obscenity's list that children use in ordinary Show sentences:
// "the cock crowed", "a blue tit sang", "the prick of a thorn", "the cat
// ran off when I said scat". Left out; the teacher reads those.
const ORDINARY_WORDS = new Set(["cock", "tit", "prick", "scat"]);

const matcher = new RegExpMatcher({
  ...new DataSet<{ originalWord: string }>()
    .addAll(englishDataset)
    .removePhrasesIf((phrase) => ORDINARY_WORDS.has(phrase.metadata?.originalWord ?? ""))
    .build(),
  ...englishRecommendedTransformers,
});

// Bad language obscenity knows. Given the text after our own clean-up
// (invisible characters removed, other alphabets' look-alikes mapped).
export const libraryFindsUnsafe = (text: string) => matcher.hasMatch(text);

// Words that come before a name without being part of it: "Mr. Brown", "my
// sister Lily", "Coach Davis", "Grandpa Joe". A title and one name doesn't
// say who a child is; a first and last name does.
const TITLES = new Set([
  "mr", "mrs", "ms", "miss", "mister", "dr", "doctor", "sir", "madam", "coach", "teacher",
  "principal", "officer", "captain", "uncle", "aunt", "auntie", "grandpa", "grandma",
  "granny", "nana", "papa", "mama", "mom", "mommy", "mum", "dad", "daddy", "sister",
  "brother", "cousin", "baby", "little", "big", "old", "my", "our", "his", "her", "their",
  "king", "queen", "prince", "princess", "lady", "lord", "saint", "st",
]);

const SMALL_WORDS = new Set(["is", "was", "are", "were", "and", "the", "so", "a", "an", "my", "has", "had"]);

// Double quote marks, straight and curly
const QUOTE_MARKS = /["\u201C-\u201F\u00AB\u00BB]/;
// Where one person stops talking and the next words begin: a quote mark after
// punctuation ('"Go, Max!" Lily yelled', 'Max grinned. "Lily, look!"') or next
// to a line break
const SPEECH_EDGE = new RegExp(
  `(?<=[.,!?;:…–—-]\\s{0,3}|\\n[ \\t]{0,3})${QUOTE_MARKS.source}|${QUOTE_MARKS.source}(?=[ \\t]{0,3}\\r?\\n)`
);
const MARKS_AND_SPACES = new RegExp(`(?:${QUOTE_MARKS.source}|\\s)+`, "g");

// The text in the parts the library should read by itself. It reads straight
// across a quote mark, so "Max" and "Lily" above would be one full name. Any
// other quote mark is only dropped, and the part's lines are joined, so a name
// in quotes, or with a nickname in it, stays whole. Text with no quote marks
// is read as it is.
const spokenParts = (text: string) =>
  QUOTE_MARKS.test(text)
    ? text.split(SPEECH_EDGE).map((part) => part.replace(MARKS_AND_SPACES, " "))
    : [text];

// A first and last name compromise finds ("Harry Smith", "Sofia Ramirez").
// Given the text with made-up names already taken out, and capitals as the
// child wrote them (names are found by their capitals).
export const libraryFindsFullName = (text: string) => {
  // Shouting in capitals is read as ordinary capitals ("HARRY SMITH")
  const titled = text.replace(/\b[A-Z]{2,}\b/g, (word) => word[0] + word.slice(1).toLowerCase());
  const people = spokenParts(titled).flatMap((part) => nlp(part).people().out("array") as string[]);
  for (const person of people) {
    const names = person
      .split(/\s+/)
      .map((word) => word.replace(/[^\p{L}'-]/gu, ""))
      .filter((word) => word !== "" && !TITLES.has(word.toLowerCase()));
    if (names.length < 2 || !names.every((name) => /^\p{Lu}/u.test(name))) continue;
    // Not "Max Barked": a word ending in -ed or -ing is something Max did
    if (names.slice(1).some((name) => /(ed|ing)$/i.test(name))) continue;
    // Nor "LIAM IS STUPID": a small word is no surname
    if (names.slice(1).some((name) => SMALL_WORDS.has(name.toLowerCase()))) continue;
    return true;
  }
  return false;
};
