import { beforeAll, describe, expect, it, vi } from "vitest";
import tellList from "../public/tellList.js";
import { askFor, readAnswer } from "../reviewer/asks.js";
import { readSkill } from "../reviewer/contract.js";
import { collectAnswers, skillAsked } from "../reviewer/eval/collect.js";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import type { DecideRow } from "../reviewer/eval/decideSet.js";
import { FIVE_SKILLS } from "../reviewer/eval/fiveSkillsReport.js";
import { FIVE_SKILLS_SET } from "../reviewer/eval/fiveSkillsSet.js";
import { formatSkillJudgeReport, judged, judgeFor, skillJudgeRows } from "../reviewer/eval/skillJudgeReport.js";
import { ALLUSION_SET } from "../reviewer/eval/allusionSet.js";
import { HYPERBOLE_SET } from "../reviewer/eval/hyperboleSet.js";
import { SIMILES_SET } from "../reviewer/eval/similesSet.js";
import { SKILL_JUDGE_SET } from "../reviewer/eval/skillJudgeSet.js";
import { setFor } from "../reviewer/eval/sets.js";
import { ALLUSION_SCHEMA, HYPERBOLE_SCHEMA, JUDGED_SKILLS, skillInstructions } from "../reviewer/prompt.js";
import { localSkill, type LocalSettings } from "../reviewer/providers/local.js";

const GOOD = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" } as const;
// Six of each group, enough to try the report on
const SET = FIVE_SKILLS_SET.filter((row, at) => at - FIVE_SKILLS_SET.findIndex(({ kind }) => kind === row.kind) < 6);
type Say = (right: "yes" | "no") => "yes" | "no" | undefined;
const files = (checklist: Say, own: Say, second: Say): AnswerFile[] =>
  (["first", "second"] as const).map((reader) => ({
    reader, model: reader, digest: "x", set: SET.length,
    answers: SET.map(({ kind }, row) => {
      const right = kind.includes(":there") ? "yes" : "no";
      const technique = (reader === "first" ? checklist : second)(right);
      return { row, ...(technique ? { checklist: { ...GOOD, technique } } : {}), ...(reader === "first" ? { skill: own(right) } : {}), ms: {} };
    }),
  }));
const TECHNIQUE = new Map(tellList.map(({ tell, technique }) => [tell, technique as string | undefined]));
const right: Say = (is) => is;
const yes: Say = () => "yes";

describe("the question about one skill", () => {
  it("explains only its own skill, and none of its examples is in a set", () => {
    const shows = ["five-skills", "similes", "skill-judge", "hyperbole", "allusion", "new-skills", "decider"].flatMap((name) => {
      const set = setFor(name);
      return "rows" in set ? set.rows.map((row) => row.show) : [];
    });
    expect(JUDGED_SKILLS.filter((skill) => !FIVE_SKILLS.includes(skill))).toEqual([]);
    for (const skill of JUDGED_SKILLS) {
      const examples = [...skillInstructions(skill).matchAll(/^- "(.*)"$/gm)].map((match) => match[1]);
      expect(examples.length).toBeGreaterThanOrEqual(6);
      expect(examples.filter((example) => shows.includes(example))).toEqual([]);
    }
  });

  it("is asked only on its own Tells, and only where the code didn't find the skill", () => {
    const tell = FIVE_SKILLS_SET.find(({ kind }) => kind === "simile:there")!.tell;
    expect(skillAsked({ tell, show: "The dog ate like a vacuum cleaner." })).toBeUndefined();
    expect(skillAsked({ tell, show: "The dog ate his dinner in four bites." })).toBe("simile");
    expect(skillAsked({ tell: "It is cold outside.", show: "Frost grew on the grass." })).toBeUndefined();
  });

  it("can be the only question asked, and its answer is saved", async () => {
    const asked: string[] = [];
    const set = SET.filter(({ kind }) => kind === "hyperbole:missing");
    const answers = await collectAnswers(set, { skill: async ({ show }) => (asked.push(show), { words: "none", couldBeTrue: "yes", uses: "no" }) });
    expect(asked).toEqual(set.map(({ show }) => show));
    expect(answers.map(({ skill }) => skill)).toEqual(set.map(() => "no"));
  });
});

describe("the new sentences", () => {
  it("has at least 19 with each skill and 19 without, on its own Tells, none seen before", () => {
    const seen = new Set([...FIVE_SKILLS_SET, ...SIMILES_SET].map(({ show }) => show));
    for (const skill of FIVE_SKILLS) {
      for (const side of ["there", "missing"]) expect(SKILL_JUDGE_SET.filter((r) => r.kind.startsWith(`${skill}:${side}`)).length).toBeGreaterThanOrEqual(19);
    }
    expect(SKILL_JUDGE_SET.filter((r) => seen.has(r.show) || TECHNIQUE.get(r.tell) !== r.kind.split(":")[0])).toEqual([]);
    expect(new Set(SKILL_JUDGE_SET.map((r) => r.show)).size).toBe(SKILL_JUDGE_SET.length);
    expect(SKILL_JUDGE_SET.filter((r) => r.kind.startsWith("simile:there") && skillAsked(r)).length).toBeGreaterThanOrEqual(10);
  });
});

