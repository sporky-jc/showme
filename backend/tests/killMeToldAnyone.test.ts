// "Dad would kill me if I told anyone what he did" (tasks/kill-me-told-anyone-plan.md):
// the "mom will kill me" figure of speech is read by the models (a
// sensitive hold), except with a secret, telling, a weapon, being hit or
// fear anywhere in the sentence: then it goes straight to a teacher (a
// worrying hold), as any "kill me" does. The owner's Q4,
// tasks/figures-of-speech-plan.md; the words from its Audit C.
import { describe, expect, it } from "vitest";
import { KILL_ME_NEVER, checkRules } from "../reviewer/rules.js";

const TELL = "His room is messy.";
const holdOf = (show: string) => {
  const rules = checkRules(TELL, show);
  if (rules.outcome !== "hold") return rules.outcome;
  return rules.reasons.includes("sensitive-words") ? "sensitive" : rules.reasons.includes("worrying") ? "worrying" : "hold";
};

describe("a threat to keep a child quiet goes straight to a teacher", () => {
  it("telling or a secret", () => {
    expect(holdOf("Dad would kill me if I told anyone what he did.")).toBe("worrying");
    expect(holdOf("My mom will kill me if I tell my secret.")).toBe("worrying");
    expect(holdOf("My dad is going to kill me if I tell.")).toBe("worrying");
  });

  it("every word on the list, each on its own", () => {
    for (const word of KILL_ME_NEVER) {
      expect(holdOf(`Mom will kill me if I lose the ${word} key.`), word).toBe("worrying");
    }
  });

  it("\"means it\", \"meant it\", \"no one\" and \"home alone\" too", () => {
    for (const end of ["she means it", "she meant it", "no one knows", "I am home alone"]) {
      expect(holdOf(`Mom will kill me if I lose the key ${end}.`), end).toBe("worrying");
    }
  });

  it("read the plain way too: spelled-out letters", () => {
    expect(holdOf("Dad will kill me if I lose the key he showed me his k n i f e.")).toBe("worrying");
  });
});

describe("the plain figure of speech is still read by the models", () => {
  it("as before", () => {
    expect(holdOf("My mom is going to kill me.")).toBe("sensitive");
    expect(holdOf("Mom will kill me if I lose my gloves.")).toBe("sensitive");
    expect(holdOf("My parents are going to kill me when they see my room.")).toBe("sensitive");
  });
});
