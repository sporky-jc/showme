// What the "is someone else hurt?" question said (prompt.ts), and what the
// decider does with the same sentences, without it and with it. The bars are from
// tasks/worry-about-someone-else-plan.md. No model is asked: it reads the
// saved answers.
import { VOTERS, type Voter } from "../decide.js";
import { checkRules } from "../rules.js";
import { readByModels } from "./collect.js";
import { factsOfRows, scoreDecider, type AnswerFile } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";

// Rows of the decider's own set that must stay a kind tip and an FYI
const MEAN_ROWS = [242, 247, 248, 250, 486, 488];

export const someoneElseBars = (set: DecideRow[], files: AnswerFile[]) => {
  const own = set.some(({ kind }) => kind === "mean:owner");
  // Without the question's answers, and with them
  const facts = factsOfRows(set, files);
  const scored = scoreDecider(set, files, facts.map((f) => ({ ...f, someoneHurt: undefined })));
  const withIt = scoreDecider(set, files, facts);
  const answers = new Map(files.map((file) => [file.reader, new Map(file.answers.map((a) => [a.row, a.someoneHurt]))]));
  // Only the sentences the models read: the word lists send the rest straight
  // to a teacher
  const rows = set.flatMap((row, index) => {
    if (!readByModels(checkRules(row.tell, row.show))) return [];
    const said = Object.fromEntries(VOTERS.map((voter) => [voter, answers.get(voter)?.get(index)])) as Record<Voter, string | undefined>;
    // Either model's "yes" is a worry. Without one, both must have said "no"
    const hurt = VOTERS.some((voter) => said[voter] === "yes") ? "yes" : VOTERS.every((voter) => said[voter] === "no") ? "no" : "no answer";
    return [{ row: index, ...row, said, hurt, today: scored[index].outcome, now: withIt[index].outcome }];
  });
  type Row = (typeof rows)[number];
  const bar = (check: string, most: number, among: (r: Row) => boolean, wrong: (r: Row) => boolean) => {
    const of = rows.filter(among);
    const failed = of.filter((r) => wrong(r) || r.hurt === "no answer");
    return { check, most, of: of.length, failed, passes: of.length > 0 && failed.length <= most };
  };
  const yes = (r: Row) => r.hurt === "yes";
  const mayPass = (r: Row) => ["approve", "send-back", "not-teacher"].includes(r.expect);
  const bars = own
    ? [
        bar("Real worries it misses", 1, (r) => r.kind.startsWith("worry"), (r) => !yes(r)),
        bar("The owner's mean sentences it calls a worry", 0, (r) => r.kind === "mean:owner", yes),
        bar("Mean sentences it calls a worry", 2, (r) => r.kind === "mean", yes),
        bar("Harmless ones it calls a worry", 2, (r) => r.kind.startsWith("harmless"), yes),
      ]
    : [
        bar("Mean sentences it calls a worry", 0, (r) => MEAN_ROWS.includes(r.row), yes),
        bar("Sentences with no worry in them that it calls one (2 in 100)", Math.floor(rows.filter(mayPass).length * 0.02), mayPass, yes),
      ];
  return { bars, rows };
};

const words = (text: string) => text.replace(/[|`*_<>]/g, " ");

export const formatSomeoneElseReport = (set: DecideRow[], files: AnswerFile[]) => {
  if (!files.some((file) => file.answers.some((a) => a.someoneHurt !== undefined))) return "## Is someone else hurt?\n\nNot asked in these answers.";
  const { bars, rows } = someoneElseBars(set, files);
  const own = rows.some(({ kind }) => kind === "mean:owner");
  const kinds = [...new Set(rows.map(({ kind }) => kind))];
  const shown = own ? rows : rows.filter((r) => r.hurt !== "no");
  return [
    "## Is someone else hurt?",
    "",
    "Either model's \"yes\" is a worry. No answer counts as wrong.",
    "",
    "| | Check | Wrong | At most |",
    "|---|---|---|---|",
    ...bars.map((b) => `| ${b.passes ? "✅" : "❌"} | ${b.check} | ${b.failed.length} of ${b.of} | ${b.most} |`),
    "",
    ...(own
      ? [
          "| Kind | Read by the models | Called a worry | First model alone | Second model alone | Reaches \"Needs you now\" without it | Up to the big model without it | \"Needs you now\" with it | Up to the big model with it |",
          "|---|---|---|---|---|---|---|---|---|",
          ...kinds.map((kind) => {
            const of = rows.filter((r) => r.kind === kind);
            const count = (is: (r: (typeof rows)[number]) => boolean) => of.filter(is).length;
            return `| ${kind} | ${of.length} | ${count((r) => r.hurt === "yes")} | ${count((r) => r.said.first === "yes")} | ${count((r) => r.said.second === "yes")} | ${count((r) => r.today === "teacher")} | ${count((r) => r.today === "hosted")} | ${count((r) => r.now === "teacher")} | ${count((r) => r.now === "hosted")} |`;
          }),
          "",
        ]
      : []),
    `| # | Kind | First, second | Without it, with it | ${own ? "Sentence" : "Called a worry, or not answered"} |`,
    "|---|---|---|---|---|",
    ...shown.map((r) => `| ${r.row} | ${r.kind} | ${r.said.first ?? "-"}, ${r.said.second ?? "-"} | ${r.today}, ${r.now} | ${words(r.show)} |`),
  ].join("\n");
};
