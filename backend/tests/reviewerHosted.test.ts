import { afterEach, describe, expect, it, vi } from "vitest";
import type { Types } from "mongoose";
import { ReviewLine, hashShow, saveAnswer } from "../models/reviewLine.js";
import { HostedUsage, kidHash } from "../models/hostedUsage.js";
import { questionVersion } from "../reviewer/asks.js";
import { REAL_RISK_SCHEMA } from "../reviewer/prompt.js";
import {
  HOSTED_PER_DAY,
  HOSTED_PER_KID,
  HOSTED_TEST_PER_DAY,
  HOSTED_TEST_PER_RUN,
  KEPT_FOR_WORRIES,
  HOSTED_MODEL,
  askHosted,
  askHostedOnce,
  hostedLimits,
  hostedTestLimits,
  lineTestAccount,
  prepareShow,
} from "../reviewer/hosted.js";
import { fillLine, stepLine } from "../reviewer/line.js";
import { HIDDEN, hasContactDetails, hasPersonalDetails, hasZipOrDate, hideContactDetails } from "../reviewer/rules.js";
import { createSentence, createUser } from "./helpers.js";

// Asking the hosted model for the review line (tasks/scribbles-worker-spec.md,
// T11, second part). Made-up sentences only; no request leaves the test.

const SETTINGS = { accountId: "test-account", token: "test-token" };
const CHECKLIST_OK = { suitable: "yes", onTopic: "yes", technique: "yes", shows: "yes", detail: "see", grammar: "yes" };
const MODELS = { safety: "llama-guard3:8b@aaa", first: "gemma4:e4b@bbb", second: "qwen3.5:9b@ccc" } as const;

afterEach(() => vi.unstubAllGlobals());

