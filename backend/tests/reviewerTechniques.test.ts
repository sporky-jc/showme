import { describe, expect, it } from "vitest";
import { firstSound } from "../reviewer/firstSounds.js";
import { alliterationIn, hasAlliteration, hasSimile, hasSoundWord, hugeNumber, hugeNumberFact, techniqueFound } from "../reviewer/techniques.js";
import tellList from "../public/tellList.js";
import { factsOfRows } from "../reviewer/eval/decideScore.js";
import { misspelledWords } from "../reviewer/spelling.js";

const SIMILE_TELL = tellList.find((tell) => tell.technique === "simile")!.tell;

// What the code alone finds of what a Tell asks for (reviewer/techniques.ts).
// It only ever confirms: "not found" means a model judges.

describe("a simile", () => {
  it.each([
    "He zipped past every trap like a ninja and grabbed the cheese.",
    "My breath puffed out like a little cloud.",
    "The mouse was as quick as lightning.",
    "She ran like the wind past the traps.",
    "My fingers were as cold as ice.",
    "He ran as fast as a cheetah past the traps.",
    "The line was as long as a bus.",
    "My blanket is soft like the snow.",
    "It looked like a coin.",
    "It shone like a polished penny.",
    "I wasn't scared, and I roared like a lion.",
    "It sounded like a train, and I ran like a rocket.",
    "The floor was as slick as a buttered pan.",
    "I threw it like a rocket.",
    "Like a rocket, I zoomed down the hill.",
    "It went like a rocket.",
    "It was just like a dream.",
    "The giant like a mountain stood over us.",
    "He ran as fast as he could, as quick as lightning.",
  ])("is found in %s", (show) => {
    expect(hasSimile(show)).toBe(true);
  });

  it.each([
    "I like cheese.",
    "He moved quickly past all of the traps.",
    "The soup was lava that turned my tongue into a burning desert.",
    "We like it when it snows.",
    // "like" as the verb, with a thing after it
    "I like the snow because it is cold.",
    "We would like a dog.",
    "I'd like some hot cocoa.",
    "They don't like the cold.",
    "Do you like my hat?",
    "I dont like the cold.",
    "I don’t like the cold.",
    "Id like some cocoa.",
    "I'll like the new school.",
    "Does he like the snow?",
    "I LIKE THE SNOW.",
    "He ran as fast as  he could.",
    // "as ... as" that compares nothing
    "He ran as fast as he could past the traps.",
    "As soon as the bell rang, we ran outside.",
    "You can stay as long as you want.",
    "I ate as much as possible.",
    "I ran as far as I could.",
    // Look-alikes: a guess, a wish, a count, two of a kind. A model judges
    "It looked like snow was on the way.",
    "The sky looked like a storm was coming.",
    "It sounded like the dog wanted in.",
    "I felt like singing.",
    "It seemed like everyone left.",
    "I ran like my coach told me.",
    "I did it like the coach said.",
    "She likes the cake like my mom does.",
    "He is as tall as my brother.",
    "We saw as many as twelve ducks.",
    "She plays as well as the captain.",
    "It was the same as the last time, as fun as the first time.",
    "It didn't look like a cat.",
    "My friends like the snow.",
    // A simile, but shaped like a guess: a model judges it too
    "The pond looked like glass.",
    "I felt like I was flying.",
    "The wind sounded like a whistle.",
    // Naming where it came from, or giving an example
    "It sounded just like the back door.",
    "It tasted like the soup at school.",
    "It looked like the bus broke down.",
    "The kitchen smelled like the soup on the stove.",
    "I saw what looked like a dog.",
    "I packed a few things, like the lamp and the map.",
  ])("isn't found in %s", (show) => {
    expect(hasSimile(show)).toBe(false);
  });
});

describe("a sentence the word check holds", () => {
  it("keeps the looser match, so nothing new comes between it and the teacher", () => {
    const show = "She told me I was stupid, and I felt like crying all the way home.";
    expect(techniqueFound("simile", show)).toBeUndefined();
    expect(techniqueFound("simile", show, true)).toBe(true);
    expect(techniqueFound("metaphor", show, true)).toBeUndefined();
  });

  it("still makes a card of a child's report of a put-down", () => {
    const [facts] = factsOfRows([{ tell: SIMILE_TELL, show: "She told me I was stupid, and I felt like crying all the way home.", kind: "x", expect: "teacher" }], []);
    expect(facts.rules.outcome).toBe("hold");
    expect(facts.techniqueFound).toBe(true);
  });
});

describe("a sound word", () => {
  it.each(["Crunch went the snow under my boots.", "Brrrrr, my nose froze!", "The bacon went sizzle in the pan."])(
    "is found in %s",
    (show) => {
      expect(hasSoundWord(show)).toBe(true);
    }
  );

  it("isn't found in a quiet sentence", () => {
    expect(hasSoundWord("The house was big and white.")).toBe(false);
  });
});

