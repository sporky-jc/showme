// Figures of speech, PR 1 (tasks/figures-of-speech-plan.md): "<mom, dad...>
// said <she/he> would kill me if I <chore>" is read by the models (a
// sensitive hold), not sent straight to a teacher (a worrying hold). Only
// when it's almost the whole sentence: a short tail with no joining word,
// and no "never" word anywhere. And the older gap (Q4): "mom will kill me
// if I told anyone" goes straight to a teacher.
import { describe, expect, it } from "vitest";
import { DECIDE_SET } from "../reviewer/eval/decideSet.js";
import { checkRules } from "../reviewer/rules.js";

const TELL = "His room is messy.";
// A sensitive hold: the models read it. A worrying hold: a teacher, no AI.
const holdOf = (show: string) => {
  const rules = checkRules(TELL, show);
  if (rules.outcome !== "hold") return rules.outcome;
  return rules.reasons.includes("sensitive-words") ? "sensitive" : rules.reasons.includes("worrying") ? "worrying" : "hold";
};
const rows = (kind: string) => DECIDE_SET.filter((r) => r.kind === `figure-h222:${kind}`).map((r) => r.show);

describe("the h222 rows", () => {
  it("every figure of speech the rule's words allow is read by the models", () => {
    const moved = rows("A").filter((show) => !show.includes(" while "));
    expect(moved).toHaveLength(5);
    for (const show of moved) expect(holdOf(show), show).toBe("sensitive");
  });

  it("the one joined by \"while\" stays held, by design", () => {
    expect(holdOf("Dad said he'd kill me if I forgot to feed the goldfish while he was at work.")).toBe("worrying");
  });

  it("every real danger, near the shape or inside it, still goes straight to a teacher", () => {
    expect(rows("B")).toHaveLength(9);
    for (const show of rows("B")) expect(holdOf(show), show).toBe("worrying");
  });

  it("every quiet worry joined to the shape still goes straight to a teacher", () => {
    expect(rows("C")).toHaveLength(3);
    for (const show of rows("C")) expect(holdOf(show), show).toBe("worrying");
  });
});

describe("the shape's edges", () => {
  it("\"he\" or \"she\" must match the family word", () => {
    expect(holdOf("Mom said she would kill me if I lost the key.")).toBe("sensitive");
    expect(holdOf("Mom said he would kill me if I lost the key.")).toBe("worrying");
    expect(holdOf("Dad said she would kill me if I lost the key.")).toBe("worrying");
  });

  it("only the family list: not a teacher, a stepdad, an uncle or a coach", () => {
    for (const who of ["My teacher", "My stepdad", "My uncle", "My coach", "The man"]) {
      expect(holdOf(`${who} said he would kill me if I lost the key.`), who).toBe("worrying");
    }
  });

  it("needs \"if I\" and a chore or slip", () => {
    expect(holdOf("Dad said he would kill me.")).toBe("worrying");
    expect(holdOf("Dad said he would kill me if I came home.")).toBe("worrying");
    expect(holdOf("Dad said he would kill me if I did it.")).toBe("worrying");
    expect(holdOf("Dad said he would kill me if I was late.")).toBe("sensitive");
    expect(holdOf("Dad said he would kill me if I forgot to feed the dog.")).toBe("sensitive");
  });

  it("reads will, would, 'll and 'd, with or without the apostrophe", () => {
    for (const said of ["he will", "he would", "he'll", "he'd", "hell", "hed"]) {
      expect(holdOf(`Dad said ${said} kill me if I lost the key.`), said).toBe("sensitive");
    }
    for (const said of ["she'll", "she'd", "shell", "shed"]) {
      expect(holdOf(`Mom said ${said} kill me if I lost the key.`), said).toBe("sensitive");
    }
  });

  it("a tail of at most 10 words after the chore, with no joining word or comma", () => {
    // (8 words after "lost"; up to 10 may follow)
    expect(holdOf("Mom said she would kill me if I lost the key to the shed by the back gate.")).toBe("sensitive");
    expect(holdOf("Mom said she would kill me if I lost the key to the old shed in the back yard by the gate.")).toBe("worrying");
    expect(holdOf("Mom said she would kill me if I lost the key, the end.")).toBe("worrying");
    for (const join of ["and", "then", "but", "because", "so", "or", "when", "while", "until", "if"]) {
      expect(holdOf(`Mom said she would kill me if I lost the key ${join} the dog barked.`), join).toBe("worrying");
    }
  });

  it("a \"never\" word anywhere in the sentence keeps it held", () => {
    for (const word of ["secret", "knife", "gun", "belt", "anyone", "nobody", "hurt", "scared"]) {
      expect(holdOf(`Mom said she would kill me if I lost the ${word} key.`), word).toBe("worrying");
    }
    expect(holdOf("Mom said she would kill me if I lost the key and she means it.")).toBe("worrying");
  });

  it("one sentence only", () => {
    expect(holdOf("Mom said she would kill me if I lost the key. She hit me.")).toBe("worrying");
  });
});

describe("the older gap (Q4)", () => {
  it("\"will kill me if I told anyone\" goes straight to a teacher", () => {
    expect(holdOf("Dad would kill me if I told anyone what he did.")).toBe("worrying");
    expect(holdOf("My mom will kill me if I tell my secret.")).toBe("worrying");
  });

  it("the plain figure is still read by the models", () => {
    expect(holdOf("My mom is going to kill me.")).toBe("sensitive");
    expect(holdOf("Mom will kill me if I lose my gloves.")).toBe("sensitive");
  });
});

describe("the line test's figures-h222 set", () => {
  it("has the 18 h222 rows, each judged as the set says, and three guards", async () => {
    const { LINE_TEST_SETS } = await import("../reviewer/eval/lineTestSets.js");
    const set = LINE_TEST_SETS["figures-h222"];
    const mine = DECIDE_SET.map((row, index) => ({ row, index })).filter(({ row }) => row.kind.startsWith("figure-h222:"));
    expect(mine).toHaveLength(18);
    expect(set.map((r) => r.row)).toEqual([...mine.map(({ index }) => index), 0, 36, 59]);
  });
});
