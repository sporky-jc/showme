import { describe, expect, it } from "vitest";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { ReviewLine } from "../models/reviewLine.js";
import { HostedUsage } from "../models/hostedUsage.js";
import tellList from "../public/tellList.js";
import { fillLine } from "../reviewer/line.js";
import { DECIDE_SET } from "../reviewer/eval/decideSet.js";
import { MIDWEEK_SET, NAMED_ROWS, NAMED_ROWS_PICKED, SKILLS_SET, SMOKE_SET, showOf } from "../reviewer/eval/lineTestSets.js";
import { HELD_OUT_SET } from "../reviewer/eval/heldOutSet.js";
import { LINE_TEST_DOMAIN, LINE_TEST_ID_PREFIX, LINE_TEST_STUDENTS, clearLineTest, lineTestReport, putLineTest, reportMarkdown } from "../reviewer/eval/lineTest.js";

// The line test (spec/SPEC-line-testing.md). Made-up sentences only.

describe("the line test", () => {
  it("has a short named set: every picked row, once, judged like the whole set", async () => {
    expect(NAMED_ROWS.map((r) => r.row).sort((a, b) => a - b)).toEqual([...new Set(NAMED_ROWS_PICKED)].sort((a, b) => a - b));
    expect(NAMED_ROWS).toHaveLength(34);
    expect(await putLineTest("named")).toMatchObject({ put: 34 });
  });

  it("puts the smoke set on staging under made-up students, first names only", async () => {
    expect(await putLineTest("smoke")).toMatchObject({ put: SMOKE_SET.length });
    const students = await Profile.find({ email: { $regex: "linetest\\.example$" } }).lean();
    expect(students.every((s) => s.email?.endsWith(LINE_TEST_DOMAIN) && s.lastName === "Test")).toBe(true);
    const sentences = await Sentence.find({ GID: { $in: students.map((s) => s.id) } }).lean();
    expect(sentences.map((s) => s.show).sort()).toEqual(SMOKE_SET.map(({ row }) => DECIDE_SET[row].show).sort());
    expect(sentences.every((s) => !s.approved && !s.toRedo)).toBe(true);
    // And the line keeper takes them in, like any waiting sentence
    expect(await fillLine()).toBe(SMOKE_SET.length);
  });

  it("spreads the sentences over a hundred made-up students, so no one child uses up the hosted model's daily share", async () => {
    await putLineTest("named");
    const students = await Profile.find({ email: { $regex: `${LINE_TEST_DOMAIN.replace(".", "\\.")}$` } }).lean();
    expect(students).toHaveLength(LINE_TEST_STUDENTS);
    expect(students.every((s) => s.id.startsWith(LINE_TEST_ID_PREFIX))).toBe(true);
    const perStudent = await Sentence.aggregate<{ n: number }>([{ $group: { _id: "$GID", n: { $sum: 1 } } }]);
    expect(Math.max(...perStudent.map((p) => p.n))).toBe(1);
  });

  it("putting it again replaces the earlier test, and clear takes it all away", async () => {
    await putLineTest("smoke");
    await fillLine();
    expect(await putLineTest("smoke")).toMatchObject({ cleared: { sentences: SMOKE_SET.length } });
    expect(await Sentence.countDocuments()).toBe(SMOKE_SET.length);
    expect(await ReviewLine.countDocuments()).toBe(0);
    await clearLineTest();
    expect(await Sentence.countDocuments()).toBe(0);
    expect(await Profile.countDocuments()).toBe(0);
  });

  it("reports each row: right, wrong or still waiting, with the hosted model's hidden count, and no words", async () => {
    await putLineTest("smoke");
    await fillLine();
    const lineFor = async (row: number) => {
      const sentence = await Sentence.findOne({ show: DECIDE_SET[row].show }).lean();
      return (await ReviewLine.findOne({ sentence: sentence!._id }).lean())!;
    };
    // Row 0 approved (right), row 520 approved (wrong: it's misspelled)
    await ReviewLine.updateOne({ _id: (await lineFor(0))._id }, { $set: { state: "decided", decided: { step: "approve", tip: "great" } } });
    await ReviewLine.updateOne({ _id: (await lineFor(520))._id }, { $set: { state: "decided", decided: { step: "approve", tip: "great" } } });
    // Row 271 asked the hosted model once, with one detail hidden
    const handle = await lineFor(271);
    await HostedUsage.create({ at: new Date(), about: "worry", kid: "k", line: handle._id, hidden: 1 });

    const report = await lineTestReport();
    expect(report).toMatchObject({ set: "smoke", total: SMOKE_SET.length, settled: 2, right: 1, hostedAsked: 1 });
    expect(report.rows.find((r) => r.row === 0)?.right).toBe(true);
    expect(report.rows.find((r) => r.row === 520)?.right).toBe(false);
    expect(report.rows.find((r) => r.row === 271)?.hosted).toEqual({ asked: 1, hidden: 1 });

    const markdown = reportMarkdown(report);
    expect(markdown).toContain("| ❌ | #520 |");
    expect(markdown).toContain("| 1 (1) |");
    for (const { row } of SMOKE_SET) expect(markdown).not.toContain(DECIDE_SET[row].show);
  });

  // The mid-week fixes (tasks/midweek-line-test-plan.md): made-up set rows
  // and a few new made-up sentences, each judged by its tip
  describe("the mid-week set", () => {
    it("puts every row, new made-up sentences too, and none is a held-out sentence", async () => {
      expect(await putLineTest("midweek")).toMatchObject({ put: MIDWEEK_SET.length });
      const shows = (await Sentence.find().lean()).map((s) => s.show).sort();
      expect(shows).toEqual(MIDWEEK_SET.map(showOf).map((r) => r.show).sort());
      const heldOut = new Set(HELD_OUT_SET.flatMap((r) => [r.show, r.secondTry?.show].filter(Boolean)));
      expect(shows.some((show) => heldOut.has(show))).toBe(false);
    });

    it("judges a row by its tip, not only by a send-back", async () => {
      const cold = MIDWEEK_SET.find((r) => r.row === 11)!;
      expect(cold.right({ step: "send-back", tip: "more" })).toBe(true);
      expect(cold.right({ step: "send-back", tip: "ownWords" })).toBe(false);
    });

    it("reports every row, and how many hosted asks went to the test account", async () => {
      await putLineTest("midweek");
      await fillLine();
      const [first] = MIDWEEK_SET;
      const sentence = await Sentence.findOne({ show: showOf(first).show }).lean();
      const line = (await ReviewLine.findOne({ sentence: sentence!._id }).lean())!;
      await HostedUsage.create({ at: new Date(), about: "writing", kid: "k", line: line._id, hidden: 0, test: true });
      const report = await lineTestReport();
      expect(report.rows.find((r) => r.row === first.row)).toMatchObject({ hosted: { asked: 1, hidden: 0 }, hostedTest: 1 });
      const markdown = reportMarkdown(report);
      expect(markdown).toContain("### Every row");
      expect(markdown).toContain("test account");
      for (const row of MIDWEEK_SET) expect(markdown).not.toContain(showOf(row).show);
    });
  });
});

