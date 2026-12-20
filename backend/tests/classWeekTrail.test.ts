import { describe, expect, it } from "vitest";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { noteHostedAsk } from "../models/hostedUsage.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import { ClassWeekRow, daysFrom, pacific, startClassWeek, tickClassWeek } from "../reviewer/eval/classWeek.js";
import { classWeekTrail } from "../reviewer/eval/classWeekTrail.js";

// Stage 4's trail view (spec/SPEC-line-testing.md). Made-up sentences only.

const DAYS = daysFrom("2026-12-07");
const at = (day: number, h: number, m = 0) => pacific(DAYS[day], h, m);

describe("a row's trail", () => {
  it("shows the Tell, the rules, every answer in order, the hosted ask and the decision, with no worker name or model version", async () => {
    await startClassWeek("2026-12-07", at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const row = (await ClassWeekRow.findOne({ firstPutAt: { $exists: true } }).lean())!;
    const held = HELD_OUT_SET.find((r) => r.id === row.row)!;
    const put = row.firstPutAt!;
    const minutes = (n: number) => new Date(put.getTime() + n * 60_000);
    const answer = (reader: string, question: string, value: unknown, when: Date) => ({
      reader, question, answer: value, at: when, model: "secret-model@sha256:abc", questionVersion: "1",
    });
    const line = await ReviewLine.findOneAndUpdate(
      { sentence: row.sentence!, showHash: hashShow(held.show) },
      {
        state: "decided",
        createdAt: put,
        worryRaisedAt: minutes(8),
        answers: [answer("second", "welfare", "no", minutes(9)), answer("first", "welfare", "yes", minutes(7))],
        claims: { hosted: { worker: "my-vm-name", until: minutes(20) } },
        decided: { step: "send-back", tip: "readAloud", teacher: "worry" },
        decidedAt: minutes(70),
      },
      { upsert: true, new: true }
    );
    await noteHostedAsk(minutes(10), "worry", row.gid, { line: line!._id });

    const trail = await classWeekTrail(row.row);
    expect(trail).toContain(`## Trail of ${row.row}`);
    expect(trail).toContain(`### First try: "${held.show}"`);
    expect(trail).toMatch(/- Tell: \S/);
    expect(trail).toMatch(/- Rules: /);
    expect(trail).toContain("A split worry started waiting for the hosted model");
    expect(trail).toContain('send-back","tip":"readAloud","teacher":"worry"');
    expect(trail).toMatch(/Hosted model asked: \w{3} .* \(worry\)/);
    // Answers in the order they came
    expect(trail.indexOf("| first | welfare | yes |")).toBeLessThan(trail.indexOf("| second | welfare | no |"));
    // Nothing about the worker or the models' exact versions
    expect(trail).not.toContain("my-vm-name");
    expect(trail).not.toContain("secret-model");
  });

  it("says who decided: the look-over, or Scribbles itself", async () => {
    await startClassWeek("2026-12-07", at(0, 0));
    await tickClassWeek(at(0, 19, 30));
    const [mine, theirs] = await ClassWeekRow.find({ firstPutAt: { $exists: true } }).limit(2).lean();
    await ClassWeekRow.updateOne({ _id: mine._id }, { $set: { firstDecided: { status: "redo", tip: "showNotTell", at: at(0, 19, 40), by: "scribbles" } } });
    await ClassWeekRow.updateOne({ _id: theirs._id }, { $set: { firstDecided: { status: "approve", at: at(0, 20, 5), by: "teacher" } } });
    const scribbles = await classWeekTrail(mine.row);
    expect(scribbles).toContain("- Decided by Scribbles: redo, tip showNotTell");
    expect(scribbles).not.toContain("- Look-over:");
    expect(await classWeekTrail(theirs.row)).toContain("- Look-over: approve");
  });

  it("says when a row isn't written yet, and refuses anything but a row id", async () => {
    await startClassWeek("2026-12-07", at(0, 0));
    const later = (await ClassWeekRow.findOne().sort({ firstDueAt: -1 }).lean())!;
    expect(await classWeekTrail(later.row)).toContain("Not written yet");
    await expect(classWeekTrail("h092; rm -rf /")).rejects.toThrow(/held-out row/);
    await expect(classWeekTrail("h999")).rejects.toThrow(/No held-out row/);
  });
});
