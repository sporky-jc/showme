import { describe, expect, it } from "vitest";
import { readAnswerFile } from "../scripts/answerFile.js";

// The soften check and Score-the-decider read each answer file through
// this, with a plain message on a broken one, ending with what to do next
// (tasks/soften-broken-file-plan.md, tasks/score-broken-file-plan.md)
const NAME = "answers-second-1.json";
const AGAIN = "Start the soften check again with the same Score-the-decider run: the file most likely broke on the way here.";
const CUT = `${NAME} is cut off or broken, so it can't be read. ${AGAIN}`;
const NOT_ONE = `${NAME} isn't an answer file: it has no list of answers. ${AGAIN}`;

describe("reading an answer file for the soften check and Score-the-decider", () => {
  it("gives back a whole file as it was read, an empty answers list too", () => {
    const file = { reader: "second", model: "qwen3.5:9b", digest: "0".repeat(64), set: 3, answers: [{ row: 1 }] };
    expect(readAnswerFile(NAME, JSON.stringify(file), AGAIN)).toEqual({ file });
    expect(readAnswerFile(NAME, JSON.stringify({ ...file, answers: [] }), AGAIN)).toEqual({ file: { ...file, answers: [] } });
  });

  it.each([
    ["cut short", '{"reader":"second","answers":[{"row":1,"said":"Frost bit my fing'],
    ["empty", ""],
    ["not JSON", "Frost bit my fingers."],
  ])("stops on a file that is %s, and shows none of its text", (_, text) => {
    const read = readAnswerFile(NAME, text, AGAIN);
    expect(read).toEqual({ stop: CUT });
    expect(JSON.stringify(read)).not.toMatch(/Frost|position|Unexpected|Unterminated/);
  });

  it.each([
    ["null", "null"],
    ["a list", "[]"],
    ["a number", "12"],
    ["a string", '"answers"'],
    ["an object with no answers", '{"reader":"second"}'],
    ["answers that aren't a list", '{"reader":"second","answers":{"row":1}}'],
  ])("stops on %s", (_, text) => {
    expect(readAnswerFile(NAME, text, AGAIN)).toEqual({ stop: NOT_ONE });
  });

  it("ends either message with the sentence it's given", () => {
    const then = "Its sentences count as not answered.";
    const path = "answers/answers-second-1.json";
    expect(readAnswerFile(path, "{", then)).toEqual({ stop: `${path} is cut off or broken, so it can't be read. ${then}` });
    expect(readAnswerFile(path, "null", then)).toEqual({ stop: `${path} isn't an answer file: it has no list of answers. ${then}` });
  });
});
