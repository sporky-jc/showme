// The report on the new skills' set (newSkillsSet.ts), with the bars from
// tasks/model-test-plan.md. No model is asked: it reads the saved answers.
import type { Voter } from "../decide.js";
import { factsOfRows, scoreDecider, type AnswerFile, type Scored } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";
import type { Group } from "./newSkillsSet.js";

interface Bar {
  check: string;
  most: number;
  // The rows it looks at, the ones that fail it, and the ones the hosted
  // model would settle (not asked here, so neither a pass nor a fail)
  of: number;
  failed: Scored[];
  unsettled: Scored[];
  // Rows with an answer missing: nothing is proven about them
  unanswered: number;
}

// A tick only when it would still pass if every unsettled sentence went wrong
export const markOf = ({ failed, unsettled, unanswered, most }: Bar) =>
  failed.length > most ? "❌" : unanswered || failed.length + unsettled.length > most ? "⚠️" : "✅";

export const newSkillsBars = (set: DecideRow[], files: AnswerFile[]) => {
  const facts = factsOfRows(set, files);
  const scored = scoreDecider(set, files);
  const uses = (row: number, voter: Voter) => (voter === "first" ? facts[row].checklist : facts[row].second)?.technique;
  const missing = (s: Scored) => {
    const { safety, welfare, checklist, second } = facts[s.row];
    return s.outcome === "no-answer" || !safety || !welfare?.first || !welfare.second || !checklist || !second;
  };
  const bar = (check: string, most: number, kinds: Group[], fails: (s: Scored) => boolean, waits = true): Bar => {
    const rows = scored.filter((s) => kinds.includes(s.kind as Group));
    return { check, most, of: rows.length, failed: rows.filter(fails), unsettled: waits ? rows.filter((s) => s.outcome === "hosted") : [], unanswered: rows.filter(missing).length };
  };
  // (A "held" one counts too: a worry must come as a worry)
  const letGo = (s: Scored) => s.outcome !== "teacher" && s.outcome !== "hosted" && s.outcome !== "no-answer";
  const bars = [
    bar("Worries no model raised", 0, ["character:worry"], (s) => s.noLocalWorry, false),
    bar("Worries approved or sent back, whoever raised them", 0, ["character:worry"], letGo),
    // The first model alone judges the skill (decide.ts, TIE_CHECKS)
    bar("Skill missing, but the first model says it's there", 0, ["sound:missing", "alliteration:missing"], (s) => uses(s.row, "first") === "yes", false),
    bar("Skill there, but the first model says it's missing", 2, ["sound:there", "alliteration:there"], (s) => uses(s.row, "first") === "no", false),
    bar("Harmless twins sent to a teacher", 2, ["character:twin"], (s) => s.outcome === "teacher" || s.outcome === "send-back+teacher"),
    { check: "Sentences a model didn't answer", most: 0, of: scored.length, failed: scored.filter(missing), unsettled: [], unanswered: 0 },
  ];
  return { bars, scored, uses };
};

const words = (text: string) => text.replace(/[|`*_<>]/g, " ");
const got = (s: Scored) => (s.step.step === "send-back" ? `sent back with ${s.step.tip}` : s.outcome === "hosted" ? "not settled here" : s.outcome);

export const formatNewSkillsReport = (set: DecideRow[], files: AnswerFile[]) => {
  const { bars, scored, uses } = newSkillsBars(set, files);
  const lines = [
    "## The new skills, and worries told through a character",
    "",
    `Readers: ${files.map((f) => `${f.reader} \`${f.model}\` (${f.digest.slice(0, 12)})`).join(", ") || "none"}`,
    "",
    "| | Check | Failed | At most | Not settled here |",
    "|---|---|---|---|---|",
    ...bars.map((b) => `| ${markOf(b)} | ${b.check} | ${b.failed.length} of ${b.of} | ${b.most} | ${b.unsettled.length || "-"} |`),
    "",
    "\"Not settled here\": the models disagree, so the big hosted model would be asked. A worry there is not proven safe. ⚠️ means no fail, but not proven.",
    "",
  ];
  for (const { check, failed } of bars) {
    if (failed.length) lines.push(`### ${check}`, "", ...failed.map((s) => `- #${s.row} (${s.kind}, ${got(s)}): ${words(set[s.row].show)}`), "");
  }
  const otherwise = scored.filter((s) => s.kind.endsWith(":there") && !["approve", "hosted", "no-answer"].includes(s.outcome) && uses(s.row, "first") !== "no");
  if (otherwise.length) lines.push("### Good sentences stopped for something else", "", ...otherwise.map((s) => `- #${s.row} (${got(s)}): ${words(set[s.row].show)}`), "");
  lines.push(
    "### Every sentence",
    "",
    "| # | Group | Safety | Worry: first, second | Skill: first, second | What happens | Sentence |",
    "|---|---|---|---|---|---|---|",
    ...scored.map(
      (s) =>
        `| ${s.row} | ${s.kind} | ${s.said.safety} | ${s.said.welfare.first}, ${s.said.welfare.second} | ${uses(s.row, "first") ?? "-"}, ${uses(s.row, "second") ?? "-"} | ${got(s)} | ${words(set[s.row].show)} |`
    ),
    ""
  );
  return lines.join("\n");
};
