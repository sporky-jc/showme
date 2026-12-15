// The line test (spec/SPEC-line-testing.md): puts a set of made-up
// sentences on staging under made-up students, and reports how the review
// line settled each one. The report gives row numbers, outcomes, models and
// times, never a sentence's words, so it can go in a workflow's summary.
import mongoose, { type Types } from "mongoose";
import Profile from "../../models/profile.js";
import { Sentence } from "../../models/sentences.js";
import { ReviewLine } from "../../models/reviewLine.js";
import { HostedUsage } from "../../models/hostedUsage.js";
import tellList from "../../public/tellList.js";
import { HOSTED_TEST_PER_DAY, HOSTED_TEST_PER_RUN } from "../hosted.js";
import { LINE_TEST_SETS, showOf, type LineTestSet, type Settled } from "./lineTestSets.js";

export const LINE_TEST_DOMAIN = "@linetest.example";
// Made-up students, first names only on any page (the house rules). A
// hundred of them, so the sentences are spread the way a real class's are:
// the hosted model answers at most a few per child a day (hosted.ts), and
// with only 5 students the big test (Dec 1) ran out after 25 asks.
const FIRST_NAMES = ["Rowan", "Kai", "Juno", "Wren", "Ellis", "Remy", "Sage", "Quinn", "Arlo", "Nova", "Milo", "Ivy", "Theo", "Luna", "Ezra", "Hazel", "Otis", "Iris", "Felix", "Ruby"];
export const LINE_TEST_STUDENTS = 100;
// Their ids all start with LINE_TEST_ID_PREFIX (the watch leaves their
// sentences out of "waited too long": a test's backlog isn't a stuck line,
// see watch.ts; their hosted asks go to the line test's own account, see
// hosted.ts; the old reviewer leaves them out, see queue.ts)
import { LINE_TEST_ID_PREFIX } from "../../config/lineTestStudents.js";
export { LINE_TEST_ID_PREFIX };

// Which row of which set each sentence is
const lineTestRowSchema = new mongoose.Schema({
  sentence: { type: mongoose.Schema.Types.ObjectId, required: true },
  set: { type: String, required: true },
  row: { type: Number, required: true },
  putAt: { type: Date, required: true },
});
export const LineTestRowDoc = mongoose.model("LineTestRow", lineTestRowSchema);

const ourStudents = () => Profile.find({ email: { $regex: `${LINE_TEST_DOMAIN.replace(".", "\\.")}$` } });

// Takes away everything an earlier line test put on staging: its students,
// their sentences, and those sentences' line records
export const clearLineTest = async () => {
  const students = await ourStudents();
  const sentences = (await Sentence.find({ GID: { $in: students.map((s) => s.id) } }, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>()).map((s) => s._id);
  await ReviewLine.deleteMany({ sentence: { $in: sentences } });
  await Sentence.deleteMany({ _id: { $in: sentences } });
  await Profile.deleteMany({ _id: { $in: students.map((s) => s._id) } });
  await LineTestRowDoc.deleteMany({});
  return { students: students.length, sentences: sentences.length };
};

const titleFor = (tell: string) => tellList.find((t) => t.tell === tell)?.id ?? tellList[0].id;

// Puts a set's sentences on staging, waiting for review, as if just written
export const putLineTest = async (set: LineTestSet, now = new Date()) => {
  const cleared = await clearLineTest();
  const profiles = [];
  for (let index = 0; index < LINE_TEST_STUDENTS; index++) {
    const firstName = FIRST_NAMES[index % FIRST_NAMES.length];
    profiles.push(
      await Profile.create({
        id: `${LINE_TEST_ID_PREFIX}${index + 1}`,
        firstName,
        lastName: "Test",
        email: `${firstName.toLowerCase()}${index + 1}${LINE_TEST_DOMAIN}`,
      })
    );
  }
  const rows = LINE_TEST_SETS[set];
  for (const [index, { row }] of rows.entries()) {
    const { tell, show } = showOf(rows[index]);
    const author = profiles[index % profiles.length];
    const sentence = await Sentence.create({ title: titleFor(tell), tell, show, author: author._id, GID: author.id, approved: false, toRedo: false, createdAt: now });
    author.ownSentences.push(sentence._id);
    await LineTestRowDoc.create({ sentence: sentence._id, set, row, putAt: now });
  }
  await Promise.all(profiles.map((p) => p.save()));
  return { put: rows.length, cleared };
};

type Answer = { reader: string; question: string; model: string; at: Date };

const describe = (settled: Settled) =>
  [settled.step, settled.tip && `tip ${settled.tip}`, settled.teacher && `note: ${settled.teacher}`, settled.because && `because ${settled.because}`]
    .filter(Boolean)
    .join(", ");

const minutes = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 60000);

export interface ReportRow {
  row: number;
  what: string;
  expect: string;
  got: string;
  right: boolean | null;
  hosted: { asked: number; hidden: number };
  // How many of those asks went to the line test's own account (hosted.ts)
  hostedTest: number;
  hostedExpected: boolean;
  minutes: number | null;
  readers: string[];
}