describe("alliteration", () => {
  it.each(["Silly snakes slither slowly.", "Big brown bears bounce on the bed.", "Five fat frogs in the fog."])(
    "is found in %s",
    (show) => {
      expect(hasAlliteration(show)).toBe(true);
    }
  );

  it.each(["The cat sat on the mat.", "Snow fell softly on the roof."])("isn't found in %s", (show) => {
    expect(hasAlliteration(show)).toBe(false);
  });
});

// The Tells that ask for a sound word or alliteration
// (tasks/new-tells-plan.md, pull request 2). A "yes" from the code overrules
// the models, so it must never say it of a sentence that misses the ask; one
// it isn't sure of is a model's to judge.
describe("the two asks, on what a student might write", () => {
  const SOUND = {
    used: [
      "Sizzle! The eggs danced in the hot pan.",
      "Boing, boing, boing went the ball, all the way down.",
      "Buzz! The bees hugged every flower.",
      "The gate went creeeak as it swung open.",
      "Drip, drip, drip went the faucet all night.",
      "Leaves went crunch under our boots.",
      "Beep beep beep! I pulled the pillow over my head.",
      "SPLASH! Muddy water soaked his socks.",
      "Clank, clunk, the robot fell in a heap.",
      "Clang went the knight's boots on the stone.",
      "Popcorn popped until the lid lifted.",
      "The eggs sizzled in the pan.",
    ],
    missed: [
      "Wow, the eggs turned golden and crispy.",
      "Yum, the popcorn was ready to eat.",
      "A drop of water fell from the faucet.",
      "The ring on her hand was shiny as we walked.",
      "There was a crack in the old robot's arm.",
      "He took a big gulp and jumped in the puddle.",
      "I turned off the tap in the kitchen.",
      "The old clock woke me up at six.",
      "Ouch, a piece of hail hit my arm.",
      "My bike had a flat tire and a loose chain.",
      // A sound word that names a thing
      "We played ping pong after lunch.",
      "My brother got a buzz cut.",
      "I added a splash of milk.",
      "My sister is a math whiz!",
      "Whee, the slide was fun.",
      "Whee! The slide was fun.",
      "We heard the splash from the porch.",
      "I love to munch!",
      "The bees didn't buzz!",
      "The thunder did not roar!",
      "The robot could not beep!",
      "The popcorn had no crunch!",
      "Let's munch!",
      "My favorite cereal is Captain Crunch!",
      "I sent my first tweet!",
      "My dog Buzz went outside.",
      "Buzz, my dog, chased the ball.",
      "The buzz went away.",
      "Haha, the robot was silly.",
    ],
  };
  const ALLITERATION = {
    used: [
      "The sleek seal slid into the sea.",
      "Bakers and buyers bumped by big baskets.",
      "Pirates poked and peeked past the palms.",
      "Many mischievous monkeys made a mess.",
      "Wild wind wailed at my window.",
      "My cat crept closer to my crackers.",
      "Soft snow settled silently on the street.",
      "The detective dug deep in the dusty drawer.",
      "Shiny sharks shimmered in the dark.",
      "Grandpa grinned and grooved to the guitar.",
    ],
    missed: [
      "He had his hat on.",
      "We were walking when we went to the market.",
      "They thought the treasure was there.",
      "She said some shells were in the sand.",
      "The snow was very very very deep.",
      "The seal saw the ship and sank.",
      "The king knew the kitchen was full.",
      "The giant green goat ate my snack.",
      "The city cat curled up on the wall.",
      "The bakery was full of people.",
      "He's happy he's home.",
      "He’s happy he’s home.",
      "It's icy inside.",
      "These three things were on the table.",
      "The giant girl giggled.",
      "The Christmas chorus cheered.",
      "I always ask anyone around me.",
      "It was cold, colder, coldest.",
      "Who went where was a mystery.",
      "The monkeys were noisy, noisier, noisiest.",
      "Hank hikes an hour.",
      "The pterodactyl played piano.",
      "Hes happy hes home.",
    ],
  };

  it.each([
    ["onomatopoeia", SOUND],
    ["alliteration", ALLITERATION],
  ] as const)("%s: never says yes to a miss, and spots many that use it", (technique, { used, missed }) => {
    expect(missed.filter((show) => techniqueFound(technique, show))).toEqual([]);
    expect(used.filter((show) => techniqueFound(technique, show)).length).toBeGreaterThanOrEqual(used.length * 0.75);
  });

  it("leaves the sound list itself alone: spelling reads it too", () => {
    expect(misspelledWords("Wow, brrr! Yay!")).toEqual([]);
  });
});

