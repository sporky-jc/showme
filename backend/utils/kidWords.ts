import { createHash, randomInt } from "node:crypto";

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
// 9-year-old can read them off a slip and type them. The list is long so
// three words are hard to guess: nearly 17 million secrets.
export const SECRET_WORDS = [
  "ant", "bag", "bat", "bed", "bell", "belt", "bend", "best", "bib", "bin",
  "bolt", "box", "bug", "bump", "bun", "bus", "cab", "camp", "cap", "cast",
  "cat", "chip", "chop", "clap", "club", "cob", "cod", "cog", "cot", "crab",
  "crop", "cub", "cup", "dash", "deck", "den", "dent", "desk", "dig", "dip",
  "dish", "disk", "dock", "dog", "doll", "dot", "drum", "dust", "elf", "elm",
  "fact", "fan", "felt", "fig", "fin", "fish", "flag", "flap", "flat", "flip",
  "flop", "fog", "fond", "fox", "frog", "fun", "gap", "gem", "gift", "glad",
  "golf", "grab", "grin", "grip", "gulp", "gust", "hand", "hat", "hem", "hen",
  "hill", "hint", "hip", "hog", "honk", "hop", "hub", "hug", "hum", "hut",
  "ink", "jam", "jazz", "jest", "jet", "jig", "jog", "jot", "jug", "jump",
  "kelp", "king", "kit", "lab", "lamp", "lap", "left", "lend", "lens", "lid",
  "lift", "link", "list", "loft", "log", "lost", "lot", "luck", "lump", "map",
  "mask", "mast", "mat", "melt", "mend", "milk", "mint", "mist", "mop", "moss",
  "mud", "mug", "nap", "nest", "net", "nod", "nut", "pad", "pan", "past",
  "peg", "pen", "pest", "pet", "pick", "pill", "pin", "pink", "plan", "plot",
  "plug", "plum", "plus", "pod", "pond", "pop", "pot", "prop", "pump", "pup",
  "quiz", "raft", "rag", "ram", "ramp", "red", "rest", "rib", "rich", "rim",
  "ring", "rip", "risk", "rock", "rod", "rub", "rug", "run", "rush", "rust",
  "sack", "sand", "self", "send", "shed", "shin", "ship", "shop", "shut", "silk",
  "sing", "sink", "sip", "sit", "six", "skip", "slam", "sled", "slim", "slip",
  "slot", "snap", "sock", "soft", "song", "spin", "spot", "stem", "step", "stop",
  "sub", "sum", "sun", "swim", "tag", "tan", "tap", "task", "ten", "tent",
  "test", "text", "thin", "tick", "tin", "tip", "top", "toss", "trap", "trim",
  "trip", "trot", "tub", "tuck", "tusk", "twig", "twin", "van", "vast", "vent",
  "vest", "vet", "wag", "web", "west", "wig", "win", "wind", "wing", "wish",
  "yak", "yam", "yell", "yes", "zap", "zest", "zip",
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

// A family's short tag on the Teacher page: "Family" and four letters or
// digits, worked out from the family's id (the same every time), with no
// look-alikes. It only tells one family's sentences from another's.
export const familyTag = (familyId: unknown) => {
  const hash = createHash("sha256").update(String(familyId)).digest();
  return `Family ${[0, 1, 2, 3].map((i) => CODE_CHARACTERS[hash[i] % CODE_CHARACTERS.length]).join("")}`;
};
