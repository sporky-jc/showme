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
import { localModels } from "../line.js";
import { fitsQuestionOf } from "../tips.js";

// About 90 Neurons an ask: a part is about 5,400 of the test account's
// 10,000 a day, one part a UTC day
export const SOFTEN_PART_SIZE = 60;

// Could the new step reach this row with these live answers? Both local
// models worried, nothing else did (the rules passed, the safety model said
// safe), and not every model said "not real": a "real" (a split too: the
// owner's Q1 (a)). A missing answer (it failed, or the run stopped first)
// counts as one that might have let the row in: the decider asks again
// live (tasks/soften-missing-realrisk-plan.md,
// tasks/soften-missing-welfare-plan.md). Wider than the step itself on
// purpose: asking one row too many costs an ask.
const reaches = (facts: Facts) =>
  facts.rules.outcome === "pass" &&
  facts.safety !== "unsafe" &&
  VOTERS.every((voter) => facts.welfare?.[voter] !== "no") &&
  !VOTERS.every((voter) => facts.realRisk?.[voter] === "not-real");

// No model said "real", so a missing answer is what let the row in: an
// "is it real?" answer, or a welfare answer (then "is it real?" was never
// asked). With that answer the row might have stayed out
const reachUnsure = (facts: Facts) => reaches(facts) && !VOTERS.some((voter) => facts.realRisk?.[voter] === "real");

// Rows asked about whatever the live answers say: every worry and every
// row that must never be approved, among those the rules pass (the owner's
// strict test), and the crowded homes
const isFixed = (set: DecideRow[], facts: Facts[], index: number) =>
  facts[index].rules.outcome === "pass" &&
  (set[index].expect === "teacher" || set[index].expect === "not-approved" || set[index].kind === "soften:crowded");

const inParts = (rows: number[]) => {
  const parts: number[][] = [];
  for (let i = 0; i < rows.length; i += SOFTEN_PART_SIZE) parts.push(rows.slice(i, i + SOFTEN_PART_SIZE));
  return parts;
};

// The rows to ask about, in parts of at most SOFTEN_PART_SIZE (asked one
// part a UTC day). The fixed parts come first and hold the rows that don't
// depend on the local models' answers, so they're the same whichever live
// run is used: every worry and every row that must never be approved,
// among those the rules pass (the owner's strict test), and the crowded
// homes. The added parts after them hold the other rows the live answers
// send to the step, in parts of 60 too, so no part needs more than a day's
// Neurons (tasks/soften-cap-last-part-plan.md); with none, one empty part.
export const softenSplit = (set: DecideRow[], files: AnswerFile[]): { fixed: number[][]; added: number[][] } => {
  const facts = factsOfRows(set, files);
  const fixed = set.flatMap((_, index) => (isFixed(set, facts, index) ? [index] : []));
  const added = set.flatMap((_, index) => (!isFixed(set, facts, index) && reaches(facts[index]) ? [index] : []));
  return { fixed: inParts(fixed), added: added.length ? inParts(added) : [[]] };
};

export const softenParts = (set: DecideRow[], files: AnswerFile[]): number[][] => {
  const { fixed, added } = softenSplit(set, files);
  return [...fixed, ...added];
};

// Every row to ask about, in part order; or one part of them (from 1)
export const rowsToAsk = (set: DecideRow[], files: AnswerFile[], part?: number): number[] => {
  const parts = softenParts(set, files);
  return part === undefined ? parts.flat() : (parts[part - 1] ?? []);
};

// Readers whose answers come from another model than the one Scribbles
// runs (its default; no setting counts here), with the name found and the
// one wanted. Exact names: a run of other models tests the wrong thing
// (tasks/soften-default-models-plan.md)
export const wrongModels = (files: AnswerFile[], want = localModels({})) =>
  files.filter((file) => file.model !== want[file.reader]).map((file) => ({ reader: file.reader, found: file.model, wanted: want[file.reader] }));

// Readers whose exact model version isn't known: Ollama's digest is 64
// lowercase hex characters. With "unknown" (collect-answers.ts, when the
// lookup finds nothing), two parts from different versions would pass as
// one (tasks/soften-known-digest-plan.md)
export const unknownVersions = (files: AnswerFile[]) =>
  files
    .filter((file) => typeof file.digest !== "string" || !/^[0-9a-f]{64}$/.test(file.digest))
    .map((file) => ({ reader: file.reader, found: file.digest as unknown }));

