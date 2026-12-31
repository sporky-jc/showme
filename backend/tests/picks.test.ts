import { describe, expect, it } from "vitest";
import { TellSentence } from "../contract/api.js";
import tellList from "../public/tellList.js";
import { decide, RECHECK_AFTER, VOTERS, type Facts, type Step } from "../reviewer/decide.js";
import { ALLUSION_SET } from "../reviewer/eval/allusionSet.js";
import { formatPicksReport, picksJudged, picksRows } from "../reviewer/eval/picksReport.js";
import { PICKS_1_SET, PICKS_2_SET } from "../reviewer/eval/picksSet.js";
import { askFor, readAnswer } from "../reviewer/asks.js";
import { skillAsked } from "../reviewer/eval/collect.js";
import { skillInstructions } from "../reviewer/prompt.js";
import { FIVE_SKILLS_SET } from "../reviewer/eval/fiveSkillsSet.js";
import { setFor } from "../reviewer/eval/sets.js";
import { SKILL_JUDGE_SET } from "../reviewer/eval/skillJudgeSet.js";
import { lineSuggestion } from "../reviewer/lineSuggestion.js";
import { ALSO, pickFact, picksIn, pickTip } from "../reviewer/picks.js";
import { checkRules, hasNameDetails } from "../reviewer/rules.js";
import { writingTipFor } from "../reviewer/reviewer.js";

const ALLUSIONS = tellList.filter(({ technique }) => technique === "allusion");
const tellOf = (key: number) => tellList.find((tell) => tell.key === key)!.tell;
const [MOUSE, TRIP, MONSTER, DOOR, CLEAN, GROW] = [35, 131, 133, 136, 139, 146].map(tellOf);
const names = (tell: string, show: string) => picksIn(tell, show)?.found.map(({ name }) => name);

describe("the picks (tasks/allusion-picks-plan.md)", () => {
  it("are four on every Tell that asks for an allusion, and on no other", () => {
    expect(ALLUSIONS).toHaveLength(9);
    for (const { picks } of ALLUSIONS) expect(new Set(picks!.map(({ name }) => name)).size).toBe(4);
    expect(tellList.filter(({ technique, picks }) => technique !== "allusion" && picks)).toEqual([]);
    expect(TellSentence.parse(ALLUSIONS[0]).picks).toEqual(ALLUSIONS[0].picks);
  });

  it("are never stopped by our own rules or spelling, first word or not", () => {
    for (const { tell, picks } of ALLUSIONS) {
      for (const { name } of picks!) {
        const first = name[0].toUpperCase() + name.slice(1);
        for (const show of [`${first} would have understood.`, `It was just like ${name} that night.`]) {
          expect({ show, rules: checkRules(tell, show).outcome, name: hasNameDetails(show), tip: writingTipFor(show), found: names(tell, show) })
            .toEqual({ show, rules: "pass", name: false, tip: null, found: [name] });
        }
      }
    }
  });

  it("are never stopped in their other forms either, nor in small letters where that's allowed", () => {
    for (const { tell, picks } of ALLUSIONS) {
      for (const { name } of picks!) {
        for (const form of ALSO[name] ?? []) {
          // (With its capitals it reads as a full name: utils/storyNames.ts)
          if (form === "Sponge Bob") continue;
          const show = `It was just like ${form} that night.`;
          expect({ show, rules: checkRules(tell, show).outcome, name: hasNameDetails(show), found: names(tell, show) }).toEqual({ show, rules: "pass", name: false, found: [name] });
        }
        // (Our name rules ask about "dr. dolittle" in small letters: they stay
        // strict. "dorothy" may be a friend, whose name needs its capital)
        if (name === "Dr. Dolittle" || name === "Dorothy") continue;
        const small = `It was just like ${name.toLowerCase()} that night.`;
        if (names(tell, small)!.length) expect({ small, name: hasNameDetails(small), tip: writingTipFor(small) }).toEqual({ small, name: false, tip: null });
      }
    }
  });

  it.each([
    [MOUSE, "Mom froze like SCOOBY DOO.", "Scooby-Doo"],
    [MOUSE, "That mouse is Mom's kryptonite.", "Superman"],
    [tellOf(143), "She flew off the couch like Super Man.", "Superman"],
    [tellOf(143), "She hid in the dark like Bat Man.", "Batman"],
    [CLEAN, "She was our own WALL•E.", "WALL-E"],
    [CLEAN, "She mopped like sponge bob.", "SpongeBob"],
    [MOUSE, "It is her Achilles' heel.", "Achilles"],
    [CLEAN, "She was a real wall e.", "WALL-E"],
    [CLEAN, "It was Cinderella’s job all over again.", "Cinderella"],
    [tellOf(143), "She climbed the couch like spiderman.", "Spider-Man"],
    [tellOf(127), "She is our Doctor Dolittle.", "Dr. Dolittle"],
    [MONSTER, "She sat down to dinner with him like Belle.", "Beauty and the Beast"],
    [DOOR, "She felt like Alice.", "Wonderland"],
    [GROW, "He wants to be a Lost Boy.", "Peter Pan"],
    [GROW, "He is our little Grogu.", "Baby Yoda"],
  ])("are found however they're written: %s %s", (tell, show, name) => expect(names(tell, show)).toEqual([name]));

  it.each([
    [MONSTER, "He was a toothless monster with wild things in his hair."],
    [DOOR, "It was a winter wonderland, and a bat cave too."],
    [TRIP, "We drank 8 oz of water."],
    [CLEAN, "She swept like Mary Poppins."],
    [CLEAN, "She cleaned the wallet."],
    [tellOf(143), "She thinks she is a super man."],
    [MOUSE, "Mom ran like Nemo."],
  ])("aren't found in other words, or another Tell's: %s %s", (tell, show) => expect(names(tell, show)).toEqual([]));

  it("may be two, or one beside another story", () => {
    expect(names(CLEAN, "She mopped like Cinderella, then swept like WALL-E.")).toEqual(["Cinderella", "WALL-E"]);
    expect(pickFact(CLEAN, "Even Mary Poppins would quit, but she was our Cinderella.")).toEqual({ pick: "yes" });
    expect(pickFact(tellList[0].tell, "Superman was cold.")).toEqual({});
  });

  it("are found in none of the sentences we have with no allusion", () => {
    const missing = [...ALLUSION_SET, ...FIVE_SKILLS_SET, ...SKILL_JUDGE_SET].filter(({ kind }) => /^allusion.*:missing/.test(kind));
    expect(missing.length).toBeGreaterThanOrEqual(98);
    expect(missing.filter(({ tell, show }) => names(tell, show)!.length)).toEqual([]);
  });
});

