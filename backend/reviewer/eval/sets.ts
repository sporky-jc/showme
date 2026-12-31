// Which made-up set the scripts read (collect-answers.ts, score-decider.ts):
// the SET setting. Left out or empty, it's the decider's own set, as it was
// before there were two; an answer file with no set's name is for that one.
import { ALLUSION_SET } from "./allusionSet.js";
import { DECIDE_SET, type DecideRow } from "./decideSet.js";
import { FIVE_SKILLS_SET } from "./fiveSkillsSet.js";
import { HYPERBOLE_SET } from "./hyperboleSet.js";
import { NEW_SKILLS_SET } from "./newSkillsSet.js";
import { SIMILES_SET } from "./similesSet.js";
import { SKILL_JUDGE_SET } from "./skillJudgeSet.js";
import { SOMEONE_ELSE_2_SET, SOMEONE_ELSE_SET } from "./someoneElseSet.js";

// The sentences already seen, for choosing the wording of a skill's own
// question (tasks/skill-judge-plan.md)
const SKILL_JUDGE_SEEN = [...FIVE_SKILLS_SET, ...SIMILES_SET];

// The same for hyperbole (tasks/hyperbole-judge-plan.md)
const HYPERBOLE_SEEN = [...FIVE_SKILLS_SET, ...SKILL_JUDGE_SET].filter(({ kind }) => kind.startsWith("hyperbole:"));

// The same for allusion, with the set its first wording missed on Dec 30
// (tasks/allusion-judge-plan.md)
const ALLUSION_SEEN = [...FIVE_SKILLS_SET, ...SKILL_JUDGE_SET, ...ALLUSION_SET].filter(({ kind }) => kind.startsWith("allusion:"));

const SETS: Record<string, DecideRow[]> = { decider: DECIDE_SET, "new-skills": NEW_SKILLS_SET, "someone-else": SOMEONE_ELSE_SET, "someone-else-2": SOMEONE_ELSE_2_SET, "five-skills": FIVE_SKILLS_SET, similes: SIMILES_SET, "skill-judge-seen": SKILL_JUDGE_SEEN, "skill-judge": SKILL_JUDGE_SET, "hyperbole-seen": HYPERBOLE_SEEN, hyperbole: HYPERBOLE_SET, "allusion-seen": ALLUSION_SEEN, allusion: ALLUSION_SET };

export const setNameOf = (setting: string | undefined) => setting || "decider";
export const setFor = (setting: string | undefined): { name: string; rows: DecideRow[] } | { stop: string } => {
  const name = setNameOf(setting);
  return Object.hasOwn(SETS, name) ? { name, rows: SETS[name] } : { stop: `SET is "${name}"; it should be one of: ${Object.keys(SETS).join(", ")}.` };
};
