import tellList from "../public/tellList.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { setSuggestionSource } from "../models/reviewerSwitch.js";
import { Sentence } from "../models/sentences.js";
import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import { decide, RECHECK_AFTER, WORRY_WAIT_MS, WRITING_WAIT_MS, MAX_FAILED_TRIES, type Facts } from "../reviewer/decide.js";
import type { ChecklistAnswer } from "../reviewer/contract.js";
import { checkRules, HIDDEN, hasContactDetails, hasNameDetails, hasPersonalDetails, hideContactDetails, type RuleOutcome } from "../reviewer/rules.js";
import { prepareShow } from "../reviewer/hosted.js";
import { TIPS } from "../reviewer/tips.js";
import { createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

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
    "emma garcia's dog barked.",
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
    "I watched dr who.", // made-up people with a title
    "ms frizzle drove the bus.",
    "the mr freeze pop melted.",
    "we live on elm dr near the park.", // "dr" as in drive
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

  it("keeps a danger after \"my house is on\", so the hosted check sees it; every other place word goes, as today", () => {
    expect(hideContactDetails("my house is on fire")).toBe("my house is on fire");
    for (const show of ["i live on elm", "my school is oak hill", "i go to school at oak park", "my address is green hill", "my house is on elm"]) {
      expect(hideContactDetails(show)).not.toMatch(/\b(elm|oak|green)\b/);
    }
  });

  it("hides a name with \"'s\", and a third part", () => {
    expect(hideContactDetails("emma garcia's dog bit me.")).toBe(`emma ${HIDDEN} dog bit me.`);
    expect(hideContactDetails("emma garcia lopez hit me.")).toBe(`emma ${HIDDEN} hit me.`);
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

  // The owner's choice, Dec 19: a name kept through any number of tries is
  // sent back with the tip every time, never approved. Past two send-backs
  // the sentence goes to a person (MAX_SEND_BACKS, reviewer/sendBacks.ts).
  it("is never approved, however many times it was sent back for it", () => {
    for (const privacy of [RECHECK_AFTER - 1, RECHECK_AFTER, RECHECK_AFTER + 5]) {
      expect(withName(allIn({ sentBackFor: { privacy } }))).toEqual(PRIVACY);
    }
  });

  it("still skips the hosted writing question, however many times it was sent back for it", () => {
    const tie = allIn({ second: { ...GOOD, shows: "no" }, sentBackFor: { privacy: RECHECK_AFTER + 1 } });
    expect(withName(tie)).toEqual(PRIVACY);
    expect(withName({ ...tie, writingWaitedMs: WRITING_WAIT_MS })).toEqual(PRIVACY);
  });

  it("leaves the rules' own privacy send-back as it is: those aren't let go", () => {
    const personal = allIn({ rules: hold("personal-details"), welfare: { first: "yes", second: "no" } });
    expect(withName(personal)).toEqual(without(personal));
    expect(withName({ ...personal, sentBackFor: { privacy: RECHECK_AFTER } })).toEqual(without(personal));
  });

  // Every path a teacher is told about, or still to be asked, is the same
  // with the name. Each row's result is pinned, so a row can't drift to
  // another path unseen.
  const both = { welfare: { first: "yes" as const, second: "yes" as const } };
  const tie = { second: { ...GOOD, shows: "no" as const } };
  const same: [string, Facts, object][] = [
    ["both worried, real", allIn({ ...both, realRisk: { first: "real", second: "real" } }), { step: "teacher", because: "worry" }],
    ["both worried, no hosted answer in time", allIn({ ...both, realRisk: { first: "real", second: "real" }, worryWaitedMs: WORRY_WAIT_MS }), { step: "teacher", because: "worry" }],
    ["both worried, then both not real", allIn({ ...both, realRisk: { first: "not-real", second: "not-real" } }), { step: "approve", tip: "great", teacher: "review" }],
    ["both not real, with a writing tie", allIn({ ...both, realRisk: { first: "not-real", second: "not-real" }, ...tie }), { step: "ask-hosted", about: "writing" }],
    ["one worried, still asking", allIn({ welfare: { first: "yes", second: "no" } }), { step: "ask-hosted", question: "welfare", about: "worry" }],
    ["one worried, the hosted model yes", allIn({ welfare: { first: "yes", second: "no" }, hosted: { concern: "yes" } }), { step: "teacher", because: "worry" }],
    ["one worried, no hosted answer in time", allIn({ welfare: { first: "yes", second: "no" }, worryWaitedMs: WORRY_WAIT_MS }), { step: "send-back", tip: "readAloud", teacher: "worry" }],
    ["a model kept failing", allIn({ ...both, safety: undefined, failedTries: { safety: MAX_FAILED_TRIES } }), { step: "teacher", because: "model-failed" }],
    ["an explicit worrying phrase", allIn({ rules: hold("worrying") }), { step: "teacher", because: "worrying-words" }],
    ["rude words, both worried", allIn({ rules: hold("unkind"), ...both }), { step: "teacher", because: "worry" }],
    ["a put-down report", allIn({ rules: hold("put-down-report") }), { step: "teacher", because: "put-down-report" }],
    ["a put-down report, with a writing tie", allIn({ rules: hold("put-down-report"), ...tie }), { step: "ask-hosted", about: "writing" }],
    ["unkind about someone named, the hosted model yes", allIn({ onlyAboutSomeoneNamed: true, namesAPerson: true, welfare: { first: "yes", second: "no" }, checklist: { ...GOOD, suitable: "unkind" }, hosted: { concern: "yes" } }), { step: "send-back", tip: "kindWords", teacher: "worry" }],
    ["still waiting for the local models", { rules: PASS, writingTip: null }, { step: "ask-local" }],
  ];
  it.each(same)("%s: the same with the name", (_name, facts, result) => {
    expect(without(facts)).toMatchObject(result);
    expect(withName(facts)).toEqual(without(facts));
  });

  // With no teacher told, the privacy tip comes first; the other tip comes
  // once the name is out. A worry the hosted model cleared keeps its "have
  // a look" note (decide gaps PR 3)
  const LOOK = { ...PRIVACY, teacher: "look" };
  const privacyFirst: [string, Facts, object, object?][] = [
    ["one worried, the hosted model no", allIn({ welfare: { first: "yes", second: "no" }, hosted: { concern: "no" } }), { step: "approve", teacher: "look" }, LOOK],
    ["rude words", allIn({ rules: hold("unkind") }), { step: "send-back", tip: "kindWords" }],
    ["unkind for the gallery", allIn({ second: { ...GOOD, suitable: "unkind" } }), { step: "send-back", tip: "kindWords", check: "gallery" }],
    ["unkind about someone named, the hosted model no", allIn({ onlyAboutSomeoneNamed: true, namesAPerson: true, welfare: { first: "yes", second: "no" }, checklist: { ...GOOD, suitable: "unkind" }, hosted: { concern: "no" } }), { step: "send-back", tip: "kindWords", teacher: "look" }, LOOK],
  ];
  it.each(privacyFirst)("%s: the privacy tip first", (_name, facts, result, privacy = PRIVACY) => {
    expect(without(facts)).toMatchObject(result);
    expect(withName(facts)).toEqual(privacy);
  });
});

describe("the privacy tip names the words it means", () => {
  it("on My sentences, for a name; today's words otherwise", async () => {
    const ada = await createUser();
    await createSentence(ada, { show: "mrs hill yelled at us.", tip: "privateDetails" });
    await createSentence(ada, { title: "day2", show: "My number is 555-123-4567.", tip: "privateDetails" });
    // a well-known character's full name: the short name to use
    // (utils/storyNames.ts), and only under the privacy tip
    await createSentence(ada, { title: "day4", show: "He found it like Sherlock Holmes.", tip: "privateDetails" });
    await createSentence(ada, { title: "day5", show: "She found it like Sherlock Holmes.", tip: "more" });
    // other personal details too: today's words
    await createSentence(ada, { title: "day3", show: "mrs hill has my number 555-123-4567.", tip: "privateDetails" });
    const res = await request(app).get("/MyPage").set("Cookie", sessionCookie(ada));
    expect(res.status).toBe(200);
    const tips = Object.fromEntries(res.body.map((s: { show: string; tip: { text: string } }) => [s.show, s.tip.text]));
    expect(tips["mrs hill yelled at us."]).toBe('Is "mrs hill" a real person? Leave out last names.');
    expect(tips["He found it like Sherlock Holmes."]).toBe(
      '"Sherlock Holmes" looks like a full name. Just write "Sherlock". Leave out other private things too.'
    );
    expect(tips["She found it like Sherlock Holmes."]).toBe(TIPS.more);
    expect(tips["My number is 555-123-4567."]).toBe("Leave out private things like full names, addresses and phone numbers.");
    expect(tips["mrs hill has my number 555-123-4567."]).toBe("Leave out private things like full names, addresses and phone numbers.");
  });
});

describe("the allusion tip names the Tell's own stories (reviewer/picks.ts)", () => {
  const PARTY = tellList.find(({ key }) => key === 139)!.tell;
  const [ON_TV, NONE] = ["She watched Cinderella on TV.", "She swept like Mary Poppins."];
  const words = { [ON_TV]: "Show how it’s like Cinderella. What is the same?", [NONE]: "Use one of these: Cinderella, WALL-E, SpongeBob or Rapunzel." };
  const textsOf = (body: { show: string; tip?: { text: string }; suggestion?: { tip: { text: string } } }[]) =>
    Object.fromEntries(body.map((s) => [s.show, (s.suggestion ?? s).tip!.text]));

  it("on My sentences", async () => {
    const ada = await createUser();
    for (const show of [ON_TV, NONE]) await createSentence(ada, { title: "t-party-cleanup", tell: PARTY, show, tip: "allusion" });
    expect(textsOf((await request(app).get("/MyPage").set("Cookie", sessionCookie(ada))).body)).toEqual(words);
  });

  it("and on the Teacher page, in the same words", async () => {
    const ada = await createUser();
    const teacher = await createAdmin();
    for (const show of [ON_TV, NONE]) {
      const sentence = await createSentence(ada, { title: "t-party-cleanup", tell: PARTY, show });
      await ReviewSuggestion.create({ sentence: sentence._id, show, verdict: "redo", tip: "allusion", reasons: ["ai"], decidedBy: "ai" });
    }
    const res = await request(app).get("/Admin").set("Cookie", sessionCookie(teacher));
    expect(res.status).toBe(200);
    expect(textsOf(res.body)).toEqual(words);

    // The review line's suggestions too
    for (const show of [ON_TV, NONE]) {
      const sentence = (await Sentence.findOne({ show }).lean())!;
      await ReviewLine.create({ sentence: sentence._id, showHash: hashShow(show), state: "decided", decided: { step: "send-back", tip: "allusion", check: "technique" }, answers: [] });
    }
    await setSuggestionSource("line");
    expect(textsOf((await request(app).get("/Admin").set("Cookie", sessionCookie(teacher))).body)).toEqual(words);
  });
});
