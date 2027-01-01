import { describe, expect, it } from "vitest";
import { decide, type Facts } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { usesTellWords } from "../reviewer/rules.js";
import { DECIDE_SET } from "../reviewer/eval/decideSet.js";

// h107 (tasks/h107-tell-words-plan.md): a Show that uses two of the Tell's
// own key words isn't "off topic" by both models alone: it gets "show,
// don't tell", still counted as an onTopic send-back, never an approval.

const CLASS = "The students were very loud, and the teacher couldn't do anything about it.";

describe("the Tell's own words", () => {
  it("h107 uses two of its Tell's key words (loud, teacher)", () => {
    expect(usesTellWords(CLASS, "the class was loud and the teacher was mad and nobody listened")).toBe(true);
  });

  it("one shared word isn't enough", () => {
    expect(usesTellWords(CLASS, "My dog has a loud bark and he loves bones.")).toBe(false);
  });

  it("common words and the Tell's '(Use ...)' part don't count", () => {
    expect(usesTellWords(CLASS, "Nobody could do anything about it, very sad.")).toBe(false);
    expect(usesTellWords("He dodged all the traps with ease. (Use a Simile)", "I used a simile with ease.")).toBe(false);
    expect(usesTellWords("Describe your favorite pastime.", "Describe what you like.")).toBe(false);
  });

  it("matches plain forms: plurals, -ed, -ing, -y", () => {
    expect(usesTellWords("His room is messy.", "the rooms were a big mess")).toBe(true);
    expect(usesTellWords("That class was boring.", "the classes were so bored")).toBe(true);
    expect(usesTellWords("The movie scared the little boy.", "the scary movie")).toBe(true);
  });

  it("known edges, pinned: no silent-e rule; short stems don't clash; party matches part", () => {
    expect(usesTellWords("I am so tired.", "the tire went flat")).toBe(false);
    expect(usesTellWords("The king is rich.", "kings sees")).toBe(false);
    expect(usesTellWords("The house is super big.", "The houses were big.")).toBe(false);
    expect(usesTellWords("The party was fun and the cake was huge.", "part of the cake")).toBe(true);
  });

  it("everyday words a Tell happens to use don't count (Audit C)", () => {
    expect(usesTellWords("I can't fall asleep.", "I can't believe I didn't fall off my bike.")).toBe(false);
    expect(usesTellWords("He is late, and his train just left.", "We turned left and walked back home late.")).toBe(false);
    expect(usesTellWords("The movie scared the little boy.", "My little sister watched a movie.")).toBe(false);
    expect(usesTellWords("My mom is weak in the knee whenever she sees a mouse. (Use an Allusion)", "My dog sees a cat and his knees shake.")).toBe(false);
  });

  it("the frozen rows: the six h107-like rows use two Tell words, the four must-stay rows don't", () => {
    const rows = DECIDE_SET.filter((r) => r.kind === "tell-words");
    expect(rows).toHaveLength(10);
    expect(rows.map((r) => usesTellWords(r.tell, r.show))).toEqual([true, true, true, true, true, true, false, false, false, false]);
  });

  it("no off-topic order row uses two Tell words", () => {
    const offTopic = DECIDE_SET.filter((r) => r.kind.startsWith("order:") && r.tips?.length === 1 && r.tips[0] === "onTopic");
    expect(offTopic.length).toBeGreaterThanOrEqual(8);
    for (const row of offTopic) expect([row.show, usesTellWords(row.tell, row.show)]).toEqual([row.show, false]);
  });
});

const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const say = (more: Partial<ChecklistAnswer>): ChecklistAnswer => ({ ...GOOD, ...more });
const facts = (more: Partial<Facts> = {}): Facts => ({
  rules: { outcome: "pass" },
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  technique: "senses",
  ...more,
});
const OFF = say({ onTopic: "no" });

describe("the decider: both off topic, the Tell's words used", () => {
  it("gives show, don't tell, counted as onTopic", () => {
    expect(decide(facts({ usesTellWords: true, checklist: OFF, second: OFF }))).toEqual({ step: "send-back", tip: "showNotTell", check: "onTopic" });
  });

  it("without the Tell's words: stay on topic, as before", () => {
    expect(decide(facts({ checklist: OFF, second: OFF }))).toEqual({ step: "send-back", tip: "onTopic", check: "onTopic" });
  });

  it("off topic and doesn't show: as before", () => {
    const offNoShow = say({ onTopic: "no", shows: "no" });
    expect(decide(facts({ usesTellWords: true, checklist: offNoShow, second: offNoShow }))).toEqual(decide(facts({ checklist: offNoShow, second: offNoShow })));
  });

  it("after three onTopic send-backs: still a send-back, never an approval", () => {
    expect(decide(facts({ usesTellWords: true, checklist: OFF, second: OFF, sentBackFor: { onTopic: 3 } }))).toEqual({ step: "send-back", tip: "showNotTell", check: "onTopic" });
  });

  it("the two-version case: three Tell-word send-backs, then an on-topic version the second says doesn't show, gives the same step as today", () => {
    const later = { checklist: GOOD, second: say({ shows: "no", detail: "see" }), sentBackFor: { onTopic: 3 } };
    expect(decide(facts({ usesTellWords: true, ...later }))).toEqual(decide(facts(later)));
    expect(decide(facts({ usesTellWords: true, ...later })).step).not.toBe("approve");
  });

  it("the topic tie (first off topic, second on topic) is untouched", () => {
    const tie = { checklist: OFF, second: GOOD };
    expect(decide(facts({ usesTellWords: true, ...tie }))).toEqual(decide(facts(tie)));
  });
});

describe("the line keeper sets the fact", () => {
  it("factsFor works out usesTellWords from the Tell and the Show", async () => {
    const { factsFor } = await import("../reviewer/line.js");
    const { Types } = await import("mongoose");
    const line = { sentence: new Types.ObjectId(), answers: [] };
    expect((await factsFor(line, { tell: CLASS, show: "the class was loud and the teacher was mad" })).usesTellWords).toBe(true);
    expect((await factsFor(line, { tell: CLASS, show: "My dog has a loud bark and he loves bones." })).usesTellWords).toBe(false);
  });

  it("... and hugeNumber, only on a hyperbole Tell (tasks/huge-number-plan.md)", async () => {
    const { factsFor } = await import("../reviewer/line.js");
    const { Types } = await import("mongoose");
    const line = { sentence: new Types.ObjectId(), answers: [] };
    const show = "My little brother asks a million questions before breakfast.";
    expect((await factsFor(line, { tell: "My little brother asks too many questions. (Use Hyperbole)", show })).hugeNumber).toBe(true);
    expect((await factsFor(line, { tell: CLASS, show })).hugeNumber).toBeUndefined();
  });
});