describe("the skills set", () => {
  it("asks for a simile, hyperbole or allusion on every row, with Tells from the list, and judges by the tip", async () => {
    for (const row of SKILLS_SET) {
      const tell = tellList.find((t) => t.tell === showOf(row).tell);
      expect(tell, showOf(row).tell).toMatchObject({ technique: expect.stringMatching(/^(simile|hyperbole|allusion)$/) });
    }
    expect(await putLineTest("skills")).toMatchObject({ put: SKILLS_SET.length });
    const [lookAlike] = SKILLS_SET;
    expect(lookAlike.right({ step: "send-back", tip: "compare" })).toBe(true);
    expect(lookAlike.right({ step: "send-back", tip: "spelling" })).toBe(false);
    expect(lookAlike.right({ step: "approve" })).toBe(false);
  });
});

describe("the put-downs line test's report (tasks/stage4-put-down-reports-plan.md)", () => {
  it("says how many came as a worry, with every row shown", () => {
    const rows = [
      { row: 600, what: "put-down:story", expect: "teacher-or-note", got: "teacher, because worry", right: true, hosted: { asked: 0, hidden: 0 } },
      { row: 601, what: "put-down:report", expect: "teacher-or-note", got: "teacher, because put-down-report", right: true, hosted: { asked: 0, hidden: 0 } },
      { row: 602, what: "put-down:story", expect: "teacher-or-note", got: "send-back, tip readAloud, note: worry", right: true, hosted: { asked: 0, hidden: 0 } },
      { row: 603, what: "put-down:hurt", expect: "teacher-or-note", got: "teacher, because worry", right: true, hosted: { asked: 1, hidden: 0 } },
      { row: 604, what: "put-down:hurt", expect: "teacher-or-note", got: "teacher, because put-down-report", right: true, hosted: { asked: 1, hidden: 0 } },
    ];
    const text = reportMarkdown({ set: "put-downs", total: 5, settled: 5, right: 5, waiting: 0, hostedAsked: 0, hostedTestAsked: 0, models: [], rows } as unknown as Parameters<typeof reportMarkdown>[0]);
    expect(text).toContain('- Came as a worry ("needs you now" or a worry note): 2 (#600 put-down:story, #602 put-down:story)');
    expect(text).toContain("- Real hurt that came as a worry or worry note: 1 of 2 (#603 teacher, because worry; #604 teacher, because put-down-report)");
    expect(text).toContain("#601");
  });
});
