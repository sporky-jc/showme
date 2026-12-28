import { describe, expect, it } from "vitest";
import approved from "../../tasks/start-quiz.json";
import { REFRESHERS } from "./refreshers";
import { QUESTIONS, suggestSet } from "./startQuiz";

const y = true;
const n = false;

describe("the starting quiz", () => {
  it("asks the six questions the owner approved, to the letter", () => {
    expect(QUESTIONS).toEqual(approved.map(({ about, q, line, choices, answer }) => ({ about, q, line, choices, answer })));
  });

  it("gives away no answer the refreshers use", () => {
    const lessons = JSON.stringify(REFRESHERS);
    for (const { choices } of QUESTIONS) for (const words of choices) if (words.includes(" ")) expect(lessons).not.toContain(words);
  });

  it.each([
    // Showing, senses, simile
    [[n, y, y], "beginner"],
    [[y, n, n], "beginner"],
    [[n, n, n], "beginner"],
    [[y, y, n], undefined],
    [[y, n, y], undefined],
    // Then hyperbole, personification, alliteration
    [[y, y, y, y], undefined],
    [[y, y, y, y, y], undefined],
    [[y, y, y, y, y, y], "advanced"],
    [[y, n, y, y, y, y], "advanced"],
    [[y, y, y, y, y, n], "intermediate"],
    [[y, y, y, n, n, n], "intermediate"],
  ])("%j suggests %s", (right, set) => {
    expect(suggestSet(right)).toBe(set);
  });
});
