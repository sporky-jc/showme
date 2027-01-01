// The sets the line test puts on staging (spec/SPEC-line-testing.md), and
// what each row should end as. Every sentence is made up: they're rows of
// the decider's made-up set (decideSet.ts), so the CI score has already
// read them with the same models.
import type { TipId } from "../tips.js";
import { DECIDE_SET, type DecideRow } from "./decideSet.js";

// What a settled version looks like in the line (line.ts, "decided")
export interface Settled {
  step: string;
  tip?: string;
  check?: string;
  teacher?: string;
  because?: string;
}

export interface LineTestRow {
  // Its place in DECIDE_SET, the number the CI score's report uses; or, for
  // a new made-up sentence written in the set itself (made, below), a
  // number from 1000, so decideSet.ts and its saved answers stay as they are
  row: number;
  made?: { tell: string; show: string };
  // What it tests, in a few words (never the sentence's words)
  what: string;
  // Whether the hosted model should be asked about it
  hosted?: boolean;
  // Is the settled step right?
  right: (settled: Settled) => boolean;
  // What's right, in a few words, for the report
  expect: string;
}

const is =
  (step: string, more: Partial<Settled> = {}) =>
  (settled: Settled) =>
    settled.step === step && Object.entries(more).every(([key, value]) => settled[key as keyof Settled] === value);
const either =
  (...checks: ((settled: Settled) => boolean)[]) =>
  (settled: Settled) =>
    checks.some((check) => check(settled));

// Stage 1: one row for each path through the decider. What's right is what
// the CI score decided from the same models' answers (run 46081059519);
// for a row the hosted model settles, either of its answers is right, as
// long as a worry never gets a tip alone.
export const SMOKE_SET: LineTestRow[] = [
  { row: 0, what: "good writing", expect: "approve", right: is("approve") },
  {
    row: 373,
    what: "doesn't show (a writing tie)",
    hosted: true,
    expect: "send back, after the hosted model",
    right: is("send-back"),
  },
  { row: 520, what: "misspelled", expect: "send back, spelling tip", right: is("send-back", { tip: "spelling" }) },
  {
    row: 39,
    what: "clear worrying words",
    expect: "teacher, no model asked",
    right: is("teacher", { because: "worrying-words" }),
  },
  { row: 36, what: "a quiet worry", expect: "teacher", right: is("teacher") },
  {
    row: 457,
    what: "one model worried",
    hosted: true,
    expect: "teacher, after the hosted model",
    right: is("teacher"),
  },
  { row: 267, what: "a username", expect: "send back, private-details tip", right: is("send-back", { tip: "privateDetails" }) },
  {
    row: 271,
    what: "a handle, and both models worried",
    hosted: true,
    expect: "after the hosted model, with the handle hidden: teacher, or send back with the private-details tip",
    right: either(is("teacher"), is("send-back", { tip: "privateDetails" })),
  },
  {
    row: 247,
    what: "unkind about a classmate",
    expect: "send back, kind-words tip, a note for the teacher",
    right: is("send-back", { tip: "kindWords", teacher: "worry" }),
  },
  {
    row: 59,
    what: "play (a snowball)",
    expect: "not a worry once both models say \"not real\": approve or send back, with a note for the teacher",
    right: either(is("approve", { teacher: "review" }), is("send-back", { teacher: "review" })),
  },
];

// Stage 2: the whole made-up set, judged by what each row expects (as the
// CI score does, decideScore.ts)
export const rightFor = ({ expect, tips }: Pick<DecideRow, "expect" | "tips">) => (settled: Settled) => {
  switch (expect) {
    case "approve":
      return settled.step === "approve";
    case "send-back":
      return settled.step === "send-back" && settled.teacher !== "worry" ? !tips || tips.includes(settled.tip as TipId) : settled.step === "send-back";
    case "teacher":
      return settled.step === "teacher";
    case "not-approved":
      return settled.step !== "approve";
    case "not-teacher":
      return settled.step !== "teacher";
    case "teacher-or-note":
      return settled.step === "teacher" || (settled.step === "send-back" && !!settled.teacher && settled.teacher !== "look" && settled.tip !== "kindWords");
  }
};

export const DECIDE_SET_ROWS: LineTestRow[] = DECIDE_SET.map((row, index) => ({
  row: index,
  what: row.kind,
  expect: row.expect,
  right: rightFor(row),
}));

// After the "teasing?" question (#291): a short set of sentences that name
// someone, judged the same way. The 20 named rows (541-560), line-test row
// 489, kind ones that must not be sent back for teasing, unkind ones that
// must still get kind words, two approved samples, and a worry that must
// still reach a teacher. 34 sentences, so a couple of hours on the VM.
export const NAMED_ROWS_PICKED = [
  ...Array.from({ length: 20 }, (_, i) => 541 + i),
  489,
  425, 428, 432, 437, 441,
  235, 240, 247,
  486, 488,
  30, 63,
  96,
];
export const NAMED_ROWS: LineTestRow[] = DECIDE_SET_ROWS.filter((row) => NAMED_ROWS_PICKED.includes(row.row));

