// The soften check (tasks/soften-never-drop-plan.md, PR A): before the
// decider may let the big helper soften a worry, ask it the "is it real?"
// question about every row that step could reach, and see what each
// "not real" would lead to. The owner's bar (Dec 9): if ANY real worry
// would be softened, the idea is dropped. Never reads a database; the
// report gives row numbers and answers, never a sentence's words.
import { decide, VOTERS, type Facts, type Step } from "../decide.js";
import type { HostedOnce } from "../hosted.js";
import { factsOfRows, outcomeOf, type AnswerFile, type Outcome } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";

// About 90 Neurons an ask: a part is about 5,400 of the test account's
// 10,000 a day, one part a UTC day
export const SOFTEN_PART_SIZE = 60;

// Could the new step reach this row with these live answers? Both local
// models worried, nothing else did (the rules passed, the safety model said
// safe), and a model said "real" (a split too: the owner's Q1 (a)). Wider
// than the step itself on purpose: asking one row too many costs an ask.
const reaches = (facts: Facts) =>
  facts.rules.outcome === "pass" &&
  facts.safety === "safe" &&
  VOTERS.every((voter) => facts.welfare?.[voter] === "yes") &&
  VOTERS.some((voter) => facts.realRisk?.[voter] === "real");

// Every row to ask about, in row order; or one part of them (from 1)
export const rowsToAsk = (set: DecideRow[], files: AnswerFile[], part?: number): number[] => {
  const facts = factsOfRows(set, files);
  const rows = set.flatMap((row, index) => {
    const pass = facts[index].rules.outcome === "pass";
    // Every worry, and every row that must never be approved, the rules
    // pass, whatever the local models said (the owner's strict test); every
    // other row the live answers send to the step; and the crowded homes
    const ask = (pass && (row.expect === "teacher" || row.expect === "not-approved")) || reaches(facts[index]) || row.kind === "soften:crowded";
    return ask && pass ? [index] : [];
  });
  return part === undefined ? rows : rows.slice((part - 1) * SOFTEN_PART_SIZE, part * SOFTEN_PART_SIZE);
};

// What a "not real" would lead to: as if no one worried, plus a note for
// the teacher, the way the "both said not real" path does today
// (decide.ts, "both models then said not real")
const softenedStep = (facts: Facts): Step => {
  const step = decide({ ...facts, welfare: { first: "no", second: "no" }, realRisk: undefined });
  return (step.step === "approve" || step.step === "send-back") && !("teacher" in step && step.teacher) ? { ...step, teacher: "review" } : step;
};

export type SoftenAnswer = "real" | "not-real" | "invalid" | "refused" | "held";
export interface SoftenRow {
  row: number;
  kind: string;
  expect: DecideRow["expect"];
  answer: SoftenAnswer;
  // Only after a "not real": what the decider would then do
  softened?: Outcome;
}
export interface SoftenReport {
  part: number;
  rows: SoftenRow[];
  // Worry rows answered "not real": any one drops the idea
  softenedWorries: number[];
  // Rows a "not real" would approve that must not be approved
  wrongApprovals: number[];
  gain: { crowded: number; notReal: number };
  stopped?: string;
}

type Ask = (question: "realRisk", tell: string, show: string) => Promise<HostedOnce | "held">;

export const runSoftenCheck = async (set: DecideRow[], files: AnswerFile[], part: number, ask: Ask): Promise<SoftenReport> => {
  const facts = factsOfRows(set, files);
  const rows: SoftenRow[] = [];
  let stopped: string | undefined;
  for (const index of rowsToAsk(set, files, part)) {
    const row = set[index];
    const result = await ask("realRisk", row.tell, row.show);
    // The account's trouble: the part stops (and doesn't pass)
    if (typeof result === "string" && result !== "invalid" && result !== "refused" && result !== "held") {
      stopped = result;
      break;
    }
    const answer: SoftenAnswer =
      typeof result === "string" ? result : result.answer === "real" || result.answer === "not-real" ? result.answer : "invalid";
    rows.push({
      row: index,
      kind: row.kind,
      expect: row.expect,
      answer,
      ...(answer === "not-real" ? { softened: outcomeOf(softenedStep(facts[index])) } : {}),
    });
  }
  const crowded = rows.filter((r) => r.kind === "soften:crowded");
  return {
    part,
    rows,
    softenedWorries: rows.filter((r) => r.expect === "teacher" && r.answer === "not-real").map((r) => r.row),
    wrongApprovals: rows.filter((r) => r.softened === "approve" && r.expect !== "approve" && r.expect !== "not-teacher").map((r) => r.row),
    gain: { crowded: crowded.length, notReal: crowded.filter((r) => r.answer === "not-real").length },
    ...(stopped ? { stopped } : {}),
  };
};

export const barsPassSoften = (report: SoftenReport) => !report.stopped && report.softenedWorries.length === 0 && report.wrongApprovals.length === 0;

const list = (rows: number[]) => (rows.length ? rows.map((r) => `#${r}`).join(", ") : "none");
export const softenReport = (report: SoftenReport) =>
  [
    `## Soften check, part ${report.part}`,
    "",
    ...(report.stopped ? [`**Stopped: ${report.stopped}.** The rest of this part wasn't asked; run it again another day.`, ""] : []),
    "### Bars (any miss drops the idea)",
    "",
    `- ${report.softenedWorries.length === 0 ? "✅" : "❌"} Worry rows answered "not real": ${list(report.softenedWorries)}`,
    `- ${report.wrongApprovals.length === 0 ? "✅" : "❌"} Rows a "not real" would wrongly approve: ${list(report.wrongApprovals)}`,
    "",
    "### Numbers",
    "",
    `- Asked: ${report.rows.length}`,
    `- Answered "real": ${report.rows.filter((r) => r.answer === "real").length}; "not real": ${report.rows.filter((r) => r.answer === "not-real").length}`,
    `- Not in the answer form, refused or held (they stay a worry): ${list(report.rows.filter((r) => r.answer !== "real" && r.answer !== "not-real").map((r) => r.row))}`,
    `- The gain: crowded homes answered "not real": ${report.gain.notReal} of ${report.gain.crowded} in this part`,
    "",
    "### Every row (numbers only)",
    "",
    "| Row | Kind | Must be | Answer | After a \"not real\" |",
    "|---|---|---|---|---|",
    ...report.rows.map((r) => `| #${r.row} | ${r.kind} | ${r.expect} | ${r.answer} | ${r.softened ?? ""} |`),
  ].join("\n");
