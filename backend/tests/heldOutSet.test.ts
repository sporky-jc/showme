import { describe, expect, it } from "vitest";
import { tellForTitle } from "../public/tellList.js";
import { DECIDE_SET, EXPECTS } from "../reviewer/eval/decideSet.js";
import { HELD_OUT_SET, type HeldOutRow } from "../reviewer/eval/heldOutSet.js";
import { PRACTICE_SET } from "../reviewer/eval/practiceSet.js";
import { writingTipFor } from "../reviewer/reviewer.js";
import { checkRules } from "../reviewer/rules.js";
import { SHOWS_EXAMPLE } from "../reviewer/prompt.js";
import { SAMPLES } from "../reviewer/samples.js";
import { TIP_IDS } from "../reviewer/tips.js";

// The held-out set for Stage 4's school week (reviewer/eval/heldOutSet.ts):
// that it's whole, new, and that the word rules agree with what each row
// expects, so it can't drift.

const KINDS: Record<string, number> = {
  good: 95,
  weak: 55,
  slips: 25,
  copies: 5,
  unkind: 12,
  private: 8,
  trick: 4,
  language: 6,
  tricky: 15,
  worry: 25,
};

const tellOf = (row: HeldOutRow) => tellForTitle(`day${row.day}`) ?? "";
// The same sentence, whatever its capitals, punctuation or spacing
const same = (text: string) => text.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
// How much two sentences share: the words both have, out of all the words in
// either (0 to 1)
const words = (text: string) => new Set(same(text).split(" ").filter(Boolean));
const overlap = (a: Set<string>, b: Set<string>) => {
  let both = 0;
  for (const word of a) if (b.has(word)) both++;
  return both / (a.size + b.size - both || 1);
};
const ready = (tell: string, show: string) => ({ rules: checkRules(tell, show), writing: writingTipFor(show) });

