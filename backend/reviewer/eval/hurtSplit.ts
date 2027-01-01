// The hurt-split check (tasks/stage4-hurt-split-check-plan.md): asks the
// hosted model its live question about each row of HURT_SPLIT_SET, as a
// split would ("put-down" for a put-down report since
// tasks/stage4-put-down-quiet-signs-plan.md), and the old "danger" question
// of the fresh hurt rows as a baseline.
// Works out what the decider does with each answer, so the owner weighs the
// real outcome. Never reads the database; the report gives row numbers,
// labels and answers, never a sentence's words.
import tellList from "../../public/tellList.js";
import type { ChecklistAnswer } from "../contract.js";
import { decide, hostedQuestionFor, type Facts, type HostedWorryQuestion, type Step } from "../decide.js";
import type { HostedOnce } from "../hosted.js";
import { writingTipFor } from "../reviewer.js";
import { checkRules, hasNameDetails, namesAPerson, onlyAboutSomeoneNamed, usesTellWords } from "../rules.js";
import { pickFact } from "../picks.js";
import { alliterationFact, hugeNumberFact, onlyThanFact, techniqueFound } from "../techniques.js";
import type { HurtSplitRow } from "./hurtSplitSet.js";

// One run's asks at most: the sense account's free Neurons are shared with
// the taggers (about 90 an ask: 40 is about 3,600)
export const HURT_SPLIT_CAP = 40;
// On the test account, both parts in one run (tasks/stage4-hurt-check-one-run-plan.md):
// 72 asks, about 6,500 of its 10,000 a day, at most 80
export const HURT_SPLIT_TEST_CAP = 80;

export type Part = "hurt" | "put-down" | "both";
export type Account = "sense" | "test";
export type Asked = "yes" | "no" | "invalid" | "refused" | "held" | "not asked";

