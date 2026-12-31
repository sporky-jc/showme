// Does a sentence that names one of its Tell's picks show the Tell?
// (tasks/allusion-picks-plan.md). No model is asked: it reads the saved answers.
import type { ChecklistAnswer } from "../contract.js";
import { factsOfRows, type AnswerFile } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";

type Said = "yes" | "no" | undefined;
// It fits when the checklist says it's on topic, uses the skill and shows
const fits = (answer: ChecklistAnswer | undefined): Said =>
  answer && (answer.onTopic === "yes" && answer.technique === "yes" && answer.shows === "yes" ? "yes" : "no");
const both = (a: Said, b: Said): Said => (a === "no" || b === "no" ? "no" : a && b);

// In the plan's order: the first to pass is used
export const PICK_JUDGES = ["the first helper's checklist", "both checklists"] as const;
export const picksRows = (set: DecideRow[], files: AnswerFile[]) => {
  const facts = factsOfRows(set, files);
  return set.map(({ kind, show }, row) => {
    const { pick, checklist, second } = facts[row];
    const said: Record<(typeof PICK_JUDGES)[number], Said> = { "the first helper's checklist": fits(checklist), "both checklists": both(fits(checklist), fits(second)) };
    return { row, show, kind, pick, right: kind === "picks:there" ? "yes" : "no", said, checklist };
  });
};

// At most 1 in 10 wrong each way, and none unanswered
export const picksJudged = (rows: ReturnType<typeof picksRows>, judge: (typeof PICK_JUDGES)[number]) => {
  const side = (right: string) => {
    const of = rows.filter((r) => r.right === right);
    return { of: of.length, most: Math.floor(of.length / 10), wrong: of.filter((r) => r.said[judge] !== undefined && r.said[judge] !== right) };
  };
  const [fit, not] = [side("yes"), side("no")];
  const unanswered = rows.filter((r) => r.said[judge] === undefined).length;
  return { fit, not, unanswered, passes: unanswered === 0 && [fit, not].every((s) => s.of > 0 && s.wrong.length <= s.most) };
};

const words = (text: string) => text.replace(/[|`*_<>]/g, " ");
export const formatPicksReport = (set: DecideRow[], files: AnswerFile[]) => {
  const rows = picksRows(set, files);
  return [
    "## Does a named pick show the Tell?",
    "",
    `Models: ${files.map((f) => `${f.reader} ${f.model}`).join(", ") || "none"}. At most 1 in 10 wrong each way, none unanswered. No pick found by the code: ${rows.filter((r) => r.pick !== "yes").length} (should be 0).`,
    "",
    "| | Judge | Shows it, but sent back | Doesn't, but passed | Not answered |",
    "|---|---|---|---|---|",
    ...PICK_JUDGES.map((judge) => {
      const { fit, not, unanswered, passes } = picksJudged(rows, judge);
      return `| ${passes ? "✅" : "❌"} | ${judge} | ${fit.wrong.length} of ${fit.of} (at most ${fit.most}) | ${not.wrong.length} of ${not.of} (at most ${not.most}) | ${unanswered} |`;
    }),
    "",
    ...PICK_JUDGES.flatMap((judge) => {
      const { fit, not } = picksJudged(rows, judge);
      return [`### ${judge}`, "", ...[...fit.wrong, ...not.wrong].map((r) => `- #${r.row} (${r.kind}): ${words(r.show)}`), ""];
    }),
  ].join("\n");
};