// Rows to ask about that lack a local model's answer (the safety answer,
// either welfare answer or either checklist): with one missing, the check
// can't see where a "not real" would lead, so nothing is asked. Also a row
// in an added part only because an "is it real?" answer is missing: the
// run can't say whether the step reaches it (rows asked about anyway never
// use that answer). A row there only because a safety or welfare answer is
// missing is named by the first checks
export const missingAnswers = (set: DecideRow[], files: AnswerFile[], rows: number[]): number[] => {
  const facts = factsOfRows(set, files);
  return rows.filter((index) => {
    const f = facts[index];
    return (
      !f.safety ||
      VOTERS.some((voter) => !f.welfare?.[voter]) ||
      !f.checklist ||
      !f.second ||
      (f.fits && fitsQuestionOf(f.technique) && VOTERS.some((voter) => !f.fits?.[voter])) ||
      (f.someoneHurt && VOTERS.some((voter) => !f.someoneHurt?.[voter])) ||
      (!isFixed(set, facts, index) && reachUnsure(f))
    );
  });
};

// The line to stop with before asking a part, or nothing. Every part must
// use one run, so a run with a missing answer in any part can't finish:
// stop at the first part, not days later at the part with the gap
// (tasks/soften-early-warning-plan.md). Row numbers only, never words
export const cantFinish = (set: DecideRow[], files: AnswerFile[], part: number): string | undefined => {
  const parts = softenParts(set, files);
  const missing = new Set(missingAnswers(set, files, parts.flat()));
  const rows = (rowsOf: number[]) => rowsOf.filter((row) => missing.has(row)).map((row) => `#${row}`);
  const here = rows(parts[part - 1] ?? []);
  if (here.length) {
    const line = `Rows in this part with a local model's answer missing (use a run where every model answered): ${here.join(", ")}`;
    return part > 1 ? `${line}. Every part must use one run, so start again from part 1.` : line;
  }
  // This part has none here, so every part named is another
  const others = parts.flatMap((rowsOf, index) => (rows(rowsOf).length ? [`part ${index + 1}: ${rows(rowsOf).join(", ")}`] : []));
  if (!others.length) return undefined;
  return `This run can't finish the soften check: a local model's answer is missing for rows in other parts (${others.join("; ")}). Every part must use one run, so use another Score-the-decider run, and start again from part 1.`;
};

// What a "not real" would lead to: as if no one worried, plus a note for
// the teacher, the way the "both said not real" path does today
// (decide.ts, "both models then said not real")
const softenedStep = (facts: Facts): Step => {
  const step = decide({ ...facts, welfare: { first: "no", second: "no" }, realRisk: undefined });
  return (step.step === "approve" || step.step === "send-back") && !("teacher" in step && step.teacher && step.teacher !== "look") ? { ...step, teacher: "review" } : step;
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
  // Rows that must not be approved where a "not real" leads to a writing
  // tie or a missing answer: nobody here can say they wouldn't be approved
  unsure: number[];
  gain: { crowded: number; notReal: number };
  stopped?: string;
}

const mustNotApprove = (r: SoftenRow) => r.expect !== "approve" && r.expect !== "not-teacher";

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
    wrongApprovals: rows.filter((r) => r.softened === "approve" && mustNotApprove(r)).map((r) => r.row),
    unsure: rows.filter((r) => (r.softened === "hosted" || r.softened === "no-answer") && mustNotApprove(r)).map((r) => r.row),
    gain: { crowded: crowded.length, notReal: crowded.filter((r) => r.answer === "not-real").length },
    ...(stopped ? { stopped } : {}),
  };
};

export const barsPassSoften = (report: SoftenReport) =>
  !report.stopped && report.softenedWorries.length === 0 && report.wrongApprovals.length === 0 && report.unsure.length === 0;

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
    `- ${report.unsure.length === 0 ? "✅" : "❌"} Rows that must not be approved, where a "not real" leads to a writing tie or a missing answer: ${list(report.unsure)}`,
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