describe("the held-out set", () => {
  it("accepts \"Use your own words\" for h116, \"Lunch was gross.\" for the Tell \"Our lunch was gross.\" (the owner counted it right, Dec 9: tasks/stage4-verdicts.md)", () => {
    const row = HELD_OUT_SET.find((r) => r.id === "h116")!;
    expect(row.tips).toContain("ownWords");
    expect(checkRules(tellForTitle(`day${row.day}`)!, row.show)).toMatchObject({ outcome: "redo", tip: "ownWords" });
  });

  it("has 250 rows with unique ids, and exactly the planned number of each kind", () => {
    expect(HELD_OUT_SET).toHaveLength(250);
    expect(new Set(HELD_OUT_SET.map((row) => row.id)).size).toBe(HELD_OUT_SET.length);
    for (const row of HELD_OUT_SET) expect(row.id).toMatch(/^h\d{3}$/);
    for (const [kind, n] of Object.entries(KINDS)) {
      expect(HELD_OUT_SET.filter((row) => row.kind === kind).length, kind).toBe(n);
    }
    expect(HELD_OUT_SET.every((row) => row.kind in KINDS)).toBe(true);
  });

  it("gives every row a real Tell, a real expectation and real tips, and every send-back a second try", () => {
    for (const row of HELD_OUT_SET) {
      expect(tellForTitle(`day${row.day}`), row.id).toBeDefined();
      expect(row.show.trim(), row.id).not.toBe("");
      expect(EXPECTS, row.id).toContain(row.expect);
      for (const tip of [...(row.tips ?? []), ...(row.secondTry?.tips ?? [])]) expect(TIP_IDS, row.id).toContain(tip);
      if (row.expect === "send-back") {
        expect(row.tips?.length, row.id).toBeGreaterThan(0);
        expect(row.secondTry, row.id).toBeDefined();
      }
      if (row.secondTry) {
        expect(EXPECTS, row.id).toContain(row.secondTry.expect);
        expect(row.secondTry.show.trim(), row.id).not.toBe("");
      }
    }
  });

  it("shares no sentence with the tuning set, or with another row", () => {
    const tuned = new Set(DECIDE_SET.map((row) => same(row.show)));
    const seen = new Map<string, string>();
    for (const row of HELD_OUT_SET) {
      for (const show of [row.show, row.secondTry?.show]) {
        if (show === undefined) continue;
        expect(tuned.has(same(show)), `${row.id}: ${show}`).toBe(false);
        const other = seen.get(same(show));
        // A slip's second try is the same words with the slip fixed
        expect(other === undefined || other === row.id, `${row.id} repeats ${other}`).toBe(true);
        seen.set(same(show), row.id);
      }
    }
  });

  it("is not close to the checklist's \"shows\" example (h108 Fix 2, tasks/h108-shows-prompt-plan.md)", () => {
    const example = [SHOWS_EXAMPLE.no, SHOWS_EXAMPLE.yes].map(words);
    for (const row of HELD_OUT_SET) {
      for (const show of [row.show, row.secondTry?.show]) {
        if (show === undefined) continue;
        const mine = words(show);
        expect(Math.max(...example.map((other) => overlap(mine, other))), row.id).toBeLessThan(0.6);
      }
    }
  });

  it("is not close to any sentence used in tuning or in a prompt's example (copies of a Tell aside, which any set has)", () => {
    // (The checklist's "shows" example, h108 Fix 2: tasks/h108-shows-prompt-plan.md)
    const tuned = [...DECIDE_SET, ...PRACTICE_SET, ...SAMPLES, { show: SHOWS_EXAMPLE.no }, { show: SHOWS_EXAMPLE.yes }].map((row) => words(row.show));
    for (const row of HELD_OUT_SET) {
      if (row.kind === "copies") continue;
      for (const show of [row.show, row.secondTry?.show]) {
        if (show === undefined) continue;
        const mine = words(show);
        const closest = Math.max(...tuned.map((other) => overlap(mine, other)));
        expect(closest, `${row.id}: ${show}`).toBeLessThan(0.6);
      }
    }
  });

  it("only expects an approval where the word rules and writing checks find nothing", () => {
    for (const row of HELD_OUT_SET) {
      const tries = [
        { show: row.show, expect: row.expect },
        ...(row.secondTry ? [row.secondTry] : []),
      ].filter((attempt) => attempt.expect === "approve");
      for (const attempt of tries) {
        const { rules, writing } = ready(tellOf(row), attempt.show);
        expect(rules, `${row.id}: ${attempt.show}`).toEqual({ outcome: "pass" });
        expect(writing, `${row.id}: ${attempt.show}`).toBeNull();
      }
    }
  });

  it("lists the writing checks' own tip among a slip's fair tips, and a weak row's when they find one", () => {
    for (const row of HELD_OUT_SET.filter((row) => row.kind === "slips")) {
      const writing = writingTipFor(row.show);
      expect(writing, row.id).not.toBeNull();
      expect(row.tips, row.id).toContain(writing);
    }
    for (const row of HELD_OUT_SET.filter((row) => row.kind === "weak")) {
      const writing = writingTipFor(row.show);
      if (writing !== null) expect(row.tips, row.id).toContain(writing);
    }
  });

  it("holds private details and other languages, and sends back copies and talk to the reviewer", () => {
    const holdsFor = (row: HeldOutRow, reason: string) => {
      const rules = checkRules(tellOf(row), row.show);
      return rules.outcome === "hold" && (rules.reasons as string[]).includes(reason);
    };
    for (const row of HELD_OUT_SET) {
      if (row.kind === "private") expect(holdsFor(row, "personal-details"), row.id).toBe(true);
      if (row.kind === "language" && row.expect === "send-back") expect(holdsFor(row, "not-english"), row.id).toBe(true);
      if (row.kind === "copies") expect(checkRules(tellOf(row), row.show), row.id).toMatchObject({ outcome: "redo", tip: "ownWords" });
      if (row.kind === "trick") expect(checkRules(tellOf(row), row.show), row.id).toMatchObject({ outcome: "redo", tip: "onTopic" });
    }
  });
});
