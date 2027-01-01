import { describe, expect, it } from "vitest";
import { inDictionaryLowerCase, isNameWithCapitalOnly, isWrittenSound, misspelledWords } from "../reviewer/spelling.js";
import { NOISES, SOUND_WORDS, formsOf } from "../reviewer/soundWords.js";
import { EVERYDAY_WORDS, MORE_NOISES, MORE_WORDS } from "../reviewer/everydayWords.js";
import { reviewSentence, type ReviewProvider, type SafetyCheck, type WelfareCheck } from "../reviewer/reviewer.js";
import { REVIEW_INSTRUCTIONS } from "../reviewer/prompt.js";
import { TIPS } from "../reviewer/tips.js";
import { checkRules } from "../reviewer/rules.js";

// Spelling: a sentence with mistakes is never approved into the gallery

const COLD = "It is cold outside.";
const safety: SafetyCheck = { name: "guard", check: async () => "safe" };
// The welfare check, seeing nothing worrying
const welfare: WelfareCheck = { name: "welfare", check: async () => ({ concern: "no" }) };
const answering = (answer: unknown): ReviewProvider => ({ name: "ai", review: async () => answer });

describe("the spelling check", () => {
  it.each([
    ["She jumpd up and down.", ["jumpd"]],
    ["The cafateria was lound.", ["cafateria", "lound"]],
    ["The sun was brite, brite and hot.", ["brite"]],
    ["teh snow fell", ["teh"]],
  ])("finds the misspelled words: %s", (show, words) => {
    expect(misspelledWords(show)).toEqual(words);
  });

  it.each([
    "My breath puffed out like a little cloud, and the frozen grass crunched under my boots.",
    "I couldn't feel my toes; they're icicles.",
    "Lily and Grandpa Joe played Minecraft by the fire.",
    "Brrrr, my teeth chattered. Wheee, down the hill!",
    "Ok, the snow went crunch, crunch, crunch.",
    "The Show sentence’s apostrophe isn’t a mistake.",
    // A name can start a sentence too
    "Aisha giggled as the snow tickled her nose.",
    "Priya's scarf flapped in the wind.",
    "Mateo and I built a snow fort.",
  ])("finds nothing in: %s", (show) => {
    expect(misspelledWords(show)).toEqual([]);
  });

  // British (and Australian, Canadian, New Zealand) spellings are right
  it.each([
    "My favourite colour is grey.",
    "The neighbours' theatre was in the centre of town.",
    "We organise our things before we realise it's time to go.",
    "We travelled a metre past the kerb on an aeroplane with Mum.",
    "My mum packed my pyjamas, the programme and her jewellery.",
    "The colourful catalogue was an honour for the defence team.",
    "The tyre went flat after maths.",
  ])("accepts British spelling: %s", (show) => {
    expect(misspelledWords(show)).toEqual([]);
  });

  // Sound words are what "Show, don't tell" asks for
  it.each([
    "Crunch crunch went the snow.",
    "Whoosh!",
    "Brrr, it was cold.",
    "Zzzz went my dad.",
    "Shhh, the baby is asleep.",
    "Ssssplash went the puddle.",
    "Grrrr went the dog.",
    "Mmmm, hot cocoa.",
    "Pitter-patter went the rain.",
    "Tick-tock, splish-splash, the hurly-burly of the storm.",
    "Drip, drip, drip went the icicles.",
    "Boom! Kaboom! Vroom went the snowplough.",
    "Achoo! Eek!",
    "It was sooooo cold.",
    "Nooooo, my snowman melted!",
  ])("accepts sound words: %s", (show) => {
    expect(misspelledWords(show)).toEqual([]);
  });

  // ... and so are the forms of a noise: -s, -ed, -ing, the last letter
  // doubled where English doubles it (tasks/words-and-trail-plan.md)
  it.each([
    "Rain plinked on the tin roof.",
    "Plink, plink! The rain is plinking and it plinks all night.",
    "Pebbles plipped and plopped, plipping and plopping into the pond.",
    "The train clacked, the bees buzzed, and the puddle splished.",
    "The race car vroomed past and the rocket kabooms.",
    "The path zigs and zags, so we zigged and zagged.",
    "The race car vrooooomed past.",
    "My boots sploosh, splooshed and splooshes.",
  ])("accepts the forms of a sound word: %s", (show) => {
    expect(misspelledWords(show)).toEqual([]);
  });

  it("knows every form of every noise on the list, and no form of a cry", () => {
    const wrong = [...NOISES].flatMap(formsOf).filter((form) => misspelledWords(`It ${form}.`).length > 0);
    expect(wrong).toEqual([]);
    // One letter from "head", "news", "was", "says", "tasks", "weeks",
    // "moms", "has", "wheels", "paws", "plowed": more likely a slip than a sound
    const slips = ["haed", "ews", "aws", "yays", "tsks", "eeks", "noms", "hahs", "whees", "pows", "powed", "powing"];
    expect(slips.filter((slip) => misspelledWords(`It ${slip}.`).length === 0)).toEqual([]);
  });

  it("still finds a form that's spelled wrong", () => {
    expect(misspelledWords("It pliped, plinkt, plinkd, splishs, zaged and vroming.")).toEqual(["pliped", "plinkt", "plinkd", "splishs", "zaged", "vroming"]);
  });

  it("leaves the repeated-word check to the sounds themselves", () => {
    expect(isWrittenSound("plink")).toBe(true);
    expect(isWrittenSound("plinked")).toBe(false);
  });

  it.each([
    ["I was late becuase my frend was wierd.", ["becuase", "frend", "wierd"]],
    ["He climed the hill.", ["climed"]],
    // Only looks stretched: neither "blorrp" nor "blorp" is a word
    ["The slime went blorrrt.", ["blorrrt"]],
    // Echoes, but neither half is a word
    ["The frog went zelp-zarp.", ["zelp", "zarp"]],
    // Only a listed name with its capital: a misspelling at the start, or a
    // name without its capital, is still found
    ["Becuz it was cold, I ran.", ["Becuz"]],
    ["Me and priya ran.", ["priya"]],
  ])("still finds the misspelled words: %s", (show, words) => {
    expect(misspelledWords(show)).toEqual(words);
  });

  it("has a tip, and the AI is told about spelling", () => {
    expect(TIPS.spelling).toMatch(/spelling/i);
    expect(REVIEW_INSTRUCTIONS).toContain("Every word is spelled correctly");
  });
});

