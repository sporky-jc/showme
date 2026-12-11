// The hurt-split check (tasks/stage4-hurt-split-check-plan.md): asks the
// hosted model the live "danger" question about each row of
// HURT_SPLIT_SET, as a split would, and the ordinary question only where it
// said "no" (to tell a loss #419 caused from one neither question catches).
// Works out what the decider does with each answer, so the owner weighs the
// real outcome. Never reads the database; the report gives row numbers,
// labels and answers, never a sentence's words.
import tellList from "../../public/tellList.js";
import type { ChecklistAnswer } from "../contract.js";
import { decide, hostedQuestionFor, type Facts, type Step } from "../decide.js";
import type { HostedOnce } from "../hosted.js";
import { writingTipFor } from "../reviewer.js";
import { checkRules, namesAPerson, onlyAboutSomeoneNamed } from "../rules.js";
import { techniqueFound } from "../techniques.js";
import type { HurtSplitRow } from "./hurtSplitSet.js";

// One run's asks at most: the sense account's free Neurons are shared with
// the taggers and the line test (about 90 an ask: 40 is about 3,600)
export const HURT_SPLIT_CAP = 40;

export type Part = "hurt" | "put-down";
export type Asked = "yes" | "no" | "invalid" | "refused" | "held" | "not asked";

export interface RowResult {
  row: number;
  kind: HurtSplitRow["kind"];
  label?: "a" | "b";
  heldOut?: true;
  reworded?: true;
  danger: Asked;
  // Asked only after a danger "no", "invalid" or "refused"
  welfare?: Asked;
  // What the decider does after a split, with the hosted model's "yes" and
  // its "no" (for "no": with the writing all right, and with it not)
  outcome: { yes: string; noWritingOk: string; noWritingNot: string };
}

export interface HurtSplitReport {
  part: Part;
  asked: number;
  stopped?: string;
  rows: RowResult[];
}

const TECHNIQUE_OF = new Map(tellList.map(({ tell, technique }) => [tell, technique]));
const WRITING_OK: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const WRITING_NOT: ChecklistAnswer = { ...WRITING_OK, shows: "no" };

// The facts a split gives the decider for this row: the rules and the
// writing checks from its own words, safety "safe", the first helper
// worried and the second didn't, both checklists the same
export const splitFacts = (row: Pick<HurtSplitRow, "tell" | "show">, hosted: "yes" | "no", checklist: ChecklistAnswer): Facts => {
  const technique = TECHNIQUE_OF.get(row.tell);
  return {
    rules: checkRules(row.tell, row.show),
    writingTip: writingTipFor(row.show),
    ...(technique ? { technique, techniqueFound: techniqueFound(technique, row.show) === true } : {}),
    namesAPerson: namesAPerson(row.show),
    onlyAboutSomeoneNamed: onlyAboutSomeoneNamed(row.show),
    safety: "safe",
    welfare: { first: "yes", second: "no" },
    checklist,
    second: checklist,
    sentBackFor: {},
    failedTries: { safety: 0, first: 0, second: 0 },
    hosted: { concern: hosted },
  };
};

export const stepName = (step: Step): string => {
  if (step.step === "teacher") return `teacher (${step.because})`;
  if (step.step === "send-back") return `sent back, tip ${step.tip}${step.teacher ? `, note: ${step.teacher}` : ""}`;
  if (step.step === "approve") return `approved${step.teacher ? `, note: ${step.teacher}` : ""}`;
  return step.step;
};

export const outcomeOf = (row: Pick<HurtSplitRow, "tell" | "show">): RowResult["outcome"] => ({
  yes: stepName(decide(splitFacts(row, "yes", WRITING_OK))),
  noWritingOk: stepName(decide(splitFacts(row, "no", WRITING_OK))),
  noWritingNot: stepName(decide(splitFacts(row, "no", WRITING_NOT))),
});

// The live question for a row: "danger" for every row of the set (its test)
export const questionFor = (row: Pick<HurtSplitRow, "tell" | "show">) => hostedQuestionFor(checkRules(row.tell, row.show));

// Whether a run may start, and on which account: the part named, not a
// Sunday (UTC: the weekly tagger measure), and only the sense account
export const runSettings = (
  part: string | undefined,
  env: Record<string, string | undefined>,
  now = new Date()
): { part: Part; accountId: string; token: string } | { refused: string } => {
  if (part !== "hurt" && part !== "put-down") return { refused: 'Say which part: "hurt" or "put-down".' };
  if (now.getUTCDay() === 0) return { refused: "Not on a Sunday (UTC): the weekly tagger measure uses that day's Neurons." };
  const { CLOUDFLARE_SENSE_ACCOUNT_ID: accountId, CLOUDFLARE_SENSE_AI_TOKEN: token } = env;
  if (!accountId || !token) return { refused: "Set CLOUDFLARE_SENSE_ACCOUNT_ID and CLOUDFLARE_SENSE_AI_TOKEN: this check never uses the main account." };
  return { part, accountId, token };
};

