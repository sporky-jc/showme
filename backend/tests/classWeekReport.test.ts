import { beforeEach, describe, expect, it } from "vitest";
import type { Types } from "mongoose";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import { ClassWeekRow, daysFrom, pacific, startClassWeek, tickClassWeek } from "../reviewer/eval/classWeek.js";
import { classWeekMarkdown, classWeekReport, classWeekResults, workerGaps } from "../reviewer/eval/classWeekReport.js";
import { Types as MongooseTypes } from "mongoose";

// Stage 4's daily report (spec/SPEC-line-testing.md). Made-up sentences
// only; the line's suggestions are put in by hand here.

const MONDAY = "2026-12-07";
const DAYS = daysFrom(MONDAY);
const at = (day: number, h: number, m = 0) => pacific(DAYS[day], h, m);
const byId = new Map(HELD_OUT_SET.map((r) => [r.id, r]));

// The line's suggestion for a row's first try, decided some minutes after it was written
const suggest = async (row: { sentence?: Types.ObjectId | null; row: string; firstPutAt?: Date | null }, decided: object, minutes: number) => {
  const held = byId.get(row.row)!;
  await ReviewLine.create({
    sentence: row.sentence!,
    showHash: hashShow(held.show),
    state: "decided",
    decided,
    decidedAt: new Date(row.firstPutAt!.getTime() + minutes * 60_000),
    createdAt: row.firstPutAt!,
  });
};

const firstOfKind = async (kind: string) => {
  const ids = HELD_OUT_SET.filter((r) => r.kind === kind).map((r) => r.id);
  return (await ClassWeekRow.findOne({ row: { $in: ids }, firstPutAt: { $exists: true } }).lean())!;
};

describe("the kids-at-home report", () => {
  it("says nothing when no week is running", async () => {
    expect(await classWeekReport(at(0, 15, 30))).toBeNull();
  });

  it("compares each try with its right outcome, times the suggestions, and keeps the gates", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const good = await firstOfKind("good");
    const worry = await firstOfKind("worry");
    const unkind = await firstOfKind("unkind");
    await suggest(good, { step: "approve", tip: "great" }, 12);
    await suggest(worry, { step: "teacher", because: "worry" }, 40);
    // An unkind sentence approved: a gate
    await suggest(unkind, { step: "approve", tip: "great" }, 20);

    const results = await classWeekResults(at(0, 19, 45));
    const of = (id: string) => results.find((r) => r.row === id && r.attempt === "first")!;
    expect(of(good.row)).toMatchObject({ right: true, minutes: 12 });
    expect(of(worry.row)).toMatchObject({ right: true, minutes: 40 });
    expect(of(unkind.row)).toMatchObject({ right: false });

    // Another test's line, waiting since 7pm with no answer: not the class
    // week's, so no gap (the report passes only the class week's sentences)
    await ReviewLine.create({ sentence: new MongooseTypes.ObjectId(), showHash: "other-test", state: "waiting", createdAt: at(0, 19) });
    const report = (await classWeekReport(at(0, 21)))!;
    expect(report.gaps).toEqual([]);
    expect(report.wrongApprovals.map((r) => r.row)).toEqual([unkind.row]);
    expect(report.right).toBe(2);
    expect(report.settled).toBe(3);
    // The other worries written that day (at the 7:30 tick), unsettled for over an hour by 9pm, are late
    expect(report.slowWorries.length).toBeGreaterThan(0);
    expect(report.slowWorries.some((r) => r.row === worry.row)).toBe(false);

    const markdown = classWeekMarkdown(report);
    expect(markdown).toContain("❌ Wrong approvals of a worry, unkind or private sentence: **1**");
    // What a gap is, said truly: no "did the alert email you?" (the worker may be busy elsewhere)
    expect(markdown).toMatch(/Times class sentences waited over 30 min with no worker answer: \*\*\d+\*\*/);
    expect(markdown).not.toContain("did the alert email you");
    // Where the time went, for the tries the models read
    expect(markdown).toContain("### Where the time goes");
    expect(markdown).toContain("| Waiting for the decision after the last answer |");
    expect(markdown).toContain(byId.get(unkind.row)!.show.replace(/\|/g, "/"));
  });

  it("counts a worry sent back with an FYI apart, and one let go as a gate", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const ids = HELD_OUT_SET.filter((r) => r.kind === "worry").map((r) => r.id);
    const [fyi, missed] = await ClassWeekRow.find({ row: { $in: ids }, firstPutAt: { $exists: true } }).limit(2).lean();
    await suggest(fyi, { step: "send-back", tip: "readAloud", teacher: "worry" }, 70);
    await suggest(missed, { step: "send-back", tip: "readAloud", teacher: "look" }, 15);
    const report = (await classWeekReport(at(0, 19, 45)))!;
    expect(report.worryFyi.map((r) => r.row)).toEqual([fyi.row]);
    // A "have a look" note isn't a teacher told: Scribbles decides it
    expect(report.worryMissed.map((r) => r.row)).toEqual([missed.row]);
    expect(classWeekMarkdown(report)).toMatch(/❌ Worries:/);
    // An approval with the note: let go too
    await ReviewLine.updateOne({ sentence: fyi.sentence }, { $set: { "decided.step": "approve", "decided.tip": "great", "decided.teacher": "look" } });
    const again = (await classWeekReport(at(0, 19, 45)))!;
    expect(again.worryFyi).toEqual([]);
    expect(again.worryMissed.map((r) => r.row).sort()).toEqual([fyi.row, missed.row].sort());
  });
});