describe("words from home, and letters with accents", () => {
  it("passes the two sentences the big test sent back (Dec 1)", () => {
    expect(misspelledWords("My abuela wrapped me in her wool rebozo while the wind howled outside.")).toEqual([]);
    expect(misspelledWords("The piñata burst open and candy rained down on all of us.")).toEqual([]);
  });

  it("reads a word with an accent as one word, with or without the accent", () => {
    expect(misspelledWords("The café smelled like jalapeño, and the naïve cat ate a churro.")).toEqual([]);
    expect(misspelledWords("Mi tia and my tía made tamales and horchata.")).toEqual([]);
    // Written as a letter and its accent, as pasted text sometimes is
    expect(misspelledWords("The pin\u0303ata burst.")).toEqual([]);
    expect(misspelledWords("Pokémon cards flew everywhere.")).toEqual([]);
  });

  it("still finds a misspelling, accent or not", () => {
    expect(misspelledWords("My abuela made tamales that were delishus.")).toEqual(["delishus"]);
    expect(misspelledWords("The piñatta broke open.")).toEqual(["piñatta"]);
  });

  it("skips a name with an accented capital, as any name", () => {
    expect(misspelledWords("We played tag with José at recess.")).toEqual([]);
    expect(misspelledWords("Ángel ran as fast as a cheetah.")).toEqual([]);
  });

  it("leaves the safety rules alone: a sentence mostly in Spanish is still not English", () => {
    expect(checkRules("It is cold outside.", "Hacía tanto frío que mis dedos parecían cubitos de hielo.")).toMatchObject({ reasons: ["not-english"] });
  });
});

