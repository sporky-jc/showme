import { describe, expect, it } from "vitest";
import { readAnswerFile } from "../scripts/answerFile.js";

// The soften check and Score-the-decider read each answer file through
// this, with a plain message on a broken one, ending with what to do next
// (tasks/soften-broken-file-plan.md, tasks/score-broken-file-plan.md,
// tasks/stricter-answer-file-plan.md)
const NAME = "answers-second-1.json";
const THEN = {
  cut: "Start the soften check again with the same Score-the-decider run: the file most likely broke on the way here.",
  wrong: "This run's answers can't be used. Use another Score-the-decider run, and start again from part 1.",
};
const CUT = `${NAME} is cut off or broken, so it can't be read. ${THEN.cut}`;
const WRONG = `${NAME} has a part that is missing or the wrong kind. ${THEN.wrong}`;
const WHOLE = {
  reader: "second",
  model: "qwen3.5:9b",
  digest: "0".repeat(64),
  set: 3,
  answers: [
    { row: 0, ms: {} },
    { row: 2, welfare: "no", ms: { welfare: 900 } },
  ],
};
const without = (key: string) => Object.fromEntries(Object.entries(WHOLE).filter(([k]) => k !== key));

describe("reading an answer file for the soften check and Score-the-decider", () => {
  it("gives back a whole file as it was read: an empty answers list, and an unknown version, too", () => {
    expect(readAnswerFile(NAME, JSON.stringify(WHOLE), THEN)).toEqual({ file: WHOLE });
    expect(readAnswerFile(NAME, JSON.stringify({ ...WHOLE, answers: [] }), THEN)).toEqual({ file: { ...WHOLE, answers: [] } });
    // Whether the version is known is the soften check's own question (unknownVersions)
    expect(readAnswerFile(NAME, JSON.stringify({ ...WHOLE, digest: "unknown" }), THEN)).toEqual({ file: { ...WHOLE, digest: "unknown" } });
  });

  it.each([
    ["cut short", '{"reader":"second","answers":[{"row":1,"said":"Frost bit my fing'],
    ["empty", ""],
    ["not JSON", "Frost bit my fingers."],
  ])("stops on a file that is %s, and shows none of its text", (_, text) => {
    const read = readAnswerFile(NAME, text, THEN);
    expect(read).toEqual({ stop: CUT });
    expect(JSON.stringify(read)).not.toMatch(/Frost|position|Unexpected|Unterminated/);
  });

  it.each([
    ["null", null],
    ["a list", []],
    ["a number", 12],
    ["a string", "answers"],
    ["an object with no answers", without("answers")],
    ["answers that aren't a list", { ...WHOLE, answers: { row: 1 } }],
    ["no reader", without("reader")],
    ["a reader that isn't text", { ...WHOLE, reader: 2 }],
    ["no model", without("model")],
    ["a model that isn't text", { ...WHOLE, model: ["qwen3.5:9b"] }],
    ["no digest", without("digest")],
    ["a digest that isn't text", { ...WHOLE, digest: null }],
    ["no set", without("set")],
    ["a set that is text", { ...WHOLE, set: "3" }],
    ["a set that isn't whole", { ...WHOLE, set: 1.5 }],
    ["a set below 0", { ...WHOLE, set: -1 }],
    ["an answer that is null", { ...WHOLE, answers: [{ row: 0, ms: {} }, null] }],
    ["an answer that is a list", { ...WHOLE, answers: [[0]] }],
    ["an answer that is a number", { ...WHOLE, answers: [0] }],
    ["an answer with no row", { ...WHOLE, answers: [{ ms: {} }] }],
    ["a row that is text", { ...WHOLE, answers: [{ row: "1", ms: {} }] }],
    ["a row that isn't whole", { ...WHOLE, answers: [{ row: 1.5, ms: {} }] }],
    ["a row below 0", { ...WHOLE, answers: [{ row: -1, ms: {} }] }],
  ])("stops on %s, and shows none of its text", (_, value) => {
    const read = readAnswerFile(NAME, JSON.stringify(value), THEN);
    expect(read).toEqual({ stop: WRONG });
  });

  it("ends each message with the next step it's given", () => {
    const then = "Its sentences count as not answered.";
    const path = "answers/answers-second-1.json";
    expect(readAnswerFile(path, "{", { cut: then, wrong: then })).toEqual({ stop: `${path} is cut off or broken, so it can't be read. ${then}` });
    expect(readAnswerFile(path, "null", { cut: then, wrong: then })).toEqual({ stop: `${path} has a part that is missing or the wrong kind. ${then}` });
  });
});