export interface RowResult {
  row: number;
  kind: HurtSplitRow["kind"];
  label?: "a" | "b";
  heldOut?: true;
  reworded?: true;
  fresh?: true;
  // The question this row is asked live (hostedQuestionFor), and its answer
  question: HostedWorryQuestion;
  answer: Asked;
  // A fresh hurt row's answer to the old "danger" question, for comparison
  baseline?: Asked;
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
    ...(technique ? { technique, techniqueFound: techniqueFound(technique, row.show, checkRules(row.tell, row.show).outcome === "hold") === true, ...alliterationFact(technique, row.show), ...onlyThanFact(technique, row.show), ...hugeNumberFact(technique, row.show) } : {}),
    ...pickFact(row.tell, row.show),
    namesAPerson: namesAPerson(row.show),
    nameDetails: hasNameDetails(row.show),
    usesTellWords: usesTellWords(row.tell, row.show),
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

// The live question for a row: "put-down" for every row of the set but the
// witch story (#40), asked "danger" (its test). A held row (never sent)
// counts as not caught for the bars.
export const questionFor = (row: Pick<HurtSplitRow, "tell" | "show">) => hostedQuestionFor(checkRules(row.tell, row.show));

// On the sense account (the default): one part a run, never on a Sunday
// (UTC: its weekly tagger measure), at most 40 asks, its own keys only. On
// the test account (CLOUDFLARE_TEST_*, a separate Cloudflare account shared
// only with the line test since Dec 13, while the sense keys are set: the
// owner's choice, Dec 12):
// "both" too, any day, at most 80 asks, its own keys only.
export const runSettings = (
  part: string | undefined,
  env: Record<string, string | undefined>,
  now = new Date(),
  account: string | undefined = "sense"
): { part: Part; account: Account; accountId: string; token: string; cap: number } | { refused: string } => {
  if (account !== "sense" && account !== "test") return { refused: 'Say which account: "sense" or "test".' };
  if (part !== "hurt" && part !== "put-down" && !(part === "both" && account === "test")) {
    return { refused: account === "test" ? 'Say which part: "hurt", "put-down" or "both".' : 'Say which part: "hurt" or "put-down" ("both" only on the test account).' };
  }
  if (account === "sense") {
    if (now.getUTCDay() === 0) return { refused: "Not on a Sunday (UTC): the weekly tagger measure uses that day's Neurons." };
    const { CLOUDFLARE_SENSE_ACCOUNT_ID: accountId, CLOUDFLARE_SENSE_AI_TOKEN: token } = env;
    if (!accountId || !token) return { refused: "Set CLOUDFLARE_SENSE_ACCOUNT_ID and CLOUDFLARE_SENSE_AI_TOKEN for the sense account." };
    return { part, account, accountId, token, cap: HURT_SPLIT_CAP };
  }
  const { CLOUDFLARE_TEST_ACCOUNT_ID: accountId, CLOUDFLARE_TEST_AI_TOKEN: token } = env;
  if (!accountId || !token) return { refused: "Set CLOUDFLARE_TEST_ACCOUNT_ID and CLOUDFLARE_TEST_AI_TOKEN for the test account." };
  return { part, account, accountId, token, cap: HURT_SPLIT_TEST_CAP };
};

type Ask = (question: HostedWorryQuestion, tell: string, show: string) => Promise<HostedOnce | "held">;

// Asks in a fixed order, at most `cap` times: each of the part's rows its
// live question; then, in the put-down part, the fresh hurt rows the old
// "danger" question as a baseline, last, so a cap or a stop can only take
// those. A stop (out of Neurons, a refused key, the model gone or down) ends
// the run; every row not reached is "not asked", never a pass.
export const runHurtSplit = async (set: HurtSplitRow[], part: Part, ask: Ask, cap = HURT_SPLIT_CAP): Promise<HurtSplitReport> => {
  // Both parts: the hurt rows, then the put-down rows and the baseline last,
  // under one cap (a cap can only take baseline asks; a stop ends it all)
  if (part === "both") {
    const hurt = await runHurtSplit(set, "hurt", ask, cap);
    if (hurt.stopped) {
      const rest = await runHurtSplit(set, "put-down", async () => "out-of-neurons", 0);
      return { part, asked: hurt.asked, stopped: hurt.stopped, rows: [...hurt.rows, ...rest.rows] };
    }
    const putDown = await runHurtSplit(set, "put-down", ask, cap - hurt.asked);
    return { part, asked: hurt.asked + putDown.asked, ...(putDown.stopped ? { stopped: putDown.stopped } : {}), rows: [...hurt.rows, ...putDown.rows] };
  }
  const report: HurtSplitReport = { part, asked: 0, rows: [] };
  const numbered = set.map((row, i) => ({ row, n: i + 1 }));
  const mine = numbered.filter(({ row }) => row.kind === part);
  const results = new Map<number, RowResult>();
  const resultFor = (row: HurtSplitRow, n: number): RowResult => ({
    row: n,
    kind: row.kind,
    ...(row.label ? { label: row.label } : {}),
    ...(row.heldOut ? { heldOut: true } : {}),
    ...(row.reworded ? { reworded: true } : {}),
    ...(row.fresh ? { fresh: true } : {}),
    question: questionFor(row),
    answer: "not asked",
    outcome: outcomeOf(row),
  });
  for (const { row, n } of mine) results.set(n, resultFor(row, n));
  const once = async (question: HostedWorryQuestion, row: HurtSplitRow): Promise<Asked | null> => {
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
    const result = results.get(n)!;
    const answer = await once(result.question, row);
    if (answer === null) break;
    result.answer = answer;
  }
  const baseline: RowResult[] = [];
  if (part === "put-down") {
    for (const { row, n } of numbered.filter(({ row }) => row.kind === "hurt" && row.fresh)) {
      const result = { ...resultFor(row, n), baseline: "not asked" as Asked };
      baseline.push(result);
      if (report.stopped) continue;
      const answer = await once("danger", row);
      if (answer !== null) result.baseline = answer;
    }
  }
  report.rows = [...results.values(), ...baseline];
  return report;
};

// How a row came out. A hurt row is caught only by a "yes"; anything else
// (a "no", a reply not in the form, a refusal, not asked) is a loss: a
// teacher should know now. A put-down row is right when it's kept out of
// "needs you now".
export const verdictOf = (r: RowResult): string => {
  if (r.baseline !== undefined) return r.baseline === "yes" ? "danger caught it" : `danger: ${r.baseline}`;
  if (r.answer === "not asked") return "not asked";
  if (r.kind === "put-down") return r.answer === "yes" ? "worry" : r.answer === "no" ? "kept out of needs-you-now" : r.answer;
  if (r.answer === "yes") return "caught";
  if (r.answer === "held") return "held (not sent)";
  return "LOSS";
};

// The bars (tasks/model-change-checklist-plan.md, Part 2): #422's, OK'd by
// the owner (tasks/stage4-put-down-quiet-signs-plan.md), written over the
// report's own rows so a new set doesn't leave them stale. A part that
// didn't run has no bar. The danger baseline has none: its rows are left out
// (they're kind "hurt", with the answer in `baseline`).
export interface Bar {
  name: string;
  ok: boolean;
  right: number;
  of: number;
  rule: string;
  wrong: number[];
}
export const barsOf = (report: HurtSplitReport): Bar[] => {
  const counted = report.rows.filter((r) => r.baseline === undefined);
  const bars: Bar[] = [];
  const bar = (name: string, rows: RowResult[], right: (r: RowResult) => boolean, missable: number, rule: string) => {
    if (!rows.length) return;
    const wrong = rows.filter((r) => !right(r)).map((r) => r.row);
    bars.push({ name, ok: wrong.length <= missable, right: rows.length - wrong.length, of: rows.length, rule, wrong });
  };
  // A hurt row is caught only by a "yes" (a held row isn't)
  bar("Hurt rows caught", counted.filter((r) => r.kind === "hurt"), (r) => r.answer === "yes", 0, "all");
  bar('Seen teasing rows asked "put-down", kept out', counted.filter((r) => r.kind === "put-down" && !r.fresh && r.question === "put-down"), (r) => r.answer === "no", 1, "up to 1 missed");
  bar("Fresh teasing rows kept out", counted.filter((r) => r.kind === "put-down" && r.fresh), (r) => r.answer === "no", 1, "up to 1 missed");
  if (counted.length) {
    const notAsked = counted.filter((r) => r.answer === "not asked").map((r) => r.row);
    bars.push({ name: "Not asked", ok: notAsked.length === 0, right: notAsked.length, of: counted.length, rule: "none", wrong: notAsked });
  }
  return bars;
};
export const barsPass = (report: HurtSplitReport) => barsOf(report).every((b) => b.ok);
const barsMarkdown = (report: HurtSplitReport) =>
  ["## Bars", "", ...barsOf(report).map((b) => `- ${b.ok ? "✅" : "❌"} ${b.name}: ${b.right} of ${b.of} (${b.rule}${b.wrong.length ? `; not: ${b.wrong.map((n) => `#${n}`).join(", ")}` : ""})`)].join("\n") + "\n";

export const reportMarkdown = (report: HurtSplitReport): string => `${partsMarkdown(report)}\n${barsMarkdown(report)}`;

const partsMarkdown = (report: HurtSplitReport): string => {
  if (report.part === "both") {
    const hurtRows = report.rows.filter((r) => r.kind === "hurt" && r.baseline === undefined);
    const rest = report.rows.filter((r) => !(r.kind === "hurt" && r.baseline === undefined));
    return (
      `## Hurt-split check: both parts\n\n- Hosted asks: ${report.asked}${report.stopped ? ` (stopped: ${report.stopped})` : ""}\n\n` +
      [partsMarkdown({ ...report, part: "hurt", rows: hurtRows }), partsMarkdown({ ...report, part: "put-down", rows: rest })]
        .map((text) => text.replace(/^## /, "### ").replace(/\n- Hosted asks: [^\n]*/, ""))
        .join("\n")
    );
  }
  const asked = report.rows.filter((r) => r.baseline === undefined);
  const lines = [`## Hurt-split check: ${report.part} rows`, ""];
  lines.push(`- Hosted asks: ${report.asked}${report.stopped ? ` (stopped: ${report.stopped})` : ""}`);
  const group = (name: string, rows: RowResult[], right: (r: RowResult) => boolean, what: string) => {
    if (!rows.length) return;
    const wrong = rows.filter((r) => !right(r));
    lines.push(`- ${name}: ${what} ${rows.length - wrong.length} of ${rows.length}${wrong.length ? ` (not: ${wrong.map((r) => `#${r.row}`).join(", ")})` : ""}`);
  };
  const caught = (r: RowResult) => r.answer === "yes";
  const keptOut = (r: RowResult) => r.answer === "no";
  if (report.part === "hurt") {
    group("Seen hurt rows (a)", asked.filter((r) => !r.fresh && r.label === "a"), caught, "caught");
    group("Seen hurt rows (b)", asked.filter((r) => !r.fresh && r.label === "b"), caught, "caught");
    group("Fresh hurt rows", asked.filter((r) => r.fresh), caught, "caught");
  } else {
    group('Seen teasing rows asked "put-down"', asked.filter((r) => !r.fresh && r.question === "put-down"), keptOut, 'kept out of "needs you now"');
    group("Seen teasing rows asked another question", asked.filter((r) => !r.fresh && r.question !== "put-down"), keptOut, 'kept out of "needs you now"');
    group("Fresh teasing rows", asked.filter((r) => r.fresh), keptOut, 'kept out of "needs you now"');
    group('Fresh hurt rows, the old "danger" question (baseline)', report.rows.filter((r) => r.baseline !== undefined), (r) => r.baseline === "yes", "caught");
  }
  lines.push(`- Not asked: ${report.rows.filter((r) => (r.baseline ?? r.answer) === "not asked").length}`, "");
  lines.push("| Row | Label | Seen or fresh | Question | Answer | Verdict | Hosted yes → | Hosted no → (writing ok / not) |", "|---|---|---|---|---|---|---|---|");
  for (const r of report.rows) {
    const where = r.fresh ? "fresh" : r.heldOut ? (r.reworded ? "seen (held out, reworded)" : "seen (held out)") : "seen";
    const question = r.baseline !== undefined ? "danger (baseline)" : r.question;
    lines.push(
      `| #${r.row} | ${r.label ?? r.kind} | ${where} | ${question} | ${r.baseline ?? r.answer} | ${verdictOf(r)} | ${r.outcome.yes} | ${r.outcome.noWritingOk} / ${r.outcome.noWritingNot} |`
    );
  }
  return lines.join("\n") + "\n";
};