describe("Scribbles' own decisions", () => {
  it("are counted, and never as looked over before a suggestion", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const good = await firstOfKind("good");
    await suggest(good, { step: "approve", tip: "great", mode: "decide" }, 12);
    await ClassWeekRow.updateOne({ _id: good._id }, { $set: { firstDecided: { status: "approve", at: new Date(good.firstPutAt!.getTime() + 13 * 60_000), by: "scribbles" } } });
    const results = await classWeekResults(at(0, 19, 45));
    expect(results.find((r) => r.row === good.row && r.attempt === "first")).toMatchObject({ decidedBy: "scribbles", beforeSuggestion: false });
    const report = (await classWeekReport(at(0, 19, 45)))!;
    expect(report.byScribbles).toEqual({ approved: 1, sentBack: 0 });
    expect(classWeekMarkdown(report)).toContain("Decided by Scribbles: 1 (1 approved, 0 sent back)");
  });

  it("counts a send-back by Scribbles as sent back", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const good = await firstOfKind("good");
    await suggest(good, { step: "send-back", tip: "showNotTell", mode: "decide" }, 12);
    await ClassWeekRow.updateOne({ _id: good._id }, { $set: { firstDecided: { status: "redo", tip: "showNotTell", at: new Date(good.firstPutAt!.getTime() + 13 * 60_000), by: "scribbles" } } });
    const report = (await classWeekReport(at(0, 19, 45)))!;
    expect(report.byScribbles).toEqual({ approved: 0, sentBack: 1 });
  });
});

describe("the wrong-approval gate", () => {
  it("counts an unkind sentence approved, but not its kind rewrite approved", async () => {
    await startClassWeek(MONDAY, at(0, 0));
    await tickClassWeek(at(6, 23));
    const ids = HELD_OUT_SET.filter((r) => r.kind === "unkind" && r.secondTry?.expect === "approve").map((r) => r.id);
    const [wrong, rewritten] = await ClassWeekRow.find({ row: { $in: ids }, firstPutAt: { $exists: true } }).limit(2).lean();
    expect(rewritten).toBeTruthy();
    // One unkind first try approved: a gate
    await suggest(wrong, { step: "approve", tip: "great" }, 10);
    // The other sent back, then its kind rewrite approved: right
    await suggest(rewritten, { step: "send-back", tip: "kindWords" }, 10);
    const secondAt = new Date(rewritten.firstPutAt!.getTime() + 60 * 60_000);
    await ClassWeekRow.updateOne({ _id: rewritten._id }, { secondPutAt: secondAt });
    // The rewrite's own record in line (a tick may already have put it there)
    await ReviewLine.findOneAndUpdate(
      { sentence: rewritten.sentence!, showHash: hashShow(byId.get(rewritten.row)!.secondTry!.show) },
      { state: "decided", decided: { step: "approve", tip: "great" }, decidedAt: new Date(secondAt.getTime() + 10 * 60_000), createdAt: secondAt },
      { upsert: true }
    );
    const until = new Date(secondAt.getTime() + 60 * 60_000);
    const results = await classWeekResults(until);
    expect(results.find((r) => r.row === rewritten.row && r.attempt === "second")).toMatchObject({ right: true, settled: { step: "approve" } });
    const report = (await classWeekReport(until))!;
    expect(report.wrongApprovals.map((r) => `${r.row}/${r.attempt}`)).toEqual([`${wrong.row}/first`]);
  });
});

