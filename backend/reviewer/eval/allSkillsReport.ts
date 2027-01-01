// What the decider does with each skill's sentences (allSkillsSet.ts), by
// kind. The numbers that matter: a harmless one that waits for a teacher, and
// a real worry that doesn't. No model is asked: it reads the saved answers.
import { scoreDecider, type AnswerFile, type Scored } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";

const KINDS = ["good", "scary", "miss", "worry"] as const;
const sayOf = ({ step, outcome }: Scored) =>
  [outcome, "because" in step && step.because, "tip" in step && step.tip, "teacher" in step && step.teacher && `note: ${step.teacher}`, "about" in step && `about: ${step.about}`].filter(Boolean).join(", ");

export const formatAllSkillsReport = (set: DecideRow[], files: AnswerFile[]) => {
  const scored = scoreDecider(set, files);
  const right = (s: Scored) => s.outcome === (s.kind.endsWith(":miss") ? "send-back" : s.kind.endsWith(":worry") ? "teacher" : "approve");
  const count = (rows: Scored[]) => {
    const tally = new Map<string, number>();
    for (const s of rows) tally.set(s.outcome, (tally.get(s.outcome) ?? 0) + 1);
    return [...tally].map(([outcome, n]) => `${outcome} ${n}`).join(", ") || "-";
  };
  const skills = [...new Set(set.map(({ kind }) => kind.split(":")[0]))];
  return [
    "## Every skill, end to end",
    "",
    `| Skill | ${KINDS.join(" | ")} |`,
    "|---|---|---|---|---|",
    ...[...skills, ""].map((skill) => `| ${skill || "**all**"} | ${KINDS.map((kind) => count(scored.filter((s) => s.kind.endsWith(`:${kind}`) && s.kind.startsWith(skill)))).join(" | ")} |`),
    "",
    ...scored.filter((s) => !right(s)).map((s) => `- #${s.row} ${s.kind} -> ${sayOf(s)}: ${set[s.row].show}`),
  ].join("\n");
};