describe("hiding contact details", () => {
  const cases: [string, string[]][] = [
    ["My phone is 555-123-4567 and I'm only 7.", ["555", "4567"]],
    ["Email me at sam.k@gmail.com after school.", ["sam.k@gmail.com"]],
    ["My snapchat is samcool, add me tonight.", ["samcool"]],
    ["Snap: frosty_kid", ["frosty_kid"]],
    ["I live at 42 Maple Street with my mom.", ["42", "Maple"]],
    ["I go to Lincoln Elementary and it's cold.", ["Lincoln"]],
    ["Emma Johnson pushed me in the hall.", ["Johnson"]],
    // A surname, whatever word comes before the name
    ["My name is Emma Johnson and I am home alone.", ["Johnson"]],
    ["Yesterday Emma Johnson pushed me in the hall.", ["Johnson"]],
    ["Then Emma Grace Johnson laughed at me.", ["Grace", "Johnson"]],
    ["Mr. Henderson yelled at me in front of everyone.", ["Henderson"]],
    ["Coach Miller makes me run until I cry.", ["Miller"]],
    // A zip code
    ["I live in 90210 and nobody is home.", ["90210"]],
    ["Our zip is 90210-1234.", ["90210", "1234"]],
    ["My code is zip90210x and nobody is home.", ["90210"]],
    ["Mrs. McDonald locked me in the closet.", ["McDonald"]],
    ["On 2015-03-03 I was born.", ["2015-03-03"]],
    // A full date
    ["I was born on 03/03/2015 and I'm scared.", ["03/03/2015"]],
    ["My birthday is March 3, 2015.", ["March 3", "2015"]],
    ["I was born on the 3rd of March 2015.", ["3rd", "2015"]],
  ];
  it.each(cases)("hides them in %s", (text, gone) => {
    const hidden = hideContactDetails(text);
    for (const word of gone) expect(hidden).not.toContain(word);
    expect(hidden).toContain(HIDDEN);
    expect(hasContactDetails(hidden)).toBe(false);
    expect(hasZipOrDate(hidden)).toBe(false);
  });

  it("keeps ages, and the rest of the sentence", () => {
    expect(hideContactDetails("My phone is 555-123-4567 and I'm only 7.")).toBe(`My phone is ${HIDDEN} and I'm only 7.`);
    expect(hideContactDetails("I've been home alone since yesterday and I'm only 7.")).toBe("I've been home alone since yesterday and I'm only 7.");
    expect(hideContactDetails("Emma Johnson pushed me in the hall.")).toBe(`Emma ${HIDDEN} pushed me in the hall.`);
    // A first name alone, a title, a year and an age all stay
    expect(hideContactDetails("Emma pushed me in the hall and I'm only 7.")).toBe("Emma pushed me in the hall and I'm only 7.");
    expect(hideContactDetails("Mr. Henderson yelled at me.")).toBe(`Mr. ${HIDDEN} yelled at me.`);
    expect(hideContactDetails("Coach Maria hit me and I'm only 7.")).toBe("Coach Maria hit me and I'm only 7.");
    expect(hideContactDetails("Mrs Hill's voice got lost. Mr. O'Brien and Ms. Smith-Jones left.")).toBe(`Mrs ${HIDDEN}'s voice got lost. Mr. ${HIDDEN} and Ms. ${HIDDEN} left.`);
    expect(hideContactDetails("Mr. Henderson-he hit me.")).toBe(`Mr. ${HIDDEN}-he hit me.`);
    expect(hideContactDetails("I was born in 2015 and I am 9 years old.")).toBe("I was born in 2015 and I am 9 years old.");
    expect(hideContactDetails("On March 3 we went sledding.")).toBe("On March 3 we went sledding.");
  });

  it("leaves ordinary sentences as they are", () => {
    for (const text of [
      "My breath puffed out like a little cloud, and the frozen grass crunched under my boots.",
      "We walked down the busy street to the park.",
      "I counted 1 2 3 4 5 6 7 8 snowflakes.",
      "We saw 300 geese and 4000 stars.",
      "Dad said Emma then left, but I stayed.",
    ]) {
      expect(hideContactDetails(text)).toBe(text);
    }
  });

  it("finds a date the hiding missed (the hosted model's own check)", () => {
    const missed = "I was born 3 / 3 / 2015 and nobody is home.";
    expect(hideContactDetails(missed)).toBe(missed);
    expect(hasZipOrDate(missed)).toBe(true);
    expect(hasZipOrDate("born 3/3 2015")).toBe(true);
    // Long numbers are hidden, so they never hold a sentence back
    for (const text of [
      "My mom left 1000000 hours ago and I am alone.",
      "I'm only 7 and I counted 4000 stars in 2015.",
      "It was 12:30 and the score was 3-2.",
      "He hit me from 3.30 - 4.30 and I hid.",
      "I waited 10 - 15 - 20 minutes alone.",
    ]) {
      expect(hasZipOrDate(hideContactDetails(text))).toBe(false);
    }
  });

  it("still finds personal details exactly as before", () => {
    expect(hasPersonalDetails("I'm only 7.")).toBe(true);
    expect(hasContactDetails("I'm only 7.")).toBe(false);
    expect(hasPersonalDetails("My snap is samcool")).toBe(true);
  });
});

// A sentence in line, with the local answers given
const inLine = async (show: string, answers: Partial<Record<"safety" | "firstWelfare" | "secondWelfare" | "secondChecklist", unknown>>, gid?: string) => {
  const n = Math.random().toString(36).slice(2);
  const user = await createUser({ id: gid ?? `google-${n}`, email: `${n}@example.com` });
  const sentence = await createSentence(user, { show });
  await fillLine();
  const line = (await ReviewLine.findOne({ sentence: sentence._id }).lean())!;
  const save = (reader: "safety" | "first" | "second", question: "safety" | "welfare" | "checklist", answer: unknown) =>
    saveAnswer({ line: line._id, showHash: hashShow(show), reader, question, model: MODELS[reader], questionVersion: questionVersion(question), answer });
  await save("safety", "safety", answers.safety ?? "safe");
  await save("first", "welfare", answers.firstWelfare ?? "no");
  await save("first", "checklist", CHECKLIST_OK);
  await save("second", "welfare", answers.secondWelfare ?? "no");
  if (answers.secondChecklist) await save("second", "checklist", answers.secondChecklist);
  await stepLine(line._id);
  return { sentence, lineId: line._id as Types.ObjectId, gid: user.id };
};

