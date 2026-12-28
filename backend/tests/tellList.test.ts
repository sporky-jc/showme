import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import { SETS, TECHNIQUES } from "../contract/api.js";
import ORDER from "../../tasks/tell-library/order.json" with { type: "json" };
import { checkRules } from "../reviewer/rules.js";
import tellList, { setOf, tellForTitle } from "../public/tellList.js";

// The first 35: students have written for every one of these, and each
// sentence names its Tell by id ("day1".."day35"). Changing an id or the words
// would change old sentences' Tells and their gallery photos. Their place in
// the list may change (tasks/new-tells-plan.md).
const CLASSIC = [
  "It is cold outside.",
  "It is hot outside.",
  "His room is messy.",
  "Her room is clean.",
  "The house is super big.",
  "The house is very small.",
  "The party was fun.",
  "That class was boring.",
  "I am so tired.",
  "I can't fall asleep.",
  "The king is rich.",
  "The students were very loud, and the teacher couldn't do anything about it.",
  "He is late, and his train just left.",
  "She almost drowned in the pool.",
  "Describe Godzilla.",
  "Describe Pikachu.",
  "The car is super fast.",
  "It rained a lot this weekend.",
  "The movie scared the little boy.",
  "The meal was delicious.",
  "Our lunch was gross.",
  "We can not see anything in this fog.",
  "The plants were colorful.",
  "My leg hurts.",
  "It was dark outside.",
  "This test is hard.",
  "Describe your perfect pet.",
  "The flood was devastating.",
  "Fourth of July was great.",
  "Describe your favorite pastime.",
  "He dodged all the traps with ease. (Use a Simile)",
  "The hot soup burned my mouth. (Use a Metaphor)",
  "The gale blew the flowers back and forth. (Use Personification)",
  "I lost my bike, and I got an F on my math test. (Use Hyperbole)",
  "My mom is weak in the knee whenever she sees a mouse. (Use an Allusion)",
];

const find = (id: string) => tellList.find((tell) => tell.id === id);

describe("the first 35 Tells", () => {
  it.each(CLASSIC.map((words, i) => [i + 1, words] as const))("keep their id, key and words: day%i", (day, words) => {
    expect(find(`day${day}`)).toMatchObject({ key: day, tell: words });
  });

  it("ask for the senses up to day30, and for the figure of speech their words name after", () => {
    for (let day = 1; day <= 30; day++) expect(find(`day${day}`)?.technique).toBe("senses");
    expect([31, 32, 33, 34, 35].map((day) => find(`day${day}`)?.technique)).toEqual([
      "simile",
      "metaphor",
      "personification",
      "hyperbole",
      "allusion",
    ]);
  });
});

describe("the whole list", () => {
  it("is 150 Tells, in the order the owner read (tasks/tell-library/order.json)", () => {
    expect(tellList.map((tell) => tell.id)).toEqual(ORDER);
    expect(tellList).toHaveLength(150);
  });

  it("has the three sets one after the other, 50 Tells each", () => {
    expect(tellList.map((tell) => tell.level)).toEqual(SETS.flatMap((set) => Array<string>(50).fill(set)));
  });

  it("starts a new student with the same seven as ever", () => {
    expect(tellList.slice(0, 7).map((tell) => tell.id)).toEqual(["day1", "day2", "day3", "day4", "day5", "day6", "day7"]);
  });

  // Scribbles finds what a Tell asks for by its words (reviewer/line.ts), and
  // so does an old sentence (client/src/tells.ts, nextTell)
  it("has no id, key or words twice", () => {
    for (const of of ["id", "key", "tell"] as const) expect(new Set(tellList.map((tell) => tell[of])).size, of).toBe(150);
    expect(new Set(tellList.map(({ tell }) => tell.replace(/ \(Use .*\)$/, ""))).size).toBe(150);
  });

  it("says in each Tell's words what it asks for, and nothing for the senses", () => {
    const asks = {
      senses: "",
      simile: "(Use a Simile)",
      metaphor: "(Use a Metaphor)",
      personification: "(Use Personification)",
      hyperbole: "(Use Hyperbole)",
      allusion: "(Use an Allusion)",
      alliteration: "(Use Alliteration)",
      onomatopoeia: "(Use Onomatopoeia)",
    };
    for (const { tell, technique } of tellList) expect(/\(.*\)$/.exec(tell)?.[0] ?? "", tell).toBe(asks[technique]);
  });

  it("asks only for what the website knows, and for each of them", () => {
    expect(new Set(tellList.map((tell) => tell.technique))).toEqual(new Set(TECHNIQUES));
  });

  // A Tell must not lead a child to words the rules hold for a person
  it.each([
    ["t-lost-forest", "Every tree looked the same, and my voice came back to me with no answer."],
    ["t-mad-sister", "Her arms folded tight and her door slammed so hard the picture fell."],
    ["t-homesick", "I hugged my pillow and counted how many sleeps were left."],
    ["t-friend-moved", "I waved until the truck was a dot, then sat on her empty steps."],
    ["t-big-wave", "The giant wave roared like a lion and swallowed our sand castle."],
    ["t-long-line", "The line was so long that I grew a beard before the ride."],
    ["t-small-player", "She punched the air like Wonder Woman and saved the last pancake."],
    ["t-small-player", "She wants to fight bad guys like Batman."],
  ])("lets an ordinary answer through: %s", (id, show) => {
    expect(checkRules(find(id)!.tell, show)).toEqual({ outcome: "pass" });
  });
});

describe("tellForTitle", () => {
  it("finds a Tell by its id", () => {
    expect(tellForTitle("day1")).toBe(CLASSIC[0]);
    expect(tellForTitle("day35")).toBe(CLASSIC[34]);
    expect(tellForTitle("t-bacon-pan")).toBe("The eggs were cooking. (Use Onomatopoeia)");
  });

  it("finds nothing for a title that isn't a Tell's id", () => {
    for (const title of ["day0", "day36", "day01", "Day 1", "The room was messy.", ""]) {
      expect(tellForTitle(title)).toBeUndefined();
    }
  });
});

describe("GET /", () => {
  it("sends each Tell's id and technique", async () => {
    const res = await request(app).get("/");
    expect(res.body[0]).toMatchObject({ id: "day1", technique: "senses" });
    expect(res.body[10]).toMatchObject({ id: tellList[10].id, technique: "simile" });
  });

  it("knows which set a student is in: their next Tell's, not the one they started at", () => {
    const ids = (from: number, to: number) => new Set(tellList.slice(from, to).map((tell) => tell.id));
    expect(setOf(new Set())).toBe("beginner");
    expect(setOf(new Set(), "advanced")).toBe("advanced");
    expect(setOf(ids(0, 49))).toBe("beginner");
    expect(setOf(ids(0, 50))).toBe("intermediate");
    // Everything from Stretch on is written: back to the ones they jumped over
    expect(setOf(ids(50, tellList.length), "intermediate")).toBe("beginner");
    expect(setOf(ids(0, tellList.length), "intermediate")).toBe("intermediate");
  });
});