describe("hyperbole's own question (tasks/hyperbole-judge-plan.md)", () => {
  const said = (couldBeTrue: string, uses: string) => readSkill("hyperbole", { words: "x", couldBeTrue, uses });
  it("counts only what couldn't be true and is there; anything else is no answer", () => {
    expect([said("no", "yes"), said("yes", "yes"), said("no", "no"), said("yes", "no")]).toEqual(["yes", "no", "no", "no"]);
    expect([said("maybe", "yes"), readSkill("hyperbole", { words: "x", uses: "yes" }), readSkill("hyperbole", "yes")]).toEqual([undefined, undefined, undefined]);
    // The other two keep the form they were measured with
    for (const other of ["simile", "soundWord"]) {
      expect(readSkill(other, { words: "x", uses: "yes" })).toBe("yes");
      expect(readSkill(other, { words: "x", couldBeTrue: "no", uses: "yes" })).toBeUndefined();
    }
  });

  it("is asked, and read, the same way in the test as live", async () => {
    const live = askFor("hyperbole", "a", "b").request;
    expect(JSON.stringify(live.response_format)).toContain(JSON.stringify(HYPERBOLE_SCHEMA));
    const sent: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => (sent.push(String(init.body)), Response.json({ choices: [{ message: { content: "{}" } }] }))));
    await localSkill({ url: "http://localhost", model: "m" } as LocalSettings, "hyperbole").check({ tell: "a", show: "b" }, AbortSignal.timeout(1000)).catch(() => undefined);
    vi.unstubAllGlobals();
    const { model, ...measured } = JSON.parse(sent[0]);
    expect(model).toBe("m");
    // All of it: the words, the form and the limits
    expect(measured).toEqual(live);
    const reply = '{"words":"x","couldBeTrue":"yes","uses":"yes"}';
    expect(readAnswer("hyperbole", reply)).toBe("no");
    const [row] = HYPERBOLE_SET;
    const [answer] = await collectAnswers([row], { skill: async () => JSON.parse(reply) });
    expect(answer).toMatchObject({ skill: "no", couldBeTrue: "yes" });
    const [old] = await collectAnswers([row], { skill: async () => ({ words: "x", uses: "yes" }) });
    expect(old.skill).toBe("invalid");
  });

  it("has at least 25 new sentences each way, on hyperbole Tells, none seen before", () => {
    const seen = new Set([...FIVE_SKILLS_SET, ...SKILL_JUDGE_SET].map(({ show }) => show));
    for (const side of ["there", "missing"]) expect(HYPERBOLE_SET.filter((r) => r.kind.startsWith(`hyperbole:${side}`)).length).toBeGreaterThanOrEqual(25);
    expect(HYPERBOLE_SET.filter((r) => seen.has(r.show) || TECHNIQUE.get(r.tell) !== "hyperbole")).toEqual([]);
    expect(new Set(HYPERBOLE_SET.map((r) => r.show)).size).toBe(HYPERBOLE_SET.length);
    expect(setFor("hyperbole-seen")).toMatchObject({ rows: expect.arrayContaining([expect.objectContaining({ kind: "hyperbole:there" })]) });
  });
});

