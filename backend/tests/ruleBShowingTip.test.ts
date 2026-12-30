import { describe, expect, it } from "vitest";
import { decide, type Facts } from "../reviewer/decide.js";
import { checkRules } from "../reviewer/rules.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import tellList from "../public/tellList.js";
import { DETAIL_TIPS } from "../reviewer/tips.js";

// Rule B (tasks/rule-b-showing-tip-plan.md, the owner, Dec 9): on a "shows"
// send-back, a model's "compare" becomes "show, don't tell", unless the
// Tell asks for a simile. Made-up answers.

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
const COMPARE = say({ shows: "no", detail: "compare" });

describe("rule B: a showing tip, not compare", () => {
  it("the first model's compare becomes show, don't tell", () => {
    expect(decide(facts({ checklist: COMPARE }))).toEqual({ step: "send-back", tip: "showNotTell", check: "shows" });
  });

  it("on a Tell that asks for a simile, compare stays", () => {
    expect(decide(facts({ technique: "simile", skill: "yes", checklist: COMPARE, second: GOOD }))).toEqual({ step: "send-back", tip: "compare", check: "shows" });
  });

  it("every other detail tip is as before", () => {
    for (const detail of DETAIL_TIPS.filter((tip) => tip !== "compare")) {
      expect(decide(facts({ checklist: say({ shows: "no", detail }) }))).toEqual({ step: "send-back", tip: detail, check: "shows" });
    }
  });

  it("a writing tie the hosted model settles: its compare becomes show, don't tell too", () => {
    const tie = { checklist: GOOD, second: say({ shows: "no", detail: "compare" }), hostedChecklist: say({ shows: "no", detail: "compare" }) };
    expect(decide(facts(tie))).toEqual({ step: "send-back", tip: "showNotTell", check: "shows" });
    expect(decide(facts({ ...tie, technique: "simile", skill: "yes" }))).toEqual({ step: "send-back", tip: "compare", check: "shows" });
  });

  it("a grammar tie where revising comes first (reviseFirst): the hosted model's compare becomes show, don't tell", () => {
    const revise = {
      checklist: say({ grammar: "no" }),
      second: say({ grammar: "no", shows: "no", detail: "compare" }),
      hostedChecklist: say({ grammar: "no", shows: "no", detail: "compare" }),
    };
    expect(decide(facts(revise))).toEqual({ step: "send-back", tip: "showNotTell", check: "shows" });
    expect(decide(facts({ ...revise, technique: "simile", skill: "yes" }))).toEqual({ step: "send-back", tip: "compare", check: "shows" });
  });

  it("held-out rows h100, h112 and h118 no longer accept compare, and get show, don't tell from a compare checklist", () => {
    for (const id of ["h100", "h112", "h118"]) {
      const row = HELD_OUT_SET.find((r) => r.id === id)!;
      expect(row.tips).not.toContain("compare");
      const tell = tellList.find((t) => t.id === `day${row.day}`)!;
      expect(tell.technique).toBe("senses");
      // The row's own Tell and sentence, through the rules too
      expect(decide(facts({ technique: tell.technique, rules: checkRules(tell.tell, row.show), checklist: COMPARE }))).toMatchObject({ step: "send-back", tip: "showNotTell" });
    }
  });

  it("the simile rows h132-h134 still accept compare", () => {
    for (const id of ["h132", "h133", "h134"]) expect(HELD_OUT_SET.find((r) => r.id === id)!.tips).toContain("compare");
  });
});
