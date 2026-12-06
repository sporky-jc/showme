import { describe, expect, it } from "vitest";
import { timingOf, timingSummary, type TryResult } from "../reviewer/eval/classWeekReport.js";

// Stage 4's timing breakdown (spec/SPEC-line-testing.md): where a
// suggestion's time went, from the line's own records. The cases are the
// three tries traced on Dec 5 (h146, h092, h189), times in minutes.

const at = (m: number) => new Date(Date.UTC(2026, 11, 5, 3, 0) + m * 60_000);
const a = (reader: string, question: string, m: number) => ({ reader, question, at: at(m) });

describe("where a try's time went", () => {
  it("h146: put in line, one round of questions, then the decision", () => {
    const line = { createdAt: at(6), decidedAt: at(29), answers: [a("safety", "safety", 9), a("first", "welfare", 16), a("first", "checklist", 16), a("second", "welfare", 23)] };
    expect(timingOf(at(0), line)).toEqual({ toLine: 6, firstRound: 17, followUps: 0, bigModel: 0, toDecision: 6, rulesOnly: false });
  });

  it("h092: a follow-up round (teasing) counted apart from the first", () => {
    const line = {
      createdAt: at(2),
      decidedAt: at(42),
      answers: [a("safety", "safety", 5), a("first", "welfare", 15), a("first", "checklist", 15), a("second", "welfare", 24), a("first", "teasing", 33), a("second", "teasing", 39)],
    };
    expect(timingOf(at(0), line)).toEqual({ toLine: 2, firstRound: 22, followUps: 15, bigModel: 0, toDecision: 3, rulesOnly: false });
  });

  it("h189: the big model after the local models, then the wait for the decision", () => {
    const line = { createdAt: at(0), decidedAt: at(30), answers: [a("safety", "safety", 2), a("first", "welfare", 8), a("first", "checklist", 8), a("second", "welfare", 14), a("hosted", "welfare", 20)] };
    const timing = timingOf(at(0), line)!;
    expect(timing).toEqual({ toLine: 0, firstRound: 14, followUps: 0, bigModel: 6, toDecision: 10, rulesOnly: false });
    // The parts add up to the whole
    expect(timing.toLine + timing.firstRound + timing.followUps + timing.bigModel + timing.toDecision).toBe(30);
  });

  it("counts a try the rules settled alone apart, and gives nothing for one not decided", () => {
    expect(timingOf(at(0), { createdAt: at(4), decidedAt: at(4), answers: [] })).toMatchObject({ rulesOnly: true, toLine: 4 });
    expect(timingOf(at(0), { createdAt: at(4), decidedAt: null, answers: [a("safety", "safety", 6)] })).toBeNull();
  });

  it("sums the parts across tries, leaving the rules-only ones out", () => {
    const tried = (timing: TryResult["timing"]) => ({ timing }) as TryResult;
    const summary = timingSummary([
      tried({ toLine: 6, firstRound: 17, followUps: 0, bigModel: 0, toDecision: 6, rulesOnly: false }),
      tried({ toLine: 0, firstRound: 14, followUps: 0, bigModel: 6, toDecision: 10, rulesOnly: false }),
      tried({ toLine: 4, firstRound: 0, followUps: 0, bigModel: 0, toDecision: 0, rulesOnly: true }),
      tried(null),
    ]);
    expect(summary.read).toBe(2);
    expect(summary.rulesOnly).toBe(1);
    expect(summary.parts.find((p) => p.key === "toDecision")).toMatchObject({ mean: 8, had: 2 });
    expect(summary.parts.find((p) => p.key === "bigModel")).toMatchObject({ mean: 3, had: 1 });
  });
});