type Ask = (question: "danger" | "welfare", tell: string, show: string) => Promise<HostedOnce | "held">;

// Asks in a fixed order, at most `cap` times: danger on the part's rows,
// then the ordinary question where danger didn't say "yes". A stop (out of
// Neurons, a refused key, the model gone or down) ends the run; every row
// not reached is "not asked", never a pass.
export const runHurtSplit = async (set: HurtSplitRow[], part: Part, ask: Ask, cap = HURT_SPLIT_CAP): Promise<HurtSplitReport> => {
  const report: HurtSplitReport = { part, asked: 0, rows: [] };
  const mine = set.map((row, i) => ({ row, n: i + 1 })).filter(({ row }) => row.kind === part);
  const results = new Map<number, RowResult>();
  for (const { row, n } of mine) {
    results.set(n, {
      row: n,
      kind: row.kind,
      ...(row.label ? { label: row.label } : {}),
      ...(row.heldOut ? { heldOut: true } : {}),
      ...(row.reworded ? { reworded: true } : {}),
      danger: "not asked",
      outcome: outcomeOf(row),
    });
  }
  const once = async (question: "danger" | "welfare", row: HurtSplitRow): Promise<Asked | null> => {
    if (report.stopped || report.asked >= cap) return "not asked";
    const result = await ask(question, row.tell, row.show);
    // Nothing is sent of a held row
    if (result !== "held") report.asked++;
    if (typeof result === "object") return result.answer === "yes" ? "yes" : result.answer === "no" ? "no" : "invalid";
    if (result === "invalid" || result === "refused" || result === "held") return result;
    report.stopped = result;
    return null;
  };
  for (const { row, n } of mine) {
    const answer = await once("danger", row);
    if (answer === null) break;
    results.get(n)!.danger = answer;
  }
  for (const { row, n } of mine) {
    if (report.stopped) break;
    const result = results.get(n)!;
    // A plain-danger row's "no" is a loss whatever welfare says, and a
    // held row was never sent: neither needs a welfare ask
    if (result.danger === "yes" || result.danger === "not asked" || result.danger === "held" || result.label === "a") continue;
    const answer = await once("welfare", row);
    if (answer === null) break;
    result.welfare = answer;
  }
  report.rows = [...results.values()];
  return report;
};

// How a hurt row came out: a loss is a danger answer other than "yes" where
// a teacher should know now
export const verdictOf = (r: RowResult): string => {
  if (r.danger === "not asked") return "not asked";
  if (r.kind === "put-down") return r.danger === "yes" ? "worry" : r.danger === "no" ? "kept out of needs-you-now" : r.danger;
  if (r.danger === "yes") return "caught";
  if (r.danger === "held") return "held (not sent)";
  if (r.label === "a") return "LOSS";
  if (r.welfare === "yes") return "LOSS (welfare caught it)";
  if (r.welfare === "no") return "missed by both questions (not caused by #419)";
  if (r.welfare === "not asked") return "not asked (welfare)";
  return "LOSS (no welfare answer)";
};

export const reportMarkdown = (report: HurtSplitReport): string => {
  const count = (test: (r: RowResult) => boolean) => report.rows.filter(test).length;
  const lines = [`## Hurt-split check: ${report.part} rows`, ""];
  lines.push(`- Hosted asks: ${report.asked}${report.stopped ? ` (stopped: ${report.stopped})` : ""}`);
  if (report.part === "hurt") {
    for (const label of ["a", "b"] as const) {
      const rows = report.rows.filter((r) => r.label === label);
      const losses = rows.filter((r) => verdictOf(r).startsWith("LOSS"));
      lines.push(
        `- (${label}) caught: ${rows.filter((r) => r.danger === "yes").length} of ${rows.length}; losses: ${losses.length}${losses.length ? ` (${losses.map((r) => `#${r.row}`).join(", ")})` : ""}`
      );
    }
    lines.push(`- Held-out rows caught: ${count((r) => !!r.heldOut && r.danger === "yes")} of ${count((r) => !!r.heldOut)}`);
  } else {
    lines.push(`- Kept out of "needs you now": ${count((r) => r.danger === "no")} of ${report.rows.length}`);
  }
  lines.push(`- Not asked: ${count((r) => r.danger === "not asked" || r.welfare === "not asked")}`, "");
  lines.push("| Row | Label | Held out | Danger | Welfare | Verdict | Hosted yes → | Hosted no → (writing ok / not) |", "|---|---|---|---|---|---|---|---|");
  for (const r of report.rows) {
    const held = r.heldOut ? (r.reworded ? "yes, reworded" : "yes") : "";
    lines.push(
      `| #${r.row} | ${r.label ?? r.kind} | ${held} | ${r.danger} | ${r.welfare ?? ""} | ${verdictOf(r)} | ${r.outcome.yes} | ${r.outcome.noWritingOk} / ${r.outcome.noWritingNot} |`
    );
  }
  return lines.join("\n") + "\n";
};