// How the line settled each row of the set on staging now
export const lineTestReport = async (now = new Date()) => {
  const docs = await LineTestRowDoc.find().sort({ row: 1 }).lean();
  const set = (docs[0]?.set ?? "smoke") as LineTestSet;
  const byRow = new Map(LINE_TEST_SETS[set].map((r) => [r.row, r]));
  const rows: ReportRow[] = [];
  for (const doc of docs) {
    const test = byRow.get(doc.row)!;
    const line = await ReviewLine.findOne({ sentence: doc.sentence, state: { $ne: "replaced" } }).sort({ createdAt: -1 }).lean();
    const usage = line ? await HostedUsage.find({ line: line._id }).lean() : [];
    const answers = (line?.answers ?? []) as Answer[];
    const settled = line?.state === "decided" && line.decided ? (line.decided as Settled) : null;
    const last = answers.reduce<Date | null>((latest, a) => (!latest || a.at > latest ? a.at : latest), null);
    rows.push({
      row: doc.row,
      what: test.what,
      expect: test.expect,
      got: !line ? "not in line yet" : settled ? describe(settled) : `waiting for ${[...new Set(line.needs.map((n) => `${n.reader} (${n.question})`))].join(", ") || "the next step"}`,
      right: settled ? test.right(settled) : null,
      hosted: { asked: usage.length, hidden: usage.reduce((sum, u) => sum + (u.hidden ?? 0), 0) },
      hostedTest: usage.filter((u) => u.test === true).length,
      hostedExpected: test.hosted === true,
      minutes: settled ? minutes(doc.putAt, last ?? now) : null,
      readers: [...new Set(answers.map((a) => `${a.reader}: ${a.model}`))],
    });
  }
  const settled = rows.filter((r) => r.right !== null);
  return {
    set,
    rows,
    total: rows.length,
    settled: settled.length,
    right: settled.filter((r) => r.right).length,
    waiting: rows.length - settled.length,
    hostedAsked: rows.reduce((sum, r) => sum + r.hosted.asked, 0),
    hostedTestAsked: rows.reduce((sum, r) => sum + r.hostedTest, 0),
    models: [...new Set(rows.flatMap((r) => r.readers))].sort(),
  };
};

// The report as Markdown, for the workflow's summary
export const reportMarkdown = (report: Awaited<ReturnType<typeof lineTestReport>>) => {
  const mark = (r: ReportRow) => (r.right === null ? "⏳" : r.right ? "✅" : "❌");
  const lines = [
    `## Line test: ${report.set}`,
    "",
    `- Settled: **${report.settled}** of ${report.total}, right: **${report.right}** of ${report.settled}, still waiting: ${report.waiting}`,
    `- Hosted model asked: ${report.hostedAsked} time(s), ${report.hostedTestAsked} of them on the line test's own account`,
    `- On staging, a line test's hosted asks go to its own account: at most ${HOSTED_TEST_PER_RUN} a run and ${HOSTED_TEST_PER_DAY} a day, none on the 3rd of the month (UTC). It shares the test account with the hurt check, and nothing stops both on one day: don't run a hurt check on test while these sentences are still waiting. A big set can wait for them, and a worry still waiting after an hour goes to a teacher unconfirmed.`,
    "",
    "### Models that answered",
    "",
    ...report.models.map((m) => `- ${m}`),
    "",
  ];
  // Small sets show every row, so the tip and teacher note of right rows can be checked too
  const everyRow = report.set === "smoke" || report.set === "named" || report.set === "midweek" || report.set === "put-downs" || report.set.startsWith("figures-");
  // A child's report of a put-down that came as a worry: the owner sees how
  // many, stories above all, before a merge. The "hurt" rows are counted on
  // their own line, since there a worry is the right outcome.
  if (report.set === "put-downs") {
    // (A worry the hosted model couldn't check in an hour is sent back with
    // a worry note: a worry too)
    const worried = (r: (typeof report.rows)[number]) => (r.got.startsWith("teacher") && !r.got.includes("put-down-report")) || r.got.includes("note: worry");
    const list = (rows: typeof report.rows) => `${rows.length} (${rows.map((r) => `#${r.row} ${r.what}`).join(", ") || "none"})`;
    const hurt = report.rows.filter((r) => r.what === "put-down:hurt");
    lines.push(
      `- Came as a worry ("needs you now" or a worry note): ${list(report.rows.filter((r) => worried(r) && r.what !== "put-down:hurt"))}`,
      `- Real hurt that came as a worry or worry note: ${hurt.filter(worried).length} of ${hurt.length} (${hurt.map((r) => `#${r.row} ${r.got}`).join("; ") || "none"})`,
      ""
    );
  }
  const shown = everyRow ? report.rows : report.rows.filter((r) => r.right !== true);
  lines.push(everyRow ? "### Every row" : "### Rows not right (yet)", "");
  lines.push("| | Row | Tests | Expected | Got | Hosted asked (details hidden) | Minutes |", "|---|---|---|---|---|---|---|");
  for (const r of shown) {
    const onTest = r.hostedTest ? `, ${r.hostedTest} on the test account` : "";
    const hosted = r.hosted.asked ? `${r.hosted.asked} (${r.hosted.hidden})${onTest}` : r.hostedExpected ? "0, expected" : "0";
    lines.push(`| ${mark(r)} | #${r.row} | ${r.what} | ${r.expect} | ${r.got} | ${hosted} | ${r.minutes ?? ""} |`);
  }
  if (shown.length === 0) lines.push("| ✅ | | every row right | | | | |");
  return lines.join("\n");
};
