import { randomInt } from "node:crypto";

// The words kids' picked names, secret words and class codes are made
// from. Kids never type a name: the app picks one, so no real name is
// stored (models/class.ts).

// A picked name is one of these, then an animal: "Brave Otter"
export const ADJECTIVES = [
  "Brave", "Bright", "Calm", "Clever", "Cozy", "Daring", "Eager", "Fair",
  "Fast", "Fuzzy", "Gentle", "Glad", "Happy", "Jolly", "Kind", "Lively",
  "Lucky", "Merry", "Mighty", "Neat", "Nimble", "Plucky", "Proud", "Quick",
  "Quiet", "Shiny", "Snowy", "Sunny", "Swift", "Tidy", "Wise", "Zippy",
] as const;
export const ANIMALS = [
  "Badger", "Bear", "Beaver", "Bee", "Bison", "Crane", "Deer", "Dolphin",
  "Eagle", "Falcon", "Finch", "Fox", "Gecko", "Hare", "Hawk", "Heron",
  "Koala", "Lark", "Lynx", "Moose", "Newt", "Otter", "Owl", "Panda",
  "Puffin", "Raven", "Robin", "Seal", "Swan", "Tiger", "Turtle", "Wolf",
] as const;

// A secret is three of these: short, and spelled the way they sound, so a
// 9-year-old can read them off a slip and type them
export const SECRET_WORDS = [
  "bag", "bat", "bed", "belt", "box", "bug", "bus", "cab", "camp", "cap",
  "cat", "clap", "cot", "crab", "cup", "den", "desk", "dig", "dog", "dot",
  "drum", "fan", "fig", "fin", "flag", "fox", "frog", "gift", "hand", "hat",
  "hen", "hop", "hut", "jam", "jet", "jog", "jug", "jump", "kit", "lamp",
  "lid", "log", "map", "milk", "mint", "mop", "mud", "nap", "nest", "net",
  "nut", "pan", "pen", "pin", "plum", "pond", "pot", "pup", "raft", "ram",
  "red", "rim", "rod", "rug", "run", "sand", "sip", "sit", "sled", "sun",
  "swim", "tag", "tan", "tent", "tin", "tip", "top", "tub", "van", "vest",
  "vet", "web", "wig", "win", "wind", "yak", "yam", "zap", "zip",
] as const;

// A code's letters and numbers. None that look alike (0 and O, 1 and I and
// L), and no vowels, so a code never spells a word.
export const CODE_CHARACTERS = "BCDFGHJKMNPQRSTVWXYZ23456789";
// 8 of them: about 378 billion codes. Anyone may try a code without signing
// in, and every family has one, so a code has to be far too long to find
// by guessing, however many families there are. (6 gave 482 million.)
export const CODE_LENGTH = 8;

const pick = <T>(list: readonly T[]) => list[randomInt(list.length)];

export const newClassCode = () =>
  Array.from({ length: CODE_LENGTH }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join("");

// Three different words with a space between: "frog map tent"
export const newSecret = () => {
  const words = new Set<string>();
  while (words.size < 3) words.add(pick(SECRET_WORDS));
  return [...words].join(" ");
};

// A picked name no kid in the class has yet, or none when every name is
// taken (a class is far smaller than the list: see MAX_KIDS)
export const newPickedName = (taken: readonly string[]) => {
  const free = ADJECTIVES.flatMap((adjective) => ANIMALS.map((animal) => `${adjective} ${animal}`)).filter(
    (name) => !taken.includes(name)
  );
  return free.length > 0 ? pick(free) : undefined;
};