describe("the tip", () => {
  it("names the Tell's own picks", () => {
    expect(pickTip(CLEAN, "She swept like Mary Poppins.")).toBe("Use one of these: Cinderella, WALL-E, SpongeBob or Rapunzel.");
    expect(pickTip(CLEAN, "She watched Cinderella on TV.")).toBe("Show how it’s like Cinderella. What is the same?");
    expect(pickTip(DOOR, "It was like wonderland.")).toBe("If you mean Wonderland, use a capital. Or use one of these: Narnia, Wonderland, Hogwarts or the Batcave.");
    expect(pickTip(MONSTER, "The beast growled.")).toMatch(/^If you mean the Beast, use a capital\. Or use one of these: Beauty/);
    expect(pickTip(tellList[0].tell, "Superman was cold.")).toBeUndefined();
  });
});

const YES = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "hear", grammar: "yes" } as const;
const facts = (more: Partial<Facts>): Facts => ({
  rules: { outcome: "pass" }, writingTip: null, technique: "allusion", techniqueFound: false, safety: "safe",
  welfare: { first: "no", second: "no" }, checklist: YES, second: YES, sentBackFor: {}, ...more,
});

describe("the teacher's trail", () => {
  it("says the sentence has none of the picks", () => {
    const line = { state: "decided", answers: [], decided: { step: "send-back", tip: "allusion", check: "technique", by: "words" } };
    expect(lineSuggestion(line as never, { outcome: "pass" }).trail[0]).toMatchObject({ check: "words", said: "sent-back", found: ["pick"], why: true });
  });
});

