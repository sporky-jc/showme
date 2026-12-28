import { describe, expect, it } from "vitest";
import { askOf, hasIds, hintFor, nextTell, tellById, withoutAsk } from "./tells";
import type { TellSentence } from "./api/types";

const tell = (id: string, words: string): TellSentence => ({
  key: 1,
  id,
  technique: "senses",
  title: "Day",
  tell: words,
  image: `/${id}.jpg`,
});

describe("tellById", () => {
  it("finds a Tell by its id, wherever it is in the list", () => {
    const tells = [tell("day2", "Two"), tell("t-snow", "Snow"), tell("day1", "One")];
    expect(tellById(tells, "day1")?.tell).toBe("One");
    expect(tellById(tells, "t-snow")?.tell).toBe("Snow");
    expect(tellById(tells, "day3")).toBeUndefined();
    expect(tellById(tells, undefined)).toBeUndefined();
  });
});

describe("hasIds", () => {
  it("is false for a list saved before Tells had ids, or no list", () => {
    expect(hasIds([{ key: 1, title: "Day 1", tell: "It is cold outside.", image: "/x.jpg" }])).toBe(false);
    expect(hasIds([])).toBe(false);
    expect(hasIds([tell("day1", "One")])).toBe(true);
  });
});

describe("withoutAsk", () => {
  it.each([
    ["He dodged all the traps with ease. (Use a Simile)", "He dodged all the traps with ease."],
    ["The hot soup burned my mouth. (Use a Metaphor)", "The hot soup burned my mouth."],
    ["The gale blew the flowers back and forth. (Use Personification)", "The gale blew the flowers back and forth."],
    ["My mom is weak in the knee whenever she sees a mouse. (Use an Allusion)", "My mom is weak in the knee whenever she sees a mouse."],
  ])("takes the ask off %s", (words, shown) => {
    expect(withoutAsk(words)).toBe(shown);
  });

  it("leaves other Tells alone", () => {
    expect(withoutAsk("It is cold outside.")).toBe("It is cold outside.");
    expect(withoutAsk("Describe Pikachu.")).toBe("Describe Pikachu.");
  });
});

describe("nextTell", () => {
  const list = [tell("day1", "One"), tell("t-snow", "Snow (Use a Simile)"), tell("day2", "Two")];
  const wrote = (...titles: string[]) => titles.map((title) => ({ title, tell: "" }));
  const next = (sentences: { title: string; tell: string }[]) => nextTell(sentences, list)?.id;

  it("is the first on the list for a student who hasn't written yet", () => {
    expect(next([])).toBe("day1");
  });

  it("follows the list's order, whatever the ids say", () => {
    expect(next(wrote("day1"))).toBe("t-snow");
    expect(next(wrote("day1", "t-snow"))).toBe("day2");
  });

  it("comes back to a Tell that was missed", () => {
    expect(next(wrote("day2"))).toBe("day1");
    expect(next(wrote("day2", "day1"))).toBe("t-snow");
  });

  it("doesn't skip a Tell for two sentences on one", () => {
    expect(next(wrote("day1", "day1"))).toBe("t-snow");
  });

  it("counts an old sentence with another title for the Tell whose words it has, with or without the ask", () => {
    expect(next([{ title: "The room was messy.", tell: "One" }])).toBe("t-snow");
    expect(next([...wrote("day1"), { title: "Day 2", tell: "Snow" }])).toBe("day2");
    expect(next([...wrote("day1"), { title: "Day 2", tell: "Snow (Use a Simile)" }])).toBe("day2");
    expect(next([{ title: "Day 1", tell: "Something else" }])).toBe("day1");
  });

  it("goes by the title, not the words, when the title names a Tell", () => {
    expect(next([{ title: "day1", tell: "Two" }, { title: "t-snow", tell: "Two" }])).toBe("day2");
  });

  it("is none once every Tell is written: all done", () => {
    expect(next(wrote("t-snow", "day2", "day1"))).toBeUndefined();
    expect(nextTell([], [])).toBeUndefined();
  });
});

describe("askOf", () => {
  it("says what a Tell asks for, and nothing for the senses", () => {
    expect(askOf("simile")).toBe("This Tell asks for a simile");
    expect(askOf("allusion")).toBe("This Tell asks for an allusion");
    expect(askOf("personification")).toBe("This Tell asks for personification");
    expect(askOf("senses")).toBeNull();
    expect(askOf(undefined)).toBeNull();
  });
});

describe("hintFor", () => {
  it("asks for the senses, or for what the Tell asks for", () => {
    expect(hintFor("senses")).toBe("Show it with what you see, hear and feel.");
    expect(hintFor(undefined)).toBe("Show it with what you see, hear and feel.");
    expect(hintFor("simile")).toBe("Show it with a simile.");
    expect(hintFor("allusion")).toBe("Show it with an allusion.");
  });
});

describe("nextTell, for a student who starts at a set", () => {
  const list = (["beginner", "intermediate", "advanced"] as const).flatMap((level) =>
    [1, 2].map((n) => ({ key: 0, id: `${level}${n}`, technique: "senses" as const, level, title: "", tell: `${level} ${n}`, image: "" }))
  );
  const wrote = (...ids: string[]) => ids.map((title) => ({ title, tell: "" }));

  it("begins there, goes on to the sets after it, then to the ones they jumped over", () => {
    expect(nextTell([], list, "intermediate")?.id).toBe("intermediate1");
    expect(nextTell(wrote("intermediate1", "intermediate2"), list, "intermediate")?.id).toBe("advanced1");
    const later = wrote("intermediate1", "intermediate2", "advanced1", "advanced2");
    expect(nextTell(later, list, "intermediate")?.id).toBe("beginner1");
    expect(nextTell([...later, ...wrote("beginner1", "beginner2")], list, "intermediate")).toBeUndefined();
  });

  it("begins at the first Tell when nobody chose, or the list has no sets", () => {
    expect(nextTell([], list, null)?.id).toBe("beginner1");
    expect(nextTell([], list.map((tell) => ({ ...tell, level: undefined })), "advanced")?.id).toBe("beginner1");
  });
});