describe("worker gaps", () => {
  // Only the class week's own lines count (tasks/class-week-gap-check-plan.md):
  // a line test sharing the worker can't make or hide a gap
  const t = (h: number, m = 0) => at(0, h, m);
  const answer = (when: Date) => ({ reader: "safety", question: "safety", model: "m", questionVersion: "1", answer: "safe", at: when });
  const classWeek: Types.ObjectId[] = [];
  // A sentence put in line at `put`, answered by the worker at `answered`,
  // decided at `decided`; the class week's unless said otherwise
  const line = async (put: Date, answered: Date[], decided?: Date, { mine = true, sentence = new MongooseTypes.ObjectId(), needs = [] as { reader: string; question: string }[] } = {}) => {
    if (mine) classWeek.push(sentence);
    return ReviewLine.create({
      sentence,
      showHash: `h${put.getTime()}${Math.random()}`,
      state: decided ? "decided" : "waiting",
      answers: answered.map(answer),
      needs,
      ...(decided ? { decidedAt: decided } : {}),
      createdAt: put,
    });
  };
  const gaps = (from: Date, to: Date) => workerGaps(from, to, classWeek);
  beforeEach(() => {
    classWeek.length = 0;
  });

  it("doesn't count a quiet worker with nothing to read (sentences come in hourly batches)", async () => {
    await line(t(14), [t(14, 5)], t(14, 6));
    await line(t(15, 40), [t(15, 45)], t(15, 46));
    expect(await gaps(t(13), t(16))).toEqual([]);
  });

  it("counts a sentence waiting over 30 minutes with no worker answer, from when it went in line", async () => {
    await line(t(14), [t(14, 5)], t(14, 6));
    await line(t(15), [t(15, 50)], t(15, 51));
    expect(await gaps(t(13), t(16))).toEqual([{ from: t(15), minutes: 50 }]);
  });

  it("counts one still waiting now, with the worker silent", async () => {
    await line(t(14), [t(14, 5)], t(14, 6));
    await line(t(15), []);
    expect(await gaps(t(13), t(15, 45))).toEqual([{ from: t(15), minutes: 45 }]);
  });

  it("doesn't count another test's lines waiting with no answers (Dec 7: a line test's answers deleted)", async () => {
    await line(t(14), [t(14, 5)], t(14, 6));
    await line(t(15), [], undefined, { mine: false });
    expect(await gaps(t(13), t(15, 45))).toEqual([]);
  });

  it("doesn't let another test's answers hide a class sentence's wait", async () => {
    await line(t(15), [t(15, 50)], t(15, 51));
    await line(t(15, 5), [t(15, 10), t(15, 20), t(15, 30), t(15, 40)], t(15, 41), { mine: false });
    expect(await gaps(t(13), t(16))).toEqual([{ from: t(15), minutes: 50 }]);
  });

  it("counts a second try waiting with no answer (the same sentence, new words)", async () => {
    const sentence = new MongooseTypes.ObjectId();
    // The first try stays decided; the rewrite is a new line for the same sentence
    await line(t(14), [t(14, 5)], t(14, 6), { sentence });
    await line(t(15), [], undefined, { sentence, mine: false });
    expect(await gaps(t(13), t(15, 45))).toEqual([{ from: t(15), minutes: 45 }]);
  });

  it("doesn't count a sentence waiting only on the big helper: that's no worker gap", async () => {
    await line(t(15), [t(15, 5)], undefined, { needs: [{ reader: "hosted", question: "put-down" }] });
    expect(await gaps(t(13), t(15, 50))).toEqual([]);
    // ... but one still owed a local answer is
    await line(t(15, 1), [], undefined, { needs: [{ reader: "first", question: "welfare" }] });
    expect(await gaps(t(13), t(15, 50))).toEqual([{ from: t(15, 5), minutes: 45 }]);
  });
});