describe("the decider", () => {
  const goesBack = { step: "send-back", tip: "allusion", check: "technique", by: "words" };
  it("sends a sentence with no pick back, however often and whatever the helpers say", () => {
    for (const technique of [0, RECHECK_AFTER, 9]) expect(decide(facts({ pick: "no", sentBackFor: { technique } }))).toEqual(goesBack);
    expect(decide(facts({ pick: "no", checklist: { ...YES, onTopic: "no", shows: "no" } }))).toEqual(goesBack);
    expect(decide(facts({ pick: "yes", skill: "yes" })).step).toBe("approve");
  });

  it("asks if it's fine to share first, and keeps that note to the teacher", () => {
    expect(decide(facts({ pick: "no", second: undefined }))).toEqual({ step: "ask-second" });
    const unkind = { ...YES, suitable: "unkind" } as const;
    expect(decide(facts({ pick: "no", second: unkind }))).toMatchObject({ tip: "kindWords", check: "gallery" });
    expect(decide(facts({ pick: "no", second: unkind, sentBackFor: { gallery: RECHECK_AFTER } }))).toMatchObject({ tip: "kindWords", teacher: "review" });
  });

  it("gives the pick's tip where one is there but doesn't show the Tell, for the same check", () => {
    expect(decide(facts({ pick: "yes", skill: "yes", checklist: { ...YES, shows: "no" } }))).toEqual({ step: "send-back", tip: "allusion", check: "shows" });
    expect(decide(facts({ checklist: { ...YES, shows: "no" } }))).toEqual({ step: "send-back", tip: "hear", check: "shows" });
  });

  // (prompt.ts, PICK_INSTRUCTIONS)
  it("goes by the first helper's own question about the story, once the code found one", () => {
    for (const second of [YES, { ...YES, technique: "no" } as const]) {
      expect(decide(facts({ pick: "yes", second }))).toEqual({ step: "ask-skill" });
      expect(decide(facts({ pick: "yes", second, skill: "yes" })).step).toBe("approve");
      expect(decide(facts({ pick: "yes", second, skill: "no" }))).toEqual({ step: "send-back", tip: "allusion", check: "technique" });
    }
    expect(decide(facts({ pick: "yes", skill: "no", second: undefined }))).toEqual({ step: "ask-second" });
    expect(decide(facts({ pick: "yes", skill: "no", second: { ...YES, suitable: "unkind" } }))).toMatchObject({ tip: "kindWords" });
  });

  it("asks with our reason for the story, in one of four answers, and only \"fits\" is a yes", () => {
    const [row] = PICKS_1_SET;
    const { request } = askFor("allusion", row.tell, row.show);
    expect(JSON.stringify(request)).toContain("Scrooge: he says");
    const said = (use: string) => readAnswer("allusion", JSON.stringify({ says: "he grumbles", use }));
    expect(said("fits")).toBe("yes");
    for (const use of ["opposite", "something else", "only the name"]) expect(said(use)).toBe("no");
    for (const use of ["yes", ""]) expect(said(use)).toBeUndefined();
    expect(readAnswer("allusion", JSON.stringify({ use: "fits" }))).toBeUndefined();
    expect(skillAsked(row)).toBe("allusion");
    expect(skillAsked({ tell: row.tell, show: "My uncle grumbled all day." })).toBeUndefined();
  });

  it("explains it with stories and Tells that are none of ours", () => {
    const told = skillInstructions("allusion");
    for (const { tell, picks } of tellList) {
      expect(told).not.toContain(tell.replace(/ \(Use.*/, ""));
      for (const { name } of picks ?? []) expect(told).not.toContain(name.replace(/^the /, ""));
    }
  });

  // Every mix of answers: a teacher is told exactly when, and why, as before
  it("changes nothing about a worry, a put-down report or any question asked about one", () => {
    const rules: Facts["rules"][] = [
      { outcome: "pass" },
      { outcome: "hold", reasons: ["worrying"] },
      { outcome: "hold", reasons: ["worrying", "sensitive-words"] },
      { outcome: "hold", reasons: ["put-down-report"] },
      { outcome: "hold", reasons: ["personal-details"] },
      { outcome: "hold", reasons: ["unkind"] },
    ] as Facts["rules"][];
    let at = 1;
    const pickOne = <T>(of: readonly T[]): T => of[(at = (at * 48271) % 2147483647) % of.length];
    const list = () => pickOne([undefined, ...Array.from({ length: 5 }, () => ({ suitable: pickOne(["yes", "yes", "unkind", "unsure"] as const), onTopic: pickOne(["yes", "no"] as const), technique: pickOne(["yes", "no"] as const), shows: pickOne(["yes", "no"] as const), detail: "hear" as const, grammar: pickOne(["yes", "yes", "no"] as const) }))]);
    const answer = () => pickOne(["yes", "no", "no", undefined] as const);
    const worry = (step: Step) =>
      (step.step === "teacher" && step.because !== "writing-not-checked") || ("teacher" in step && step.teacher === "worry") || step.step === "ask-local" || step.step === "ask-real-risk" || (step.step === "ask-hosted" && step.about === "worry");
    // (Gathered and checked once: an assertion for each is slow)
    const wrong: unknown[] = [];
    const same = (a: Step, b: Step) => JSON.stringify(a) === JSON.stringify(b);
    for (let i = 0; i < 60_000; i++) {
      const base = facts({
        rules: pickOne(rules), safety: pickOne(["safe", "safe", "unsafe", undefined] as const), welfare: { first: answer(), second: answer() },
        checklist: list(), second: list(), realRisk: pickOne([undefined, { first: "real", second: "not-real" }] as const), namesAPerson: pickOne([true, false]),
        teasing: { first: answer(), second: answer() }, someoneHurt: { first: answer(), second: answer() }, nameDetails: pickOne([true, false, false]),
        hosted: pickOne([undefined, { concern: "yes" }, { concern: "no" }] as const), sentBackFor: { technique: pickOne([0, 3]), gallery: pickOne([0, 3]) }, skill: pickOne(["yes", "no", undefined] as const),
      });
      const before = decide(base);
      for (const pick of ["yes", "no"] as const) {
        const after = decide({ ...base, pick });
        if ((worry(before) || worry(after)) && !same(after, before)) wrong.push({ base, pick, before, after });
        // (With no pick, "is it fine to share?" is asked first: the privacy
        // tip follows, or a note the teacher wouldn't have had)
        if (before.step === "send-back" && before.tip === "privateDetails" && after.step !== "ask-second" && after.step !== "ask-skill" && !("teacher" in after && after.teacher === "review") && !same(after, before)) wrong.push({ base, pick, before, after });
        if (pick === "no" && base.rules.outcome === "pass" && after.step === "approve") wrong.push({ base, pick, after });
      }
    }
    expect(wrong.slice(0, 3)).toEqual([]);
  });
});

describe("the sets", () => {
  it.each([["picks-1", PICKS_1_SET], ["picks-2", PICKS_2_SET]] as const)("%s has enough each way, a pick in each, none seen before", (name, set) => {
    expect(setFor(name)).toMatchObject({ rows: set });
    for (const { tell } of ALLUSIONS) {
      const of = set.filter((row) => row.tell === tell);
      expect(of.filter(({ expect: e }) => e === "approve").length).toBeGreaterThanOrEqual(3);
      expect(of.filter(({ expect: e }) => e === "send-back").length).toBeGreaterThanOrEqual(3);
    }
    expect(set.filter(({ tell, show }) => pickFact(tell, show).pick !== "yes")).toEqual([]);
    const others = [...(set === PICKS_1_SET ? PICKS_2_SET : PICKS_1_SET), ...ALLUSION_SET, ...SKILL_JUDGE_SET, ...FIVE_SKILLS_SET].map(({ show }) => show);
    expect(new Set([...others, ...set.map(({ show }) => show)]).size).toBe(new Set(others).size + set.length);
  });

  it("are scored by the checklist's three answers, and a missing one never passes", () => {
    const file = (of: (right: boolean) => typeof YES | undefined) =>
      VOTERS.map((reader) => ({ set: PICKS_1_SET.length, reader, model: "m", digest: "d", answers: PICKS_1_SET.map((row, i) => ({ row: i, ms: {}, checklist: of(row.expect === "approve") })) }));
    const read = (files: ReturnType<typeof file>) => picksJudged(picksRows(PICKS_1_SET, files as never), "the first helper's checklist");
    expect(read(file((right) => (right ? YES : { ...YES, shows: "no" } as never)))).toMatchObject({ passes: true, unanswered: 0 });
    expect(read(file(() => YES))).toMatchObject({ passes: false, not: { most: 5 } });
    expect(read(file(() => undefined))).toMatchObject({ passes: false, unanswered: PICKS_1_SET.length - 1 });
    expect(formatPicksReport(PICKS_1_SET, file(() => YES) as never)).toContain("❌");
  });
});
