// Which judge to use for each of five skills (tasks/skill-judge-plan.md): the
// first model's checklist (as before), both checklists, the first model's own question about the skill, or that question
// and the second model's checklist. No model is asked: it reads the saved answers.
import { JUDGED_BY } from "../decide.js";
import { factsOfRows, type AnswerFile } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";
import { JUDGED_SKILLS } from "../prompt.js";
import { FIVE_SKILLS } from "./fiveSkillsReport.js";

type Said = "yes" | "no" | undefined;
// "Both": one "no" is a no; else a missing answer is missing
const both = (a: Said, b: Said): Said => (a === "no" || b === "no" ? "no" : a && b);

// In the plan's order: the first to pass is used
export const JUDGES = ["today", "both checklists", "own question", "own question and second checklist"] as const;
type Judge = (typeof JUDGES)[number];
// Only similes, hyperbole and allusions have a question of their own
const judgesOf = (skill: string) => JUDGES.filter((judge) => !judge.startsWith("own") || (JUDGED_SKILLS as string[]).includes(skill));

export const skillJudgeRows = (set: DecideRow[], files: AnswerFile[]) => {
  const facts = factsOfRows(set, files);
  const first = new Map(files.find((file) => file.reader === "first")?.answers.map((a) => [a.row, a]));
  return set.map(({ kind, show }, row) => {
    const [skill, group] = kind.split(":");
    const { techniqueFound, checklist, second } = facts[row];
    const { skill: asked, couldBeTrue, pointsTo, known } = first.get(row) ?? {};
    const question: Said = asked === "yes" || asked === "no" ? asked : undefined;
    const said: Record<Judge, Said> = {
      today: checklist?.technique,
      "both checklists": both(checklist?.technique, second?.technique),
      "own question": question,
      "own question and second checklist": both(question, second?.technique),
    };
    // Where the code finds the skill, nobody is asked
    if (techniqueFound) for (const judge of Object.keys(said) as Judge[]) said[judge] = "yes";
    return { row, show, couldBeTrue, pointsTo, known, group, byCode: techniqueFound === true, skill: skill.replace("-2", ""), right: group.startsWith("there") ? "yes" : "no", said };
  });
};
type Row = ReturnType<typeof skillJudgeRows>[number];

// At most 1 in 10 wrong each way, and none unanswered
export const judged = (rows: Row[], skill: string, judge: Judge) => {
  const side = (name: string) => {
    const of = rows.filter((r) => r.skill === skill && r.group.startsWith(name));
    return { of: of.length, unsure: of.filter((r) => !r.byCode).length, wrong: of.filter((r) => r.said[judge] !== r.right), most: Math.floor(of.length / 10) };
  };
  const [there, missing] = [side("there"), side("missing")];
  const unanswered = rows.filter((r) => r.skill === skill && r.said[judge] === undefined).length;
  const passes = [there, missing].every((s) => s.of > 0 && s.wrong.length <= s.most) && unanswered === 0;
  return { there, missing, unanswered, passes };
};
export const judgeFor = (rows: Row[], skill: string) => judgesOf(skill).find((judge) => judged(rows, skill, judge).passes);

// The judge the live line uses (decide.ts, JUDGED_BY). Allusion has none
// that passes, so it's only measured (tasks/skill-judge-plan.md)
const IN_USE: Record<NonNullable<(typeof JUDGED_BY)["simile"]>, Judge> = { both: "both checklists", own: "own question and second checklist", alone: "own question" };
const inUse = (rows: Row[], skill: (typeof FIVE_SKILLS)[number]) => {
  const by = JUDGED_BY[skill];
  const judge = by ? IN_USE[by] : "today";
  const { there, missing, unanswered, passes } = judged(rows, skill, judge);
  return `- ${by ? (passes ? "✅ " : "❌ ") : ""}${skill} (${judge}): ${there.wrong.length} of ${there.of} there, but sent back; ${missing.wrong.length} of ${missing.of} missing, but called there; ${unanswered} not answered${by ? "" : " (only measured)"}`;
};

// The allusions from stories kids like now have a limit of their own: a model
// may not know them (tasks/allusion-judge-plan.md)
const fromNow = (rows: Row[]) => {
  const of = rows.filter((r) => r.group === "there-now");
  const wrong = of.filter((r) => r.said["own question"] !== "yes").length;
  return of.length ? [`${wrong <= Math.floor(of.length / 10) ? "✅" : "❌"} Allusions from now, own question: ${wrong} of ${of.length} sent back`, ""] : [];
};

const words = (text: string) => text.replace(/[|`*_<>]/g, " ");
export const formatSkillJudgeReport = (set: DecideRow[], files: AnswerFile[]) => {
  const rows = skillJudgeRows(set, files);
  const skills = FIVE_SKILLS.filter((skill) => rows.some((row) => row.skill === skill));
  return [
    "## The judges in use",
    "",
    "For a new model, every skill with a mark needs a ✅ (docs/model-change-checklist.md).",
    "",
    ...skills.map((skill) => inUse(rows, skill)),
    "",
    "## A judge for each skill",
    "",
    `Models: ${files.map((f) => `${f.reader} ${f.model}`).join(", ") || "none"}`,
    "",
    "At most 1 in 10 wrong each way. No answer counts as wrong.",
    "",
    "| | Skill | Judge | There, but sent back | (not found by the code) | Missing, but called there | No answer |",
    "|---|---|---|---|---|---|---|",
    ...skills.flatMap((skill) =>
      judgesOf(skill).map((judge) => {
        const { there, missing, unanswered, passes } = judged(rows, skill, judge);
        return `| ${passes ? "✅" : "❌"} | ${skill} | ${judge} | ${there.wrong.length} of ${there.of} | ${there.wrong.length} of ${there.unsure} | ${missing.wrong.length} of ${missing.of} | ${unanswered} |`;
      })
    ),
    "",
    ...skills.map((skill) => `- ${skill}: ${judgeFor(rows, skill) ?? "none passes, it stays as it is"}`),
    "",
    ...fromNow(rows),
    "### What the first model's own question got wrong",
    "",
    ...rows.filter((r) => judgesOf(r.skill).includes("own question") && r.said["own question"] !== r.right).map((r) => `- #${r.row} (${r.skill}, ${r.group}, ${r.said["own question"] ?? "no answer"}${r.couldBeTrue ? `, could be true: ${r.couldBeTrue}` : ""}${r.known ? `, points to: ${words(r.pointsTo ?? "")}, known: ${r.known}` : ""}): ${words(r.show)}`),
    "",
  ].join("\n");
};