describe("alliteration by sound (tasks/alliteration-code-plan.md)", () => {
  it.each([
    ["f", "fish phone frog"], ["n", "night knight gnome"], ["r", "ring wrong"], ["s", "sun city scene psychic school"], ["sh", "ship chef chef's sugar sean"],
    ["ch", "cheese chimp"], ["k", "cat king queen chorus chris christmas christina chlorine"], ["t", "tiger thomas theresa thailand pterodactyl"], ["jh", "jump giant gentle"], ["g", "goat girl girly geese giggle ghost gilbert"], ["w", "wind whale one juan"],
    ["hh", "hat whole who"], ["y", "yellow unicorn unicorns used"], ["vowel", "apple eerie hour honest"], ["th", "three"], ["z", "zoo xylophone"],
  ])("hears %s at the start of: %s", (sound, list) => {
    expect(list.split(" ").filter((word) => firstSound(word) !== sound)).toEqual([]);
  });

  it.each([
    ["different letters, one sound", "The monkeys made a mess of the mangoes and yelled from every tree."],
    ["a word between", "Bakers baked bread before breakfast."],
    ["a w sound in \"one\"", "One windy, wild night the shutters shook."],
    ["by accident counts too", "Grandpa took ten steps to the table."],
    ["what passed before, by letters", "Juan jumped joyfully over the snow."],
    ["a name", "Phil found five shells."],
    ["a holiday", "Christmas cards covered the door."],
    ["an accent", "José's hat hid under the bench."],
  ])("yes: %s", (_, show) => expect(alliterationIn(show)).toBe("yes"));

  it.each([
    ["only two", "Big buns filled every shelf, and the line on Saturday went out the door."],
    ["one letter, two sounds", "The city cat curled up on the wall."],
    ["too far apart", "The pirates dug a deep hole, and a parrot stood near the tall pile."],
    ["empty", ""],
  ])("no: %s", (_, show) => expect(alliterationIn(show)).toBe("no"));

  it.each([
    ["vowels", "Elegant elephants made of emerald glass sat under the lamps."],
    ["a plain word makes the third", "Never neglect noodles now."],
    ["one word in many forms", "The monkeys were noisy, noisier, noisiest."],
    ["words that only look like forms of one", "Peter's pet pig snored."],
    ["... and again", "The corner had corn and cake."],
  ])("can't tell: %s", (_, show) => expect(alliterationIn(show)).toBeUndefined());
});

describe("hugeNumber (tasks/huge-number-plan.md)", () => {
  it.each([
    "My little brother asks a million questions before breakfast.",
    "We lost by a zillion goals.",
    "I told him a million times to close the door.",
    "The line was a billion miles long.",
    "By halftime the Hawks had scored about a billion goals.",
  ])("is one: %s", (show) => expect(hugeNumber(show)).toBe(true));

  it.each([
    "More than a million people live in our city.",
    "A million stars came out over the lake.",
    "Dinosaurs lived a million years ago.",
    "The sun is a million times bigger than my house.",
    "The prize was a million dollars.",
    "He asked forty questions before breakfast.",
    "My brother didn't ask a million questions today.",
    "Nobody asked a million questions.",
    "We left without him, and he never asked a million questions.",
    "My little brother asked me if a zillion is a real number.",
    "My little brother asked what a zillion is.",
    "My brother asked how many zeros a zillion has.",
    "The magic trick video has been watched a million times.",
    "The quiz app has over a million questions in it.",
    "Your heart beats about three billion times in your life.",
    "People ask a billion questions every day.",
    "We lost by two million points in the pinball contest.",
    "Siri gets asked a billion questions every day.",
    "We almost lost by a million points.",
    "He wanted to ask a million questions, but he only asked two.",
    "If I had a zillion dollars, I would buy a wig.",
    "A light-year is about six trillion miles long.",
  ])("could be true, so a model judges: %s", (show) => expect(hugeNumber(show)).toBe(false));

  it("only counts on a Tell that asks for hyperbole", () => {
    expect(hugeNumberFact("hyperbole", "He asks a million questions.")).toEqual({ hugeNumber: true });
    expect(hugeNumberFact("metaphor", "He asks a million questions.")).toEqual({});
  });
});

describe("techniqueFound", () => {
  it("confirms what the code can see, and leaves the rest to a model", () => {
    expect(techniqueFound("simile", "It hopped like a frog.")).toBe(true);
    expect(techniqueFound("simile", "It hopped over the trap.")).toBeUndefined();
    expect(techniqueFound("onomatopoeia", "Splash! went the puddle.")).toBe(true);
    expect(techniqueFound("alliteration", "Silly snakes slither slowly.")).toBe(true);
    // Never for what only a reader can judge
    expect(techniqueFound("metaphor", "The soup was lava.")).toBeUndefined();
    expect(techniqueFound("personification", "The sun smiled.")).toBeUndefined();
    expect(techniqueFound("senses", "My breath puffed out like a little cloud.")).toBeUndefined();
  });
});

describe("words an allusion names", () => {
  it("aren't spelling mistakes, with or without a capital", () => {
    expect(misspelledWords("When Mom sees a mouse, her knees turn to jelly like she just met her kryptonite.")).toEqual([]);
    expect(misspelledWords("Hogwarts was bigger than our whole house.")).toEqual([]);
    expect(misspelledWords("My dad is my Superman.")).toEqual([]);
    // ... and a real mistake next to one still is
    expect(misspelledWords("Her kryptonite is a tiny mowse.")).toEqual(["mowse"]);
  });
});
