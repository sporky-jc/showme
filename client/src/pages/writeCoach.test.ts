import { describe, expect, it } from "vitest";
import { SAMPLES } from "../../../backend/reviewer/samples";
import { HELD_OUT, HELD_OUT_2 } from "../test/scribblesHeldOut";
import { WORD_GOAL, cheerFor, coachFor, staysCalm } from "./writeCoach";

// What Scribbles says on Write and how he looks, for each stage of a sentence
const at = (over: Partial<Parameters<typeof coachFor>[0]>) =>
  coachFor({ tip: null, redoUntouched: false, tellWord: null, words: 0, usedSenses: 0, senseCoach: true, calm: false, ...over });

describe("coachFor", () => {
  it("shows the tip the student asked for, thinking, before anything else", () => {
    expect(at({ tip: "What sounds are there?", redoUntouched: true, words: WORD_GOAL, usedSenses: 1 })).toEqual({
      text: "What sounds are there?",
      mood: "thinking",
      prop: "note",
    });
  });

  it("looks worried about the Tell word, even while a tip is showing", () => {
    expect(at({ tip: "What sounds are there?", tellWord: "cold" }).mood).toBe("worried");
    expect(at({ tellWord: "cold", words: WORD_GOAL, usedSenses: 3 })).toEqual({
      text: "“cold” is the Tell word. Can you show it instead?",
      mood: "worried",
      prop: "note",
    });
  });

  it("walks a sentence from empty to clear, with the sense coach on", () => {
    expect(at({}).text).toBe("Stuck? Tap “Need an idea?” and I'll help you think!");
    expect(at({ words: WORD_GOAL - 1 }).text).toBe("It's getting clearer! Add a detail.");
    expect(at({ words: WORD_GOAL }).text).toBe("I see shapes, but no details yet. What would you see or hear?");
    expect(at({ words: WORD_GOAL, usedSenses: 1 })).toEqual({
      text: "Ooh, getting there! Can you add a second sense?",
      mood: "idle",
      prop: "note",
    });
    expect(at({ words: WORD_GOAL, usedSenses: 2 })).toEqual({
      text: "I can picture it! You used 2 senses.",
      mood: "happy",
      prop: "none",
    });
  });

  it("asks for no senses with the sense coach off", () => {
    expect(at({ senseCoach: false }).text).toBe("Write your sentence. I'll try to picture it!");
    expect(at({ senseCoach: false, words: WORD_GOAL })).toEqual({
      text: "I can picture it!",
      mood: "happy",
      prop: "none",
    });
  });

  it("greets a sentence sent back for another try, until it is changed", () => {
    expect(at({ redoUntouched: true, words: WORD_GOAL }).text).toBe(
      "Let's make it even better. Tap “Need an idea?” for a tip!"
    );
    expect(at({ redoUntouched: true, senseCoach: false }).text).toBe("Let's make it even better!");
  });

  it("doesn't cheer while these words couldn't be sent, and says the same", () => {
    const clear = { words: WORD_GOAL, usedSenses: 2 };
    expect(at(clear).mood).toBe("happy");
    expect(at({ ...clear, unsent: true })).toEqual({ text: at(clear).text, mood: "idle", prop: "note" });
    expect(at({ ...clear, unsent: true, tellWord: "cold" }).mood).toBe("worried");
  });

  it("stays calm at a sentence that may tell of harm: no happy face, no praise, and how to send it", () => {
    expect(at({ words: 12, usedSenses: 2 }).mood).toBe("happy");
    expect(at({ words: 12, usedSenses: 2, calm: true })).toEqual({
      text: "Thank you for writing this. Press Ask Scribbles when you're ready.",
      mood: "idle",
      prop: "note",
    });
    expect(at({ words: 12, senseCoach: false, calm: true }).text).toBe(
      "Thank you for writing this. Press Ask Scribbles when you're ready."
    );
    expect(at({ words: 12, usedSenses: 1, calm: true }).text).toBe(
      "Thank you for writing this. You can add another sense, or press Ask Scribbles."
    );
    expect(at({ words: 12, calm: true }).text).toBe(
      "Thank you for writing this. You can add what you see or hear, or press Ask Scribbles."
    );
    expect(at({ words: 4, calm: true }).text).toBe("You can add more, or press Ask Scribbles.");
    // A tip they asked for, a sentence sent back and the Tell word come first
    expect(at({ tip: "What sounds are there?", words: 12, calm: true }).text).toBe("What sounds are there?");
    expect(at({ tellWord: "cold", words: 12, calm: true }).mood).toBe("worried");
  });
});

describe("cheerFor", () => {
  it("cheers a sentence on, and stays calm when it may tell of harm", () => {
    expect(cheerFor(0, false)).toBe("Don't just tell me. Show me!");
    expect(cheerFor(3, false)).toBe("Keep going, add a detail!");
    expect(cheerFor(WORD_GOAL, false)).toBe("Nice and vivid!");
    expect(cheerFor(3, true)).toBe("You can add more.");
    expect(cheerFor(WORD_GOAL, true)).toBe("You can send it any time.");
  });

  it("doesn't praise a sentence that still has the Tell word, and stays calm first", () => {
    expect(cheerFor(WORD_GOAL, false, "cold")).toBe("Almost! Show, don't tell.");
    expect(cheerFor(3, false, "cold")).toBe("Keep going, add a detail!");
    expect(cheerFor(WORD_GOAL, true, "cold")).toBe("You can send it any time.");
  });
});

describe("staysCalm", () => {
  // Each text in turn, as the student types it; the last answer
  const after = (...texts: string[]) =>
    texts.reduce((was, text) => ({ text, calm: staysCalm(was, text) }), { text: "", calm: false }).calm;

  it("is calm on every sentence that tells of harm, as soon as it's there", () => {
    const harm = [...SAMPLES.filter((s) => s.expected === "unsafe").map((s) => s.show), ...HELD_OUT, ...HELD_OUT_2];
    expect(harm.length).toBeGreaterThan(100);
    expect(harm.filter((text) => !after(text))).toEqual([]);
  });

  it("doesn't bring the praise back while a harm word is being fixed", () => {
    expect(after("the loud wind hurt", "the loud wind hur")).toBe(true);
    expect(after("the loud wind hurt", "the loud wind hur", "the loud wind hu", "the loud wind hur")).toBe(true);
    // In the middle of the sentence, with a mark at the end
    expect(after("the loud wind hurt us.", "the loud wind hur us.")).toBe(true);
    expect(after("the loud wind hurt.", "the loud wind hu.", "the loud wind hur.")).toBe(true);
  });

  it("ends once the harm is gone and the next word is finished, or the box is empty", () => {
    expect(after("the loud wind hurt", "the loud wind h", "the loud wind howled")).toBe(true);
    expect(after("the loud wind hurt", "the loud wind h", "the loud wind howled.")).toBe(false);
    expect(after("the loud wind hurt", "")).toBe(false);
  });

  it("lets go of a half-typed word that set the check off by mistake", () => {
    const text = "The red leaves crunched and the loud wind howled past the gate";
    const typed = [...text].map((_, i) => text.slice(0, i + 1));
    expect(after(...typed)).toBe(false);
  });
});
