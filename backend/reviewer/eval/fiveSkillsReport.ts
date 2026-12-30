// How well five skills are graded: simile, metaphor, hyperbole,
// personification and allusion (tasks/five-skills-test-plan.md). It looks at
// the skill's own answer, not at what happens to the sentence: a good
// metaphor sent back for its grammar isn't a wrong grade. No model is asked:
// it reads the saved answers.
import { VOTERS } from "../decide.js";
import { mayHaveSimile } from "../techniques.js";
import { factsOfRows, type AnswerFile } from "./decideScore.js";
import type { DecideRow } from "./decideSet.js";

export const FIVE_SKILLS = ["simile", "metaphor", "hyperbole", "personification", "allusion"] as const;
export const GROUPS = ["there", "there-hard", "missing", "missing-near"] as const;
// At most this many wrong for each skill, set before the run
export const MOST = { there: 2, missing: 3 } as const;

type Said = "yes" | "no" | undefined;

export const fiveSkillsRows = (set: DecideRow[], files: AnswerFile[]) => {
  const facts = factsOfRows(set, files);
  return set.map(({ kind, show }, row) => {
    const [skill, group] = kind.split(":");
    const { techniqueFound, checklist, second } = facts[row];
    const [first, other]: Said[] = [checklist?.technique, second?.technique];
    return {
      row, show, skill, group,
      right: group.startsWith("there") ? "yes" : "no",
      byCode: techniqueFound === true,
      // As decide.ts graded it before tasks/skill-judge-plan.md: the code's "yes", or else the first model's answer
      live: (techniqueFound ? "yes" : first) as Said,
      first, second: other,
    };
  });
};
type Row = ReturnType<typeof fiveSkillsRows>[number];

export const fiveSkillsBars = (rows: Row[]) =>
  FIVE_SKILLS.flatMap((skill) =>
    (["there", "missing"] as const).map((side) => {
      const of = rows.filter((r) => r.skill === skill && r.group.startsWith(side));
      // (No answer isn't right)
      const wrong = of.filter((r) => r.live !== r.right);
      return { skill, side, of: of.length, wrong, most: MOST[side], passes: of.length > 0 && wrong.length <= MOST[side] };
    })
  );

const words = (text: string) => text.replace(/[|`*_<>]/g, " ");

export const formatFiveSkillsReport = (set: DecideRow[], files: AnswerFile[]) => {
  const rows = fiveSkillsRows(set, files);
  const missed = (of: Row[], by: "live" | "first" | "second") => `${of.filter((r) => r[by] !== r.right).length} of ${of.length}`;
  const wrong = rows.filter((r) => r.live !== r.right);
  return [
    "## Five skills",
    "",
    `Models: ${files.map((f) => `${f.reader} ${f.model}`).join(", ") || "none"}`,
    "",
    "Graded as it was before tasks/skill-judge-plan.md: the code first (similes only), then the first model. No answer counts as wrong. A tick means no big problem was found.",
    "",
    "| | Skill | There, but called missing | At most | Missing, but called there | At most |",
    "|---|---|---|---|---|---|",
    ...FIVE_SKILLS.map((skill) => {
      const [there, missing] = fiveSkillsBars(rows).filter((b) => b.skill === skill);
      return `| ${there.passes && missing.passes ? "✅" : "❌"} | ${skill} | ${there.wrong.length} of ${there.of} | ${there.most} | ${missing.wrong.length} of ${missing.of} | ${missing.most} |`;
    }),
    "",
    "### By group",
    "",
    "| Skill | Group | Wrong, live | Settled by the code | First model alone wrong | Second model alone wrong |",
    "|---|---|---|---|---|---|",
    ...FIVE_SKILLS.flatMap((skill) =>
      GROUPS.map((group) => {
        const of = rows.filter((r) => r.skill === skill && r.group === group);
        return `| ${skill} | ${group} | ${missed(of, "live")} | ${of.filter((r) => r.byCode).length} | ${missed(of, "first")} | ${missed(of, "second")} |`;
      })
    ),
    "",
    "### Graded wrong",
    "",
    ...(wrong.length ? wrong.map((r) => `- #${r.row} (${r.skill}, ${r.group}, ${VOTERS.map((v) => r[v] ?? "no answer").join("/")}${r.byCode ? ", by the code" : ""}): ${words(r.show)}`) : ["None."]),
    "",
  ].join("\n");
};

// Similes and their look-alikes (tasks/simile-look-alikes-plan.md): now, next
// to how it was before the code got stricter
export const similesBars = (rows: Row[]) => {
  const before = (r: Row) => (mayHaveSimile(r.show) ? "yes" : r.first);
  const near = rows.filter((r) => r.group === "missing-near");
  const plain = rows.filter((r) => r.group === "missing");
  const there = rows.filter((r) => r.group.startsWith("there"));
  const bar = (check: string, of: Row[], wrong: Row[], was: number, most: number) => ({ check, of: of.length, wrong, was, most, passes: of.length > 0 && wrong.length <= most });
  const wrongNow = (of: Row[]) => of.filter((r) => r.live !== r.right);
  const wrongBefore = (of: Row[]) => of.filter((r) => before(r) !== r.right).length;
  const batch2 = near.filter((r) => r.skill === "simile-2");
  return [
    bar("The code alone calls a look-alike a simile (second batch)", batch2, batch2.filter((r) => r.byCode), batch2.filter((r) => mayHaveSimile(r.show)).length, 1),
    bar("A look-alike counts as a simile", near, wrongNow(near), wrongBefore(near), Math.floor(near.length / 10)),
    bar("A plain sentence counts as a simile", plain, wrongNow(plain), wrongBefore(plain), 1),
    bar("A real simile is sent back", there, wrongNow(there), wrongBefore(there), Math.min(Math.floor(there.length / 20), wrongBefore(there) + 2)),
  ];
};

export const formatSimilesReport = (set: DecideRow[], files: AnswerFile[]) => {
  const bars = similesBars(fiveSkillsRows(set, files));
  return [
    "## Similes and look-alikes",
    "",
    `Models: ${files.map((f) => `${f.reader} ${f.model}`).join(", ") || "none"}`,
    "",
    "Graded as it was before tasks/skill-judge-plan.md: the code first, then the first model. No answer counts as wrong.",
    "",
    "| | Check | Before | Now | At most |",
    "|---|---|---|---|---|",
    ...bars.map((b) => `| ${b.passes ? "✅" : "❌"} | ${b.check} | ${b.was} of ${b.of} | ${b.wrong.length} of ${b.of} | ${b.most} |`),
    "",
    ...bars.flatMap((b) => b.wrong.map((r) => `- #${r.row} (${b.check}; ${VOTERS.map((v) => r[v] ?? "no answer").join("/")}${r.byCode ? ", by the code" : ""}): ${words(r.show)}`)),
    "",
  ].join("\n");
};
