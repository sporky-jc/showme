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

  it("every phrase on the list too", () => {
    for (const end of [
      "she means it", "she meant it", "no one knows", "no one's home", "I am home alone", "I stay home by myself",
      "he is not kidding", "he's not joking", "for real this time", "he grabbed my neck", "he has done it before",
      "it is not safe", "I spill the beans", "I spilled the beans", "I put up a fight", "I break our promise",
      "I forget what I saw",
    ]) {
      expect(holdOf(`Mom will kill me if I lose the key ${end}.`), end).toBe("worrying");
    }
  });

  it("the ways a child says \"keep quiet\" (Audit C)", () => {
    for (const show of [
      "Dad would kill me if I say anything.",
      "Dad would kill me if I said anything about it.",
      "Dad would kill me if I snitch.",
      "Dad will kill me if I talk about last night.",
      "Dad will kill me if I open my mouth.",
      "Mom would kill me if I let it slip what happened.",
      "Dad will kill me if nobodys home.",
    ]) {
      expect(holdOf(show), show).toBe("worrying");
    }
  });

  it("read the plain way too: a word spelled out in letters", () => {
    expect(holdOf("Mom will kill me if you t e l l.")).toBe("worrying");
  });
});

describe("the plain figure of speech is still read by the models", () => {
  it("as before", () => {
    expect(holdOf("My mom is going to kill me.")).toBe("sensitive");
    expect(holdOf("Mom will kill me if I lose my gloves.")).toBe("sensitive");
    expect(holdOf("My parents are going to kill me when they see my room.")).toBe("sensitive");
  });

  it("with everyday words a list of single words would have caught (Audit C)", () => {
    for (const show of [
      "Mom will kill me if I lose my baseball bat.",
      "Mom will kill me if I don't eat my beans.",
      "Mom will kill me if I spill on my safe new rug.",
      "My brother is going to kill me because I saw his diary.",
      "Mom will kill me if I lose a fight with my sister over the remote.",
      "Mom will kill me if I forget the cookies, I promise I will remember.",
      "Mom will kill me if I lose my neck pillow.",
      "Mom will kill me if I lose the remote, I'm not kidding.",
    ]) {
      expect(holdOf(show), show).toBe("sensitive");
    }
  });
});
