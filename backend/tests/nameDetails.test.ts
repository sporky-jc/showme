import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import { decide, RECHECK_AFTER, WORRY_WAIT_MS, MAX_FAILED_TRIES, type Facts } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { checkRules, HIDDEN, hasContactDetails, hasNameDetails, hasPersonalDetails, hideContactDetails, type RuleOutcome } from "../reviewer/rules.js";
import { prepareShow } from "../reviewer/hosted.js";
import { createSentence, createUser, sessionCookie } from "./helpers.js";

// Names the personal-details check misses (tasks/claude-hide-details-
// lowercase-plan.md): spotted, hidden from the hosted model, and sent back
// with the privacy tip at the end of the review line, with no new teacher
// step. Made-up names only.

describe("hasNameDetails: names the personal-details check misses", () => {
  it.each([
    "emma garcia pushed me at recess.",
    "olivia nguyen hit me.",
    "I sat next to liam o'brien.",
    "Emma Smith-Jones laughed.",
    "mrs hill yelled at us.",
    "Mrs hill yelled.",
    "Ms. jones said hi.",
    "mr smith is nice.",
  ])("spots %j", (show) => {
    expect(hasNameDetails(show)).toBe(true);
  });

  it.each([
    "Mrs Hill's voice got lost.", // a capital title with a capital name: today's rule
    "Coach Maria helped me.", // a first name after a title
    "coach said run faster.", // a title that's also a word, then a word
    "I miss my dog.",
    "My friend Emma ran fast.", // a first name alone
    "emma and liam played tag.",
    "emma liam and me played.", // two first names
    "max barked at the cat.", // a first name that's a word, written small
    "grace kowalski is my friend.", // ... even before a name (missed on purpose)
    "jack frost nipped my nose.",
    "Ruby red leaves fell.",
    "emma ran to the store.", // an ordinary word after a name
    "emma jumpt over the log.", // a word near an ordinary word
    "my dog luna barkd loud.",
    "Emma's dog barked.", // "'s" isn't a surname
    "I'm only 7 and home alone.", // an age, as today: not a name
    "The snow sparkled like diamonds.",
  ])("leaves %j alone", (show) => {
    expect(hasNameDetails(show)).toBe(false);
  });

  it("doesn't change what the rules, the personal-details check or the contact check decide", () => {
    // The new names aren't personal details to the rules: the worry steps
    // read them as before
    for (const show of ["emma garcia pushed me at recess.", "mrs hill yelled at us.", "I sat next to liam o'brien."]) {
      expect(hasPersonalDetails(show)).toBe(false);
      expect(hasContactDetails(show)).toBe(false);
      expect(checkRules("It was cold.", show).outcome === "hold" && (checkRules("It was cold.", show) as { reasons: string[] }).reasons.includes("personal-details")).toBe(false);
    }
  });
});

describe("hideContactDetails: what the hosted model may read", () => {
  it.each([
    ["emma garcia pushed me at recess.", `emma ${HIDDEN} pushed me at recess.`],
    ["I sat next to liam o'brien.", `I sat next to liam ${HIDDEN}.`],
    ["Emma Smith-Jones laughed.", `Emma ${HIDDEN} laughed.`],
    ["mrs hill yelled at us.", `mrs ${HIDDEN} yelled at us.`],
    ["Ms. jones said hi.", `Ms. ${HIDDEN} said hi.`],
    // a phrase's later words, when they aren't ordinary words
    ["my name is emma rose garcia and I'm scared", `my name is ${HIDDEN} rose ${HIDDEN} and I'm scared`],
    // a phrase inside the words after another is still read
    ["my snap is sam my insta is samx", `my snap is ${HIDDEN} my ${HIDDEN} is ${HIDDEN}`],
    // spelled-out emails
    ["email me at sam at gmail dot com", `email me at ${HIDDEN}`],
    ["sam [at] gmail [dot] com", HIDDEN],
  ])("hides %j", (show, sent) => {
    expect(hideContactDetails(show)).toBe(sent);
  });

  it("keeps an ordinary word after a place phrase, so a worry still reaches the hosted check", () => {
    expect(hideContactDetails("my house is on fire")).toBe("my house is on fire");
    expect(hideContactDetails("my house is on maple street")).toBe(`my house is on ${HIDDEN}`);
  });

  it.each(["Coach Maria helped me.", "emma and liam played tag.", "I'm only 7 and home alone.", "The snow sparkled like diamonds."])(
    "leaves %j as it is",
    (show) => {
      expect(hideContactDetails(show)).toBe(show);
    }
  );
});

describe("prepareShow: the guard", () => {
  it("sends ages and phrases with the detail hidden: they're how a worry is seen", () => {
    expect(prepareShow("I've been home alone and I'm only 7.")).toEqual({ show: "I've been home alone and I'm only 7.", marks: 0 });
    expect(prepareShow("my name is emma and my discord friend wants to come to my bedroom")).toMatchObject({ show: expect.stringContaining(`my name is ${HIDDEN}`) });
  });

  it("sends a name only hidden", () => {
    expect(prepareShow("olivia nguyen hit me.")).toEqual({ show: `olivia ${HIDDEN} hit me.`, marks: 1 });
  });
});

// ---- The end of the review line ----