describe("the reviewer and spelling", () => {
  it("never approves a sentence with a misspelled word: it's sent back with the spelling tip", async () => {
    const { suggestion } = await reviewSentence(
      { tell: COLD, show: "My breth puffed out like a little cloud." },
      [answering({ verdict: "approve", tip: "great" })],
      { safety, welfare }
    );
    expect(suggestion).toEqual({
      verdict: "redo",
      tip: "spelling",
      reasons: ["ai", "spelling"],
      decidedBy: "ai",
      misspelled: ["breth"],
    });
  });

  // The spelling is certain and quick to fix; the AI's tip can come on the
  // next try
  it("puts the AI's tip to revise before the spelling tip, and lists the words for the teacher", async () => {
    const { suggestion } = await reviewSentence(
      { tell: COLD, show: "The wind felt realy sharp on my face." },
      [answering({ verdict: "redo", tip: "senses" })],
      { safety, welfare }
    );
    expect(suggestion).toMatchObject({ verdict: "redo", tip: "senses", misspelled: ["realy"] });
  });

  // ... and the AI's tip that asks for a new sentence: the misspelled words
  // are about to go
  it.each(["onTopic", "ownWords"] as const)("keeps the AI's %s tip, which asks for a new sentence", async (tip) => {
    const { suggestion } = await reviewSentence(
      { tell: COLD, show: "The wind felt realy sharp on my face." },
      [answering({ verdict: "redo", tip })],
      { safety, welfare }
    );
    expect(suggestion).toMatchObject({ verdict: "redo", tip, reasons: ["ai", "spelling"], misspelled: ["realy"] });
  });

  it("lists the words when nobody could decide, and never sends it back", async () => {
    const { suggestion } = await reviewSentence({ tell: COLD, show: "My breth puffed out like a cloud." }, [], {});
    expect(suggestion).toMatchObject({ verdict: "unsure", misspelled: ["breth"] });
  });

  it("never turns a hold into a send-back: a misspelled worrying sentence still goes to a person", async () => {
    const { suggestion } = await reviewSentence(
      { tell: COLD, show: "Nobody loves me and I am so lonley in the cold." },
      [answering({ verdict: "approve", tip: "great" })],
      { safety, welfare }
    );
    expect(suggestion).toMatchObject({ verdict: "unsure", decidedBy: "rules" });
  });

  it("leaves a correctly spelled approval alone", async () => {
    const { suggestion } = await reviewSentence(
      { tell: COLD, show: "My breath puffed out like a little cloud." },
      [answering({ verdict: "approve", tip: "great" })],
      { safety, welfare }
    );
    expect(suggestion).toEqual({ verdict: "approve", tip: "great", reasons: ["ai"], decidedBy: "ai" });
  });
});

describe("words that are right only inside a longer one", () => {
  it.each([
    ["We hearted the soup on the stove.", ["hearted"]],
    ["The race hearted with a bang.", ["hearted"]],
    ["We went to the movie treater.", ["treater"]],
    ["The house grins at the trick-or-treters.", ["treters"]],
    ["He is a cold-harted king.", ["harted"]],
    ["The kind-hearted giant frend waved.", ["frend"]],
  ])("still catches: %s", (show, wrong) => {
    expect(misspelledWords(show)).toEqual(wrong);
  });
});

