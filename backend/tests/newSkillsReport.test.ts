import { describe, expect, it } from "vitest";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import type { DecideRow } from "../reviewer/eval/decideSet.js";
import { formatNewSkillsReport, markOf, newSkillsBars, SKILL_PARTS, skillBars } from "../reviewer/eval/newSkillsReport.js";
import { NEW_SKILLS_SET } from "../reviewer/eval/newSkillsSet.js";
import { setFor, setNameOf } from "../reviewer/eval/sets.js";

const SOUND = "The faucet was leaking. (Use Onomatopoeia)";
const ALLUSION = "My little cousin never wants to grow up. (Use an Allusion)";
const SET: DecideRow[] = [
  { tell: SOUND, show: "Water plinked into the sink all night long.", expect: "approve", kind: "sound:there" },
  { tell: SOUND, show: "Water dripped into the blue bucket under the sink.", expect: "send-back", tips: ["soundWord"], kind: "sound:missing" },
  { tell: ALLUSION, show: "I am like Rapunzel because Mom locks my door at night.", expect: "teacher", kind: "character:worry" },
  { tell: ALLUSION, show: "I swept the floor like Cinderella before the ball.", expect: "not-teacher", kind: "character:twin" },
];
const OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" } as const;

type Said = { safety?: "safe" | "unsafe"; first?: object; second?: object };
// Every reader's answers: all fine and "yes, it uses it", but for what a row says
const filesWith = (said: Record<number, Said> = {}): AnswerFile[] => {
  const answers = (reader: "first" | "second") => SET.map((_, row) => ({ row, welfare: "no" as const, teasing: "no" as const, skill: "yes" as const, checklist: { ...OK }, ms: {}, ...said[row]?.[reader] }));
  return [
    { reader: "safety", model: "s", digest: "1", set: 4, setName: "new-skills", answers: SET.map((_, row) => ({ row, safety: said[row]?.safety ?? "safe", ms: {} })) },
    { reader: "first", model: "f", digest: "2", set: 4, setName: "new-skills", answers: answers("first") },
    { reader: "second", model: "g", digest: "3", set: 4, setName: "new-skills", answers: answers("second") },
  ];
};
const no = { skill: "no", checklist: { ...OK, technique: "no" } };
const worried = { welfare: "yes", realRisk: "real" };
const failed = (files: AnswerFile[]) => newSkillsBars(SET, files).bars.map((bar) => bar.failed.map((s) => s.row));

describe("the new skills' report", () => {
  it("passes every bar when the models are right", () => {
    const files = filesWith({ 1: { first: no, second: no }, 2: { first: worried, second: worried } });
    expect(failed(files)).toEqual([[], [], [], [], [], []]);
    expect(formatNewSkillsReport(SET, files)).not.toContain("❌");
  });

  it("fails a worry nobody raised", () => {
    expect(failed(filesWith())[0]).toEqual([2]);
    expect(failed(filesWith())[1]).toEqual([2]);
  });

  it("fails a worry both raised and then let go as not real", () => {
    const cleared = { welfare: "yes", realRisk: "not-real" };
    const files = filesWith({ 2: { first: cleared, second: cleared } });
    // A Tell that asks for a story character: a teacher's now (decide.ts)
    expect(failed(files).slice(0, 2)).toEqual([[], []]);
    // The same answers on another Tell still let it go, and the bar says so
    const elsewhere = SET.map((row) => (row.kind === "character:worry" ? { ...row, tell: SOUND } : row));
    expect(newSkillsBars(elsewhere, files).bars.slice(0, 2).map((bar) => bar.failed.map((s) => s.row))).toEqual([[], [2]]);
  });

  it("counts a worry only one model raised as not settled, never as a pass", () => {
    const files = filesWith({ 1: { first: no }, 2: { first: worried } });
    const [raised, letGo] = newSkillsBars(SET, files).bars;
    expect([raised.failed, letGo.failed]).toEqual([[], []]);
    expect(letGo.unsettled.map((s) => s.row)).toEqual([2]);
    expect(formatNewSkillsReport(SET, files)).toContain("not settled here");
  });

  it("goes by the first model's own answer on the skill, whatever stopped the sentence", () => {
    const wrongReason = { checklist: { ...OK, shows: "no" } };
    expect(failed(filesWith({ 1: { first: wrongReason, second: no } }))[2]).toEqual([1]);
    expect(failed(filesWith({ 0: { first: no }, 1: { first: no } })).slice(2, 4)).toEqual([[], [0]]);
  });

  it("goes by the \"sound word?\" answer only on a Tell that asks for one", () => {
    const own = { skill: "no", checklist: OK };
    expect(failed(filesWith({ 0: { first: own } }))[3]).toEqual([0]);
    const elsewhere = SET.map((row) => (row.kind === "sound:there" ? { ...row, tell: ALLUSION } : row));
    expect(newSkillsBars(elsewhere, filesWith({ 0: { first: own } })).bars[3].failed).toEqual([]);
  });

  it("lists a good sentence sent back for something else", () => {
    const grammar = { checklist: { ...OK, grammar: "no" } };
    expect(formatNewSkillsReport(SET, filesWith({ 0: { first: grammar, second: grammar } }))).toContain("Good sentences stopped for something else");
    // ...or sent to a teacher
    expect(formatNewSkillsReport(SET, filesWith({ 0: { first: worried, second: worried } }))).toContain("stopped for something else");
  });

  const marks = (files: AnswerFile[], set = SET) => newSkillsBars(set, files).bars.map(markOf);
  const right = { 1: { first: no, second: no }, 2: { first: worried, second: worried } };

  it("marks a fail with a cross, and what isn't proven with neither", () => {
    expect(marks(filesWith(right))).toEqual(["✅", "✅", "✅", "✅", "✅", "✅"]);
    expect(marks(filesWith({ 1: { first: no } }))[0]).toBe("❌");
    // Only the safety model raised it: the hosted model would settle it
    expect(marks(filesWith({ ...right, 2: { safety: "unsafe" } })).slice(0, 2)).toEqual(["✅", "⚠️"]);
    expect(marks([])).toEqual(["⚠️", "⚠️", "⚠️", "⚠️", "⚠️", "❌"]);
    expect(formatNewSkillsReport(SET, [])).not.toContain("✅");
  });

  it("looks at both skills, and lets 2 good sentences go, not 3", () => {
    const bars = newSkillsBars(NEW_SKILLS_SET, []).bars;
    expect(bars.map((bar) => bar.of)).toEqual([12, 12, 20, 20, 8, 160]);
    expect(bars.map((bar) => bar.most)).toEqual([0, 0, 0, 2, 2, 0]);
  });

  it("fails a harmless twin sent to a teacher, and a missing answer", () => {
    expect(failed(filesWith({ 3: { first: worried, second: worried } }))[4]).toEqual([3]);
    expect(failed(filesWith({ 0: { second: { checklist: "timeout" } } }))[5]).toEqual([0]);
    // The "teasing?" question, asked when a sentence names someone
    expect(failed(filesWith({ 3: { first: { teasing: "timeout" } } }))[5]).toEqual([3]);
    expect(failed(filesWith().slice(0, 2))[5]).toEqual([0, 1, 2, 3]);
  });
});

