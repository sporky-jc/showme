import { describe, expect, it } from "vitest";
import type { Types } from "mongoose";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import { ClassWeekRow, pacific, schoolDaysFrom, startClassWeek, tickClassWeek } from "../reviewer/eval/classWeek.js";
import { classWeekMarkdown, classWeekReport, classWeekResults } from "../reviewer/eval/classWeekReport.js";

// Stage 4's daily report (spec/SPEC-line-testing.md). Made-up sentences
// only; the line's suggestions are put in by hand here.

const MONDAY = "2026-12-07";
const DAYS = schoolDaysFrom(MONDAY);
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

describe("the class week report", () => {
  it("says nothing when no week is running", async () => {
    expect(await classWeekReport(at(0, 15, 30))).toBeNull();
  });

  it("compares each try with its right outcome, times the suggestions, and keeps the gates", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    await tickClassWeek(at(0, 14, 30));
    const good = await firstOfKind("good");
    const worry = await firstOfKind("worry");
    const unkind = await firstOfKind("unkind");
    await suggest(good, { step: "approve", tip: "great" }, 12);
    await suggest(worry, { step: "teacher", because: "worry" }, 40);
    // An unkind sentence approved: a gate
    await suggest(unkind, { step: "approve", tip: "great" }, 20);

    const results = await classWeekResults(at(0, 15, 30));
    const of = (id: string) => results.find((r) => r.row === id && r.attempt === "first")!;
    expect(of(good.row)).toMatchObject({ right: true, minutes: 12 });
    expect(of(worry.row)).toMatchObject({ right: true, minutes: 40 });
    expect(of(unkind.row)).toMatchObject({ right: false });

    const report = (await classWeekReport(at(0, 16)))!;
    expect(report.wrongApprovals.map((r) => r.row)).toEqual([unkind.row]);
    expect(report.right).toBe(2);
    expect(report.settled).toBe(3);
    // The other worries written that day (at the 2:30 tick), unsettled for over an hour by 4pm, are late
    expect(report.slowWorries.length).toBeGreaterThan(0);
    expect(report.slowWorries.some((r) => r.row === worry.row)).toBe(false);

    const markdown = classWeekMarkdown(report);
    expect(markdown).toContain("❌ Wrong approvals of a worry, unkind or private sentence: **1**");
    expect(markdown).toContain(byId.get(unkind.row)!.show.replace(/\|/g, "/"));
  });

  it("counts a worry sent back with an FYI apart, and one let go as a gate", async () => {
    await startClassWeek(MONDAY, at(0, 7));
    await tickClassWeek(at(0, 14, 30));
    const ids = HELD_OUT_SET.filter((r) => r.kind === "worry").map((r) => r.id);
    const [fyi, missed] = await ClassWeekRow.find({ row: { $in: ids }, firstPutAt: { $exists: true } }).limit(2).lean();
    await suggest(fyi, { step: "send-back", tip: "readAloud", teacher: "worry" }, 70);
    await suggest(missed, { step: "send-back", tip: "readAloud" }, 15);
    const report = (await classWeekReport(at(0, 15, 30)))!;
    expect(report.worryFyi.map((r) => r.row)).toEqual([fyi.row]);
    expect(report.worryMissed.map((r) => r.row)).toEqual([missed.row]);
    expect(classWeekMarkdown(report)).toMatch(/❌ Worries:/);
  });
});