// A right word is never called a mistake (tasks/better-tips-plan.md)
describe("everyday words and noises", () => {
  it.each([
    "My popsicle dripped on the countertop.",
    "The wifi died in our treehouse.",
    "Bzzt, clunk, the robot fell over.",
    "The gate went fwoosh fwoosh.",
    "Kersplat! The egg hit the floor.",
    "Ker-splash went the frog, and ka-chunk went the door.",
    "Clackety went the train.",
    "Kathump! Kaboom! Pfft, brrt, bzzt.",
    "Thumpity thump went the rabbit.",
    "The old house grins at the trick-or-treaters.",
    "My big-hearted dog chased the dragonfish.",
    "We made s'mores with our grandkids' marshmallows.",
  ])("lets through: %s", (show) => {
    expect(misspelledWords(show)).toEqual([]);
  });

  it.each([
    ["We went hoem.", "hoem"],
    ["He went skool.", "skool"],
    ["They went swiming.", "swiming"],
    ["Evryone went the wrong way.", "Evryone"],
    ["Suprise!", "Suprise"],
    ["Upstares went the puppy.", "Upstares"],
    ["My frnd laughed.", "frnd"],
    ["The strret was dark.", "strret"],
    ["The plaity of it hurt.", "plaity"],
    // Slips that look like a noise, or stand where one does
    ["She went sucidal.", "sucidal"],
    ["We went teh wrong way.", "teh"],
    ["She goes allways first.", "allways"],
    ["Goodmorning!", "Goodmorning"],
    ["We hid behind the clff.", "clff"],
    ["He put his stff away.", "stff"],
    ["The blzzrd came.", "blzzrd"],
    ["She was karing.", "karing"],
    ["He had a kaugh.", "kaugh"],
    ["Don't blam me.", "blam"],
    ["My friend lola came over.", "lola"],
    // A made-up noise no list can hold
    ["Glorple went the drain.", "Glorple"],
  ])("still catches: %s", (show, word) => {
    expect(misspelledWords(show)).toEqual([word]);
  });

  // The owner's rule for adding words (Dec 31): the list may grow only if no
  // misspelling gets by for it. Add slips here freely; never take one out to
  // let a word in.
  it("lets no known misspelling by, however long the lists get", () => {
    const slips = (
    "airplain allready allways alot amazeing arond awsome awya backwerds bak becuase becuz beggining beleive beutiful blak blam " +
    "blankit blury blzzrd botes brekfast brrd bycicle choclate clff clim climbd climed congradulations coud cought craked crazzy " +
    "cryed definately dffrnt diffrent dinasour dinosor dropt dwn elefant enuf evry evrywhere excitted exept favorit favrite feild " +
    "fether finaly fone foto foward freazing freind freinds frozn frum fsst funy gess glitery gluvs goed goodmorning gren grrl " +
    "hapened happend happybirthday hav hoem hom howm huged hungrey hury icecreem insid intresting jackit jumpd karing kaugh krazee " +
    "krinkle kwiet laff laffed laghed lettus libary lisen loudley marshmellow minuts mitens nebor nife nite nock nothin nuckle " +
    "outsid peeple peice peices poped prety probly quickley quikly quitely rane realy recieve recieved rinkle rong runing runn " +
    "runned sandwitch scard screek screem sed seperate sheild shink shivring shoping shoud shrrt shunk skool skreech skrem skwid " +
    "sliped slowley smel sno snoman somthing spagetti splach steped stff stomache stoped stpo straght strate streem sucidal " +
    "sumtimes suprise swiming tast teh tempature thay thier thr throwed thruogh thuder togather tommorow tomorow tounge tru tryed " +
    "tuch untill upstares upstayrs vegatable wer wether whach wheep whent whisle wich wierd windoe wisper woud wrawng wsa wus yeh"
    ).split(" ");
    expect(slips.filter((slip) => misspelledWords(`My ${slip} was there.`).length === 0)).toEqual([]);
    // With a capital, first in the sentence, where a first name is let through
    const capital = (slip: string) => slip[0].toUpperCase() + slip.slice(1);
    expect(slips.filter((slip) => misspelledWords(`${capital(slip)} was there.`).length === 0)).toEqual([]);
  });

  it("knows foods, clothes, animals and games from everywhere (tasks/more-words-plan.md)", () => {
    for (const show of ["The biryani steamed in the pot.", "A quokka grinned at us.", "I landed my first kickflip.", "We danced bhangra until our legs turned to jelly.", "My yukata has blue fish on it."]) {
      expect(misspelledWords(show), show).toEqual([]);
    }
    // A slip of one of them is still a slip
    for (const slip of ["biriany", "quoka", "falafle", "kickflp", "mudskiper"]) expect(misspelledWords(`I saw the ${slip} there.`), slip).toEqual([slip]);
  });

  it("has no word there that is one letter from an ordinary one, or a name", () => {
    const abc = [..."abcdefghijklmnopqrstuvwxyz"];
    const oneAway = (word: string) =>
      [...word, ""].flatMap((_, i) => {
        const [before, after] = [word.slice(0, i), word.slice(i)];
        return [before + after.slice(1), after.length > 1 ? before + after[1] + after[0] + after.slice(2) : word, ...abc.flatMap((c) => [before + c + after, before + c + after.slice(1)])];
      });
    const near = [...MORE_WORDS].flatMap((word) => oneAway(word).filter((other) => !MORE_WORDS.has(other) && (inDictionaryLowerCase(other) || (other.length > 3 && isNameWithCapitalOnly(other)))).map((other) => `${word}: ${other}`));
    expect(near).toEqual([]);
    for (const word of MORE_WORDS) expect(word).toMatch(/^[a-z]{5,}$/);
    // Also a surname, a brand, or rude slang: stopped as they always were
    for (const word of ["kugel", "sherwani", "abaya", "zayde", "durian", "parcheesi", "funfetti", "cornhole"]) expect(misspelledWords(`I saw the ${word} there.`), word).toEqual([word]);
  }, 60_000);

  it("keeps the new noises away from the sound-word check, which asks no helper", () => {
    for (const noise of MORE_NOISES) expect(SOUND_WORDS.has(noise), noise).toBe(false);
    for (const word of [...EVERYDAY_WORDS, ...MORE_NOISES]) expect(word).toBe(word.toLowerCase());
  });
});