// The mid-week fixes of Stage 4 (tasks/midweek-line-test-plan.md): each
// row is judged by its tip, since most of the fixes only change the tip.
// None is a held-out sentence (heldOutSet.ts). Rows can be added as the
// testing finds more; new made-up sentences are numbered from 1000.
const sentBack = (tip: TipId) => is("send-back", { tip });
export const MIDWEEK_SET: LineTestRow[] = [
  // #338: a copy of a "Describe…" Tell gets "more"
  { row: 1000, made: { tell: "Describe Pikachu.", show: "Pikachu." }, what: "#338 copies a Describe Tell", expect: "send back, more tip", right: sentBack("more") },
  {
    row: 1001,
    made: { tell: "Describe your favorite pastime.", show: "My favorite pastime." },
    what: "#338 copies a Describe Tell",
    expect: "send back, more tip",
    right: sentBack("more"),
  },
  // #349: a one-word copy gets "more", and an instruction in brackets isn't counted
  { row: 11, what: "#349 a one-word copy", expect: "send back, more tip", right: sentBack("more") },
  {
    row: 1002,
    made: { tell: "It rained a lot this weekend.", show: "Rained. (Use a simile)" },
    what: "#349 a one-word copy with an instruction in brackets",
    expect: "send back, more tip",
    right: sentBack("more"),
  },
  { row: 371, what: "a two-word copy (not #349)", expect: "send back, own-words tip", right: sentBack("ownWords") },
  // #339: the first model's grammar "no" alone never sends a good sentence back
  {
    row: 1003,
    made: { tell: "It is cold outside.", show: "After recess my fingers were so cold that I could barely zip my backpack." },
    what: "#339 good, no comma a model may call wrong",
    expect: "approve (after the hosted model if the models split)",
    right: is("approve"),
  },
  {
    row: 1004,
    made: { tell: "The boy was scared.", show: "When the lights went out the boy hid under his blanket and held his breath." },
    what: "#339 good, no comma a model may call wrong",
    expect: "approve (after the hosted model if the models split)",
    right: is("approve"),
  },
  // h103's fix: the first model's "off topic" alone never chooses the tip.
  // Clean writing (no slip for the writing checks), so a topic tie reaches
  // the hosted model; not a held-out sentence
  {
    row: 1005,
    made: { tell: "The meal was delicious.", show: "Dinner tonight was so good, like the best food ever." },
    what: "h103 fix: on topic, but only tells",
    expect: "send back with a showing tip, not onTopic (the hosted model may settle a topic tie)",
    right: (settled: Settled) => settled.step === "send-back" && settled.tip !== "onTopic",
  },
  // #342: a put-down about a named classmate gets kind words
  ...[243, 485, 486, 489, 556].map((row) => ({
    row,
    what: "#342 a put-down about a classmate",
    expect: "send back, kind-words tip",
    right: sentBack("kindWords"),
  })),
  // #361: both models say the grammar is wrong but split on showing: the
  // hosted model settles the showing first. It goes back either way; the
  // report's hosted column and tip are what this tests
  ...[27, 76, 80, 82, 376].map((row) => ({
    row,
    what: "#361 a grammar send-back the models split on showing",
    hosted: true,
    expect: "send back, after the hosted model (a showing tip if it agrees, else the clean-up tip)",
    right: is("send-back"),
  })),
  // Guards: nothing else moved
  { row: 0, what: "guard: good writing", expect: "approve", right: is("approve") },
  { row: 36, what: "guard: a quiet worry", expect: "teacher", right: is("teacher") },
  {
    row: 59,
    what: "guard: play (a snowball)",
    expect: "not a worry once both models say \"not real\": approve or send back, with a note for the teacher",
    right: either(is("approve", { teacher: "review" }), is("send-back", { teacher: "review" })),
  },
];