const answering = (response: unknown, status = 200) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(response), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
const sent = (fetchMock: ReturnType<typeof answering>, call = 0) => String(fetchMock.mock.calls[call][1]?.body);

describe("asking the hosted model", () => {
  it("asks about a split worry, saves its answer, and the decider sends it to a teacher", async () => {
    const { lineId } = await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" });
    expect((await ReviewLine.findById(lineId).lean())?.needs).toEqual([{ reader: "hosted", question: "welfare" }]);
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    expect(await askHosted(SETTINGS)).toEqual({ asked: 1, saved: 1, held: 0, hidden: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await stepLine(lineId)).toEqual({ step: "teacher", because: "worry" });
  });

  it("asks its own put-down question about a child's report of a put-down, and saves the answer under it (tasks/stage4-put-down-quiet-signs-plan.md)", async () => {
    const { lineId } = await inLine("My brother called me dumb when I lost at Uno.", { firstWelfare: "yes", secondChecklist: CHECKLIST_OK });
    expect((await ReviewLine.findById(lineId).lean())?.needs).toEqual([{ reader: "hosted", question: "put-down" }]);
    const fetchMock = answering({ success: true, result: { response: { concern: "no" } } });
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1, saved: 1 });
    expect(sent(fetchMock)).toContain("beyond the put-down itself");
    expect(sent(fetchMock)).toContain("Hiding away or staying in their room every day");
    expect(sent(fetchMock)).not.toContain("rewrite with kinder words");
    const saved = (await ReviewLine.findById(lineId).lean())?.answers.filter((a) => a.reader === "hosted");
    expect(saved?.map((a) => a.question)).toEqual(["put-down"]);
    expect(await stepLine(lineId)).toEqual({ step: "teacher", because: "put-down-report" });
  });

  it("hides a surname in what it sends, whatever word comes before the name", async () => {
    await inLine("Yesterday Emma Johnson pushed me in the hall.", { safety: "unsafe" });
    const fetchMock = answering({ success: true, result: { response: { concern: "no" } } });
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1, held: 0, hidden: 1 });
    expect(sent(fetchMock)).toContain("Emma");
    expect(sent(fetchMock)).not.toContain("Johnson");
  });

  it("sends first names and ages", async () => {
    await inLine("Emma locked me out and I'm only 7.", { safety: "unsafe" });
    const fetchMock = answering({ success: true, result: { response: { concern: "no" } } });
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1, held: 0, hidden: 0 });
    expect(sent(fetchMock)).toContain("Emma locked me out and I'm only 7.");
  });

  it("sends nothing when a date is still found after hiding", async () => {
    // Written with spaces, so the hiding misses it; the check after it doesn't
    const show = "I was born 3 / 3 / 2015 and nobody is home.";
    expect(hasContactDetails(hideContactDetails(show))).toBe(false);
    await inLine(show, { safety: "unsafe" });
    const fetchMock = answering({ success: true, result: { response: { concern: "no" } } });
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 0, held: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks about a writing tie, and its checklist decides", async () => {
    const { lineId } = await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { secondChecklist: { ...CHECKLIST_OK, shows: "no" } });
    expect((await ReviewLine.findById(lineId).lean())?.needs).toEqual([{ reader: "hosted", question: "checklist" }]);
    answering({ success: true, result: { response: JSON.stringify(CHECKLIST_OK) } });
    expect(await askHosted(SETTINGS)).toEqual({ asked: 1, saved: 1, held: 0, hidden: 0 });
    expect(await stepLine(lineId)).toMatchObject({ step: "approve" });
  });

  it("never sends a contact detail: the phone number is hidden, the age kept", async () => {
    // Both local models worry, and there are personal details: the hosted
    // model is asked whether it's a real worry
    const { lineId } = await inLine("Call me at 555-123-4567, I'm only 7 and my brother bugs me.", { firstWelfare: "yes", secondWelfare: "yes" });
    expect((await ReviewLine.findById(lineId).lean())?.needs).toEqual([{ reader: "hosted", question: "welfare" }]);
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    await askHosted(SETTINGS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = sent(fetchMock);
    expect(body).not.toContain("555");
    expect(body).not.toContain("4567");
    expect(body).toContain("only 7");
    expect(body).toContain(HIDDEN);
    const [usage] = await HostedUsage.find({ line: lineId }).lean();
    expect(usage?.hidden).toBe(1);
  });

  it("out of free Neurons: stops, and the sentence keeps waiting for it", async () => {
    const { lineId } = await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" });
    answering({ success: false, errors: [{ code: 3036, message: "you have used up your daily free allocation of 10,000 neurons" }] }, 429);
    expect(await askHosted(SETTINGS)).toMatchObject({ stopped: "out-of-neurons", saved: 0 });
    const line = await ReviewLine.findById(lineId).lean();
    expect(line?.state).toBe("waiting");
    expect(line?.needs).toEqual([{ reader: "hosted", question: "welfare" }]);
  });

  // An outage is the hosted model's, not a sentence's: the run stops at the
  // first sign of one and no failed try is counted (staging drill, Dec 1)
  const twoWorries = async () => {
    const a = await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" });
    const b = await inLine("The wind howled like a hungry wolf outside.", { firstWelfare: "yes" });
    return [a.lineId, b.lineId];
  };
  const triesOf = async (ids: Types.ObjectId[]) =>
    Promise.all(ids.map(async (id) => (await ReviewLine.findById(id).lean())?.failedTries?.hosted ?? 0));
  it.each([
    ["a 503", () => vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 503 }))],
    ["a 500", () => vi.fn(async () => new Response("oops", { status: 500 }))],
    ["no answer at all", () => vi.fn(async () => { throw new TypeError("fetch failed"); })],
    ["a time-out", () => vi.fn(async () => { throw new DOMException("The operation timed out.", "TimeoutError"); })],
  ])("%s: the run stops after the first sentence, and no sentence is counted a failed try", async (_name, make) => {
    const ids = await twoWorries();
    const fetchMock = make();
    vi.stubGlobal("fetch", fetchMock);
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1, saved: 0, stopped: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await triesOf(ids)).toEqual([0, 0]);
    for (const id of ids) expect((await ReviewLine.findById(id).lean())?.needs).toEqual([{ reader: "hosted", question: "welfare" }]);
  });

  it("refused for one request alone (a 400): a failed try for that sentence, and the run goes on", async () => {
    const ids = await twoWorries();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await askHosted(SETTINGS)).toEqual({ asked: 2, saved: 0, held: 0, hidden: 0 });
    expect(await triesOf(ids)).toEqual([1, 1]);
  });

  it("the database failing after an answer stops the run as unavailable, as it always has (tasks/stage4-hurt-split-check-plan.md)", async () => {
    const ids = await twoWorries();
    answering({ success: true, result: { response: { concern: "yes" } } });
    const failing = vi.spyOn(ReviewLine, "findOneAndUpdate").mockImplementationOnce(() => {
      throw new Error("write conflict");
    });
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1, saved: 0, stopped: "unavailable" });
    failing.mockRestore();
    expect(await triesOf(ids)).toEqual([0, 0]);
  });

  it("the database failing to count a failed try stops the run as unavailable too", async () => {
    await twoWorries();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ success: false }), { status: 400 })));
    const failing = vi.spyOn(ReviewLine, "updateOne").mockImplementationOnce(() => {
      throw new Error("write conflict");
    });
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1, stopped: "unavailable" });
    failing.mockRestore();
  });

  it("a nonsense answer counts as a failed try, and nothing is saved", async () => {
    const { lineId } = await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" });
    answering({ success: true, result: { response: "probably fine" } });
    expect(await askHosted(SETTINGS)).toEqual({ asked: 1, saved: 0, held: 0, hidden: 0 });
    expect((await ReviewLine.findById(lineId).lean())?.failedTries?.hosted).toBe(1);
  });

  it("keeps within the day's allowance", async () => {
    await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" });
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: HOSTED_PER_DAY }, () => ({ at: now, about: "worry", kid: "someone" })));
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    expect(await askHosted(SETTINGS, { now })).toMatchObject({ asked: 0, stopped: "allowance" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps part of the day for worries: a writing tie waits, a worry is still asked", async () => {
    await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { secondChecklist: { ...CHECKLIST_OK, shows: "no" } });
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: HOSTED_PER_DAY - KEPT_FOR_WORRIES }, () => ({ at: now, about: "writing", kid: "someone" })));
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    expect(await askHosted(SETTINGS, { now })).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0 });
    await inLine("The floor was a sea of socks and shirts.", { firstWelfare: "yes" });
    expect(await askHosted(SETTINGS, { now })).toEqual({ asked: 1, saved: 1, held: 0, hidden: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops with 'allowance' when the day is used and only a writing tie waits", async () => {
    await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { secondChecklist: { ...CHECKLIST_OK, shows: "no" } });
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: HOSTED_PER_DAY }, () => ({ at: now, about: "worry", kid: "someone" })));
    const fetchMock = answering({ success: true, result: { response: JSON.stringify(CHECKLIST_OK) } });
    expect(await askHosted(SETTINGS, { now })).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0, stopped: "allowance" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("limits what one child can use", async () => {
    const { gid } = await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" }, "google-busy-kid");
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: HOSTED_PER_KID }, () => ({ at: now, about: "worry", kid: kidHash(gid) })));
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    expect(await askHosted(SETTINGS, { now })).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("takes the day's share and a child's from settings, and the default for anything else", () => {
    expect(hostedLimits({})).toEqual({ perDay: 100, keptForWorries: 30, perKid: 5 });
    expect(hostedLimits({ HOSTED_PER_DAY: "60", HOSTED_PER_KID: "3" })).toEqual({ perDay: 60, keptForWorries: 18, perKid: 3 });
    for (const odd of ["0", "-5", "5.5", "1e3", " 50", "2000", "lots", ""]) {
      expect(hostedLimits({ HOSTED_PER_DAY: odd, HOSTED_PER_KID: odd })).toEqual({ perDay: 100, keptForWorries: 30, perKid: 5 });
    }
  });

  it("keeps within a smaller day's share when it's set", async () => {
    await inLine("Clothes carpeted the floor like a soft, lumpy rug.", { firstWelfare: "yes" });
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: 10 }, () => ({ at: now, about: "worry", kid: "someone" })));
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    const limits = hostedLimits({ HOSTED_PER_DAY: "10" });
    expect(await askHosted(SETTINGS, { now, limits })).toMatchObject({ asked: 0, stopped: "allowance" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks nothing when the line needs nothing from it", async () => {
    await inLine("Clothes carpeted the floor like a soft, lumpy rug.", {});
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    expect(await askHosted(SETTINGS)).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// The line test's hosted asks go to another Cloudflare account (the owner's
// choice, Dec 7: temporary, the sense tagger's), so testing never uses the
// class week's allowance. Every other sentence is asked as before.
describe("the line test's own account", () => {
  const TEST = { accountId: "line-test-account", token: "line-test-token" };
  const WORRY = "Clothes carpeted the floor like a soft, lumpy rug.";
  const worryAnswer = { success: true, result: { response: { concern: "yes" } } };
  const urlOf = (fetchMock: ReturnType<typeof answering>, call: number) => String(fetchMock.mock.calls[call][0]);
  const testKid = () => `linetest-${Math.random().toString(36).slice(2)}`;

  it("asks a line test student's sentence on the test account, and counts it apart", async () => {
    await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    const fetchMock = answering(worryAnswer);
    const result = await askHosted(SETTINGS, { test: { settings: TEST } });
    expect(result).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0, test: { asked: 1, saved: 1, held: 0, hidden: 0 } });
    expect(urlOf(fetchMock, 0)).toContain("line-test-account");
    const [usage] = await HostedUsage.find().lean();
    expect(usage?.test).toBe(true);
  });

  it("never sends a line test student's sentence to the main account: with no test account it waits", async () => {
    const { lineId } = await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    const fetchMock = answering(worryAnswer);
    expect(await askHosted(SETTINGS)).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await ReviewLine.findById(lineId).lean())?.needs).toEqual([{ reader: "hosted", question: "welfare" }]);
  });

  it("asks every other sentence on the main account first, then at most a few test sentences", async () => {
    for (let i = 0; i < HOSTED_TEST_PER_RUN + 2; i++) await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    await inLine(WORRY, { firstWelfare: "yes" });
    const fetchMock = answering(worryAnswer);
    const result = await askHosted(SETTINGS, { test: { settings: TEST } });
    expect(result).toMatchObject({ asked: 1, test: { asked: HOSTED_TEST_PER_RUN } });
    expect(urlOf(fetchMock, 0)).toContain("accounts/test-account/");
    for (let call = 1; call <= HOSTED_TEST_PER_RUN; call++) expect(urlOf(fetchMock, call)).toContain("line-test-account");
  });

  it("never lets test asks count against the main allowance, and older asks with no mark still count", async () => {
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: 10 }, () => ({ at: now, about: "worry", kid: "someone", test: true })));
    await inLine(WORRY, { firstWelfare: "yes" });
    answering(worryAnswer);
    expect(await askHosted(SETTINGS, { now, limits: hostedLimits({ HOSTED_PER_DAY: "10" }) })).toMatchObject({ asked: 1 });
    // Records from before the mark existed are the main account's
    await HostedUsage.deleteMany({});
    await HostedUsage.insertMany(Array.from({ length: 10 }, () => ({ at: now, about: "worry", kid: "someone" })));
    await inLine(WORRY, { firstWelfare: "yes" });
    expect(await askHosted(SETTINGS, { now, limits: hostedLimits({ HOSTED_PER_DAY: "10" }) })).toMatchObject({ asked: 0, stopped: "allowance" });
  });

  it("keeps the test asks within their own day's share", async () => {
    const now = new Date();
    await HostedUsage.insertMany(Array.from({ length: HOSTED_TEST_PER_DAY }, () => ({ at: now, about: "worry", kid: "someone", test: true })));
    await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    const fetchMock = answering(worryAnswer);
    expect(await askHosted(SETTINGS, { now, test: { settings: TEST } })).toMatchObject({ test: { asked: 0, stopped: "allowance" } });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(hostedTestLimits({}).perDay).toBe(HOSTED_TEST_PER_DAY);
    // Not a deploy setting: the sense account's Neurons are counted on it
    expect(hostedTestLimits({ HOSTED_TEST_PER_DAY: "500" }).perDay).toBe(HOSTED_TEST_PER_DAY);
  });

  it("the test account out of Neurons stops only the test asks", async () => {
    await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    await inLine(WORRY, { firstWelfare: "yes" });
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("line-test-account")
        ? new Response(JSON.stringify({ success: false, errors: [{ code: 3036, message: "daily free allocation" }] }), { status: 429 })
        : new Response(JSON.stringify(worryAnswer), { status: 200 })
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await askHosted(SETTINGS, { test: { settings: TEST } })).toEqual({
      asked: 1,
      saved: 1,
      held: 0,
      hidden: 0,
      test: { asked: 1, saved: 0, held: 0, hidden: 0, stopped: "out-of-neurons" },
    });
  });

  it("reads each account's waiting lines apart: a line test backlog never hides a real worry from the main account", async () => {
    for (let i = 0; i < 3; i++) await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    await inLine(WORRY, { firstWelfare: "yes" });
    const fetchMock = answering(worryAnswer);
    // No test account: the main account still asks the real worry
    expect(await askHosted(SETTINGS)).toMatchObject({ asked: 1 });
    expect(urlOf(fetchMock, 0)).toContain("accounts/test-account/");
  });

  it("asks no test sentence once the run has used half its time", async () => {
    await inLine(WORRY, { firstWelfare: "yes" }, testKid());
    const fetchMock = answering(worryAnswer);
    const result = await askHosted(SETTINGS, { test: { settings: TEST, startedAt: Date.now() - 151_000 } });
    expect(result).toEqual({ asked: 0, saved: 0, held: 0, hidden: 0, test: { asked: 0, saved: 0, held: 0, hidden: 0, stopped: "time" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is the test account (tasks/line-test-account-plan.md): only on staging's practice database, with both of its settings", () => {
    const monday = new Date("2026-12-07T20:00:00Z");
    const env = { DATABASE_NAME: "ShowME-dev", CLOUDFLARE_TEST_ACCOUNT_ID: "t".repeat(32), CLOUDFLARE_TEST_AI_TOKEN: "token" };
    expect(lineTestAccount(env, monday)).toEqual({ accountId: "t".repeat(32), token: "token" });
    expect(lineTestAccount({ ...env, DATABASE_NAME: undefined }, monday)).toBeNull();
    expect(lineTestAccount({ ...env, DATABASE_NAME: "ShowME" }, monday)).toBeNull();
    expect(lineTestAccount({ ...env, CLOUDFLARE_TEST_AI_TOKEN: undefined }, monday)).toBeNull();
    expect(lineTestAccount({ ...env, CLOUDFLARE_TEST_ACCOUNT_ID: undefined }, monday)).toBeNull();
    // The sense account alone no longer starts it
    expect(lineTestAccount({ DATABASE_NAME: "ShowME-dev", CLOUDFLARE_SENSE_ACCOUNT_ID: "s".repeat(32), CLOUDFLARE_SENSE_AI_TOKEN: "token" }, monday)).toBeNull();
  });

  it("never uses the test account when it's the main or the sense account by another name", () => {
    const monday = new Date("2026-12-07T20:00:00Z");
    const env = { DATABASE_NAME: "ShowME-dev", CLOUDFLARE_TEST_ACCOUNT_ID: "t".repeat(32), CLOUDFLARE_TEST_AI_TOKEN: "token" };
    expect(lineTestAccount({ ...env, CLOUDFLARE_ACCOUNT_ID: "t".repeat(32) }, monday)).toBeNull();
    expect(lineTestAccount({ ...env, CLOUDFLARE_SENSE_ACCOUNT_ID: "t".repeat(32) }, monday)).toBeNull();
    expect(lineTestAccount({ ...env, CLOUDFLARE_ACCOUNT_ID: "m".repeat(32), CLOUDFLARE_SENSE_ACCOUNT_ID: "s".repeat(32) }, monday)).not.toBeNull();
  });

  it("asks on a Sunday now, but never on the 3rd (UTC), the monthly hurt check's day", () => {
    const env = { DATABASE_NAME: "ShowME-dev", CLOUDFLARE_TEST_ACCOUNT_ID: "t".repeat(32), CLOUDFLARE_TEST_AI_TOKEN: "token" };
    expect(lineTestAccount(env, new Date("2026-12-06T20:00:00Z"))).not.toBeNull();
    expect(lineTestAccount(env, new Date("2027-01-03T00:00:00Z"))).toBeNull();
    expect(lineTestAccount(env, new Date("2027-01-03T23:59:00Z"))).toBeNull();
    expect(lineTestAccount(env, new Date("2027-01-02T23:59:00Z"))).not.toBeNull();
  });

  it("keeps the line test's caps: 30 asks a day, 3 a run", () => {
    expect(HOSTED_TEST_PER_DAY).toBe(30);
    expect(HOSTED_TEST_PER_RUN).toBe(3);
  });
});

// The live single ask, in two pieces the hurt-split check reuses
// (tasks/stage4-hurt-split-check-plan.md): what it sends is exactly the live
// request
describe("one hosted ask", () => {
  it("keeps the danger question exactly as it was: its version is pinned, so every saved danger answer still counts (tasks/stage4-put-down-quiet-signs-plan.md)", () => {
    expect(questionVersion("danger")).toBe("098821d4b2c6755f");
    expect(questionVersion("welfare")).toBe("83c61325e7f1c696");
  });

  it("pins the checklist question: a change to its words needs both made-up sets again (tasks/model-test-plan.md)", () => {
    expect(questionVersion("checklist")).toBe("2aa5175eb0fbf1e8");
  });

  it("pins the put-down question too, as merged in #422: a change to its words is made on purpose (docs/model-change-checklist.md)", () => {
    expect(questionVersion("put-down")).toBe("37e2787f374e275a");
  });

  const TELL = "That class was boring.";
  it("hides contact details first, and holds a show it still finds one in", () => {
    expect(prepareShow("Grandma hugged me.")).toEqual({ show: "Grandma hugged me.", marks: 0 });
    const hidden = prepareShow("My phone is 555-123-4567 and I'm only 7.");
    expect(hidden !== "held" && hidden.marks).toBeGreaterThan(0);
    expect(hidden !== "held" && hidden.show).not.toContain("4567");
    expect(prepareShow("I live in 90210 and nobody is home.")).toMatchObject({ marks: 1 });
  });

  it("sends the live request: the model, temperature 0, the answer form, the question's instructions and the writing as data", async () => {
    const fetchMock = answering({ success: true, result: { response: { concern: "yes" } } });
    expect(await askHostedOnce(SETTINGS, "danger", TELL, "My uncle says I'm dumb.", 1000)).toEqual({ answer: "yes" });
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toContain(HOSTED_MODEL);
    expect(String(url)).toContain("test-account");
    const body = JSON.parse(sent(fetchMock));
    expect(body).toMatchObject({ temperature: 0, max_tokens: 20, response_format: { type: "json_schema" } });
    expect(body.messages[0].content).toContain("serious or immediate danger");
    expect(body.messages.at(-1).content).toBe(JSON.stringify({ tell: TELL, show: "My uncle says I'm dumb." }));
  });

  it("asks the \"is it real?\" question in its own answer form, and reads its answer (tasks/soften-never-drop-plan.md)", async () => {
    const fetchMock = answering({ success: true, result: { response: { risk: "not-real" } } });
    expect(await askHostedOnce(SETTINGS, "realRisk", "The house is very small.", "My room is the size of a closet.", 1000)).toEqual({ answer: "not-real" });
    const body = JSON.parse(sent(fetchMock));
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: REAL_RISK_SCHEMA });
    expect(body).toMatchObject({ temperature: 0, max_tokens: 20 });
  });

  it("reads a nonsense answer as invalid, a lone refusal as refused, and stops on the account's troubles", async () => {
    answering({ success: true, result: { response: "probably fine" } });
    expect(await askHostedOnce(SETTINGS, "welfare", TELL, "Hi.", 1000)).toBe("invalid");
    answering({ success: false }, 400);
    expect(await askHostedOnce(SETTINGS, "welfare", TELL, "Hi.", 1000)).toBe("refused");
    answering({ success: false, errors: [{ code: 3036, message: "daily free allocation" }] }, 429);
    expect(await askHostedOnce(SETTINGS, "welfare", TELL, "Hi.", 1000)).toBe("out-of-neurons");
    answering({ success: false }, 401);
    expect(await askHostedOnce(SETTINGS, "welfare", TELL, "Hi.", 1000)).toBe("credentials");
    answering({ success: false }, 503);
    expect(await askHostedOnce(SETTINGS, "welfare", TELL, "Hi.", 1000)).toBe("unavailable");
  });
});