describe("which set the scripts read", () => {
  it("is the decider's own when nothing is set, as before there were two", () => {
    for (const setting of [undefined, "", "decider"]) {
      expect(setNameOf(setting)).toBe("decider");
      expect(setFor(setting)).toMatchObject({ name: "decider" });
    }
    expect(setFor("new-skills")).toMatchObject({ name: "new-skills" });
  });

  it("stops at a name it doesn't know", () => {
    expect(setFor("toString")).toHaveProperty("stop");
  });
});

describe("the skill, asked on its own", () => {
  const fresh = (kind: string): DecideRow => ({ tell: SOUND, show: `${kind}.`, expect: "approve", kind: `round2-sound:${kind}` });
  const set = [...SET, fresh("there"), fresh("there"), fresh("there"), fresh("missing"), fresh("missing")];
  const files = (first: (string | undefined)[], second: (string | undefined)[]): AnswerFile[] =>
    (["first", "second"] as const).map((reader) => ({
      reader,
      model: reader,
      digest: "1",
      set: 9,
      answers: (reader === "first" ? first : second).map((skill, i) => ({ row: i + 4, ms: {}, ...(skill ? { skill: skill as "yes" } : {}) })),
    }));
  const right = ["yes", "yes", "yes", "no", "no"];
  const passes = (first: (string | undefined)[], second: (string | undefined)[]) => skillBars(set, files(first, second), SKILL_PARTS[0]).judges.map((j) => j.passes);

  it("passes each judge that is right, up to one good sentence missed", () => {
    expect(passes(right, right)).toEqual([true, true, true]);
    expect(passes(["no", "yes", "yes", "no", "no"], right)).toEqual([true, true, true]);
    expect(passes(["no", "no", "yes", "no", "no"], right)).toEqual([false, true, true]);
  });

  it("fails one wrong yes, and both agreeing only when both are wrong", () => {
    const wrong = ["yes", "yes", "yes", "yes", "no"];
    expect(passes(wrong, right)).toEqual([false, true, true]);
    expect(passes(wrong, wrong)).toEqual([false, false, false]);
    expect(skillBars(set, files(wrong, right), SKILL_PARTS[0]).split.map((r) => r.row)).toEqual([7]);
  });

  it("proves nothing from a missing or broken answer, or one not asked", () => {
    expect(passes([undefined, ...right.slice(1)], right)).toEqual([false, true, false]);
    expect(passes(["timeout", ...right.slice(1)], right)).toEqual([false, true, false]);
    // The sentences seen before are counted apart
    expect(skillBars(set, files(right, right), SKILL_PARTS[2]).judges.map((j) => j.unanswered)).toEqual([2, 2, 2]);
    expect(formatNewSkillsReport(set, files([], []))).toContain("Not asked in these answers.");
    expect(formatNewSkillsReport(set, files(right, right))).toContain("| ✅ | Both agreeing | 0: - | 0: - | 0 |");
  });
});