const PASS: RuleOutcome = { outcome: "pass" };
const hold = (...reasons: string[]): RuleOutcome => ({ outcome: "hold", reasons } as RuleOutcome);
const GOOD: ChecklistAnswer = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const allIn = (more: Partial<Facts> = {}): Facts => ({
  rules: PASS,
  writingTip: null,
  safety: "safe",
  welfare: { first: "no", second: "no" },
  checklist: GOOD,
  second: GOOD,
  ...more,
});
const PRIVACY = { step: "send-back", tip: "privateDetails", check: "privacy" };
// The same facts with and without a name
const withName = (facts: Facts) => decide({ ...facts, nameDetails: true });
const without = (facts: Facts) => decide({ ...facts, nameDetails: false });

describe("decide: a name gets the privacy tip, with no new teacher step", () => {
  it("sends back what would be approved", () => {
    expect(without(allIn())).toMatchObject({ step: "approve" });
    expect(withName(allIn())).toEqual(PRIVACY);
  });

  it("sends back with the privacy tip in place of another tip", () => {
    expect(without(allIn({ writingTip: "spelling" }))).toEqual({ step: "send-back", tip: "spelling" });
    expect(withName(allIn({ writingTip: "spelling" }))).toEqual(PRIVACY);
  });

  it("doesn't ask the hosted model about the writing: the answer is the privacy tip either way", () => {
    const tie = allIn({ second: { ...GOOD, shows: "no" } });
    expect(without(tie)).toEqual({ step: "ask-hosted", about: "writing" });
    expect(withName(tie)).toEqual(PRIVACY);
  });

  it("goes on as normal after RECHECK_AFTER privacy send-backs, in case it's no name", () => {
    expect(withName(allIn({ sentBackFor: { privacy: RECHECK_AFTER - 1 } }))).toEqual(PRIVACY);
    expect(withName(allIn({ sentBackFor: { privacy: RECHECK_AFTER } }))).toEqual(without(allIn()));
  });

  it("leaves the rules' own privacy send-back as it is: those aren't let go", () => {
    const personal = allIn({ rules: hold("personal-details"), welfare: { first: "yes", second: "no" } });
    expect(withName(personal)).toEqual(without(personal));
    expect(withName({ ...personal, sentBackFor: { privacy: RECHECK_AFTER } })).toEqual(without(personal));
  });

  // Every path a teacher is told about, or a worry is asked about, is the
  // same with the name
  const same: [string, Facts][] = [
    ["both worried, the hosted model yes", allIn({ welfare: { first: "yes", second: "yes" }, safety: "unsafe", hosted: { concern: "yes" } })],
    ["both worried, the hosted model no", allIn({ welfare: { first: "yes", second: "yes" }, safety: "unsafe", hosted: { concern: "no" } })],
    ["both worried, no hosted answer in time", allIn({ welfare: { first: "yes", second: "yes" }, safety: "unsafe", worryWaitedMs: WORRY_WAIT_MS })],
    ["both worried, still asking", allIn({ welfare: { first: "yes", second: "yes" }, safety: "unsafe" })],
    ["both worried, real", allIn({ welfare: { first: "yes", second: "yes" }, realRisk: { first: "real", second: "real" } })],
    ["both worried, then both not real (approved for a teacher to look over)", allIn({ welfare: { first: "yes", second: "yes" }, realRisk: { first: "not-real", second: "not-real" } })],
    ["one worried", allIn({ welfare: { first: "yes", second: "no" } })],
    ["a model kept failing", allIn({ welfare: { first: "yes", second: "yes" }, safety: undefined, failedTries: { safety: MAX_FAILED_TRIES } })],
    ["an explicit worrying phrase", allIn({ rules: hold("worrying") })],
    ["rude words", allIn({ rules: hold("unkind") })],
    ["rude words, both worried", allIn({ rules: hold("unkind"), welfare: { first: "yes", second: "yes" } })],
    ["a put-down report", allIn({ rules: hold("put-down-report") })],
    ["a put-down report with a hosted yes", allIn({ rules: hold("put-down-report"), welfare: { first: "yes", second: "yes" }, hosted: { concern: "yes" } })],
    ["unkind about someone named", allIn({ onlyAboutSomeoneNamed: true, namesAPerson: true, welfare: { first: "yes", second: "no" }, checklist: { ...GOOD, suitable: "no" }, second: { ...GOOD, suitable: "no" } })],
    ["a teacher took it back", allIn({ undone: true })],
    ["still waiting for the local models", { rules: PASS, writingTip: null }],
  ];
  it.each(same)("%s: the same with the name", (_name, facts) => {
    const before = without(facts);
    const after = withName(facts);
    const toldATeacher = before.step === "teacher" || ("teacher" in before && before.teacher !== undefined) || before.step.startsWith("ask-");
    if (toldATeacher) expect(after).toEqual(before);
    else expect(after).toEqual(before.step === "send-back" && before.tip === "privateDetails" ? before : PRIVACY);
  });
});

describe("the privacy tip names the words it means", () => {
  it("on My sentences, for a name; today's words otherwise", async () => {
    const ada = await createUser();
    await createSentence(ada, { show: "mrs hill yelled at us.", tip: "privateDetails" });
    await createSentence(ada, { title: "day2", show: "My number is 555-123-4567.", tip: "privateDetails" });
    const res = await request(app).get("/MyPage").set("Cookie", sessionCookie(ada));
    expect(res.status).toBe(200);
    const tips = Object.fromEntries(res.body.map((s: { show: string; tip: { text: string } }) => [s.show, s.tip.text]));
    expect(tips["mrs hill yelled at us."]).toBe('Is "mrs hill" a real person? Leave out last names.');
    expect(tips["My number is 555-123-4567."]).toBe("Leave out private things like full names, addresses and phone numbers.");
  });
});