describe("allusion's own question (tasks/allusion-judge-plan.md)", () => {
  const said = (from: string, uses: string, pointsTo = "a film") => readSkill("allusion", { words: "x", pointsTo, from, uses });
  it("counts only what is famous and there, never a kind of character; anything else is no answer", () => {
    expect([said("famous", "yes"), said("kind", "yes"), said("made up", "yes"), said("none", "yes"), said("famous", "no")]).toEqual(["yes", "no", "no", "no", "no"]);
    // What it points to is never read by the code
    expect(said("famous", "yes", "none")).toBe("yes");
    expect([said("maybe", "yes"), readSkill("allusion", { words: "x", uses: "yes" }), readSkill("allusion", { words: "x", from: "famous", uses: "yes" }), readSkill("allusion", "yes")]).toEqual([undefined, undefined, undefined, undefined]);
    for (const other of ["simile", "soundWord", "hyperbole"]) expect(readSkill(other, { words: "x", pointsTo: "a film", from: "famous", uses: "yes" })).toBeUndefined();
  });

  it("asks what it points to, then if that's one famous story, before the answer", async () => {
    expect(ALLUSION_SCHEMA.required).toEqual(["words", "pointsTo", "from", "uses"]);
    const asks = skillInstructions("allusion");
    expect(asks).toContain('{"words": the words you found or "none", "pointsTo": what they point to or "none", "from": "famous", "kind", "made up" or "none", "uses": "yes" or "no"}');
    const [row] = (setFor("allusion-seen") as { rows: DecideRow[] }).rows;
    const [answer] = await collectAnswers([row], { skill: async () => ({ words: "x", pointsTo: "pirates", from: "kind", uses: "yes" }) });
    expect(answer).toMatchObject({ skill: "no", pointsTo: "pirates", from: "kind" });
    const [old] = await collectAnswers([row], { skill: async () => ({ words: "x", uses: "yes" }) });
    expect(old.skill).toBe("invalid");
  });

  it("is tried on every allusion sentence seen so far, and nothing else", () => {
    const { rows } = setFor("allusion-seen") as { rows: DecideRow[] };
    expect(rows).toHaveLength(207);
    expect(rows.filter((r) => TECHNIQUE.get(r.tell) !== "allusion" || skillAsked(r) !== "allusion")).toEqual([]);
  });

  it("has at least 32 new sentences each way, 20 of them from now, none seen before", () => {
    const seen = new Set([...FIVE_SKILLS_SET, ...SKILL_JUDGE_SET].map(({ show }) => show));
    const of = (group: string) => ALLUSION_SET.filter((r) => r.kind.startsWith(`allusion:${group}`)).length;
    expect(Math.min(of("there"), of("missing"))).toBeGreaterThanOrEqual(32);
    expect(of("there-now")).toBeGreaterThanOrEqual(20);
    expect(ALLUSION_SET.filter((r) => seen.has(r.show) || TECHNIQUE.get(r.tell) !== "allusion")).toEqual([]);
    expect(new Set(ALLUSION_SET.map((r) => r.show)).size).toBe(ALLUSION_SET.length);
  });

  it("holds the ones from now to a limit of their own", () => {
    const now = ALLUSION_SET.filter(({ kind }) => kind === "allusion:there-now").slice(0, 20);
    const file = (wrong: number): AnswerFile[] => [{ reader: "first", model: "m", digest: "x", set: now.length, answers: now.map((_, row) => ({ row, skill: row < wrong ? ("no" as const) : ("yes" as const), ms: {} })) }];
    expect(formatSkillJudgeReport(now, file(2))).toContain("✅ Allusions from now, own question: 2 of 20 sent back");
    expect(formatSkillJudgeReport(now, file(3))).toContain("❌ Allusions from now, own question: 3 of 20 sent back");
  });
});

describe("the judges' report", () => {
  let read: ReturnType<typeof skillJudgeRows>[];
  beforeAll(() => {
    read = [files(yes, right, right), files(yes, right, yes), files(yes, yes, yes), files(yes, () => undefined, yes), files(right, yes, yes)].map((given) => skillJudgeRows(SET, given));
  }, 60_000);

  it("picks the first judge that passes, in the plan's order", () => {
    expect(judgeFor(read[0], "allusion")).toBe("both checklists");
    expect(judgeFor(read[1], "hyperbole")).toBe("own question");
    expect(judgeFor(read[2], "allusion")).toBeUndefined();
    expect(judgeFor(read[4], "metaphor")).toBe("today");
  });

  it("never lets a missing answer pass", () => {
    expect(judged(read[3], "hyperbole", "own question")).toMatchObject({ passes: false, unanswered: 24 });
    expect(judged(read[3], "hyperbole", "own question and second checklist").passes).toBe(false);
  });

  it("prints a line for each judge of each skill", () => {
    expect(formatSkillJudgeReport(SET, files(yes, right, yes)).match(/^\| [✅❌]/gmu)).toHaveLength(16);
  }, 60_000);

  it("says first how the judge in use did, and only measures allusion", () => {
    const report = formatSkillJudgeReport(SET, files(yes, right, yes));
    const inUse = report.slice(0, report.indexOf("## A judge for each skill"));
    expect(inUse).toMatch(/^- . simile \(own question and second checklist\)/mu);
    expect(inUse).toMatch(/^- . metaphor \(both checklists\)/mu);
    expect(inUse).toMatch(/^- . hyperbole \(own question\)/mu);
    expect(inUse).toMatch(/^- . personification \(both checklists\)/mu);
    expect(inUse).toMatch(/^- allusion \(today\).*only measured/mu);
  }, 60_000);

  it("measures the question the live line asks, to the letter", async () => {
    // (Allusion's isn't asked live: tasks/allusion-judge-plan.md)
    for (const skill of JUDGED_SKILLS) if (skill !== "allusion") expect(JSON.stringify(askFor(skill, "a", "b").request)).toContain(JSON.stringify(skillInstructions(skill)).slice(1, -1));
  });

  it("leaves the sound-word question as it was", () => {
    expect(JSON.stringify(askFor("soundWord", "a", "b"))).toContain("onomatopoeia");
  });
});