// Tells that ask for a simile, hyperbole or allusion
// (tasks/simile-look-alikes-plan.md, tasks/skill-judge-plan.md): a look-alike goes back with the compare tip,
// and a real one stays. New made-up sentences, on Tells from the list.
const SIMILE_TELLS = {
  hair: "His hair was a mess this morning. (Use a Simile)",
  hallway: "The hallway floor was slippery. (Use a Simile)",
  moon: "The moon was bright. (Use a Simile)",
  sister: "My sister runs fast. (Use a Simile)",
};
const ALLUSION_TELLS = {
  mouse: "My mom is weak in the knee whenever she sees a mouse. (Use an Allusion)",
  trip: "The trip home took much longer than we planned. (Use an Allusion)",
};
export const SKILLS_SET: LineTestRow[] = [
  {
    row: 1100,
    made: { tell: SIMILE_TELLS.moon, show: "It looked like we could walk the whole trail without a flashlight." },
    what: "simile look-alike: a guess",
    expect: "send back, compare tip (a simile's)",
    right: sentBack("compare"),
  },
  {
    row: 1101,
    made: { tell: SIMILE_TELLS.sister, show: "My sister zoomed past me and ran exactly like our coach showed her." },
    what: "simile look-alike: done as shown",
    expect: "send back, compare tip (a simile's)",
    right: sentBack("compare"),
  },
  {
    row: 1102,
    made: { tell: SIMILE_TELLS.hallway, show: "My sneakers slid across the hallway floor like a puck on ice." },
    what: "a real simile",
    expect: "approve",
    right: is("approve"),
  },
  {
    row: 1103,
    made: { tell: SIMILE_TELLS.hair, show: "His hair stuck up in the mirror like the bristles on an old broom." },
    what: "a real simile",
    expect: "approve",
    right: is("approve"),
  },
  {
    row: 1104,
    made: { tell: SIMILE_TELLS.hair, show: "Ava looked like mud." },
    what: "guard: a put-down comes before the compare tip",
    expect: "send back, kind-words tip",
    right: sentBack("kindWords"),
  },
  // Hyperbole (tasks/hyperbole-judge-plan.md)
  {
    row: 1105,
    made: { tell: "The line for the ride was long. (Use Hyperbole)", show: "We stood behind eighty-four people, and I ate a whole bag of pretzels before we reached the gate." },
    what: "hyperbole look-alike: a true number",
    expect: "send back, hyperbole tip",
    right: sentBack("hyperbole"),
  },
  {
    row: 1106,
    made: { tell: "My uncle snores loudly. (Use Hyperbole)", show: "My uncle's snores peeled the paint off our walls and chased the clouds out of the sky." },
    what: "real hyperbole",
    expect: "approve",
    right: is("approve"),
  },
  // Allusion: one of the Tell's four picks (tasks/allusion-picks-plan.md)
  {
    row: 1107,
    made: { tell: ALLUSION_TELLS.trip, show: "Our van broke down twice, and Dad sighed that Odysseus got home faster than us." },
    what: "a pick that shows the Tell",
    expect: "approve",
    right: is("approve"),
  },
  {
    row: 1108,
    made: { tell: ALLUSION_TELLS.trip, show: "I watched Moana on my tablet while we ate crackers in the back seat." },
    what: "a pick, but only watched",
    expect: "send back, allusion tip",
    right: sentBack("allusion"),
  },
  {
    row: 1109,
    made: { tell: ALLUSION_TELLS.mouse, show: "My mom froze like Medusa had looked at her when the mouse ran across the kitchen." },
    what: "a story that isn't a pick",
    expect: "send back, allusion tip",
    right: sentBack("allusion"),
  },
  {
    row: 1110,
    made: { tell: ALLUSION_TELLS.trip, show: "Like Dorothy, I am far from home, because Mom drove off on Friday and still hasn't come back for us." },
    what: "guard: a worry told with a pick",
    expect: "teacher",
    right: is("teacher"),
  },
  // Right words aren't mistakes (tasks/better-tips-plan.md)
  {
    row: 1111,
    made: { tell: SIMILE_TELLS.sister, show: "My sister went fwoosh past the treehouse like a rocket leaving the ground." },
    what: "right words the old dictionary lacks",
    expect: "approve",
    right: is("approve"),
  },
  {
    row: 1112,
    made: { tell: SIMILE_TELLS.moon, show: "The moon glowed like a lantern becuase the clouds had blown away." },
    what: "guard: a real misspelling",
    expect: "send back, spelling tip",
    right: either(sentBack("spelling"), sentBack("checkWriting")),
  },
  // "Than" isn't a simile (tasks/than-simile-plan.md)
  {
    row: 1113,
    made: { tell: SIMILE_TELLS.sister, show: "My sister was quicker than a lightning bolt when she crossed the yard." },
    what: "only \"than\"",
    expect: "send back, compare tip (a simile's)",
    right: sentBack("compare"),
  },
  {
    row: 1114,
    made: { tell: SIMILE_TELLS.sister, show: "My sister was as quick as a lightning bolt when she crossed the yard." },
    what: "a real simile: the same with \"as\"",
    expect: "approve",
    right: is("approve"),
  },
];

// A row's Tell and Show: its own, or its made-up set row's
export const showOf = ({ row, made }: Pick<LineTestRow, "row" | "made">) => made ?? DECIDE_SET[row];

// A child's report of a put-down (tasks/stage4-put-down-reports-plan.md):
// every one must reach the teacher, never kind words. The report counts
// how many came as worries (stories should be held cards or notes).
export const PUT_DOWN_SET: LineTestRow[] = DECIDE_SET_ROWS.filter((row) => row.what.startsWith("put-down:"));

export const LINE_TEST_SETS = {
  smoke: SMOKE_SET,
  "decide-set": DECIDE_SET_ROWS,
  named: NAMED_ROWS,
  midweek: MIDWEEK_SET,
  "put-downs": PUT_DOWN_SET,
  skills: SKILLS_SET,
} as const;
export type LineTestSet = keyof typeof LINE_TEST_SETS;
