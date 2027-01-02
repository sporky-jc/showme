// Scores the decider on the local models' saved answers to the made-up set
// (reviewer/eval/decideScore.ts, tasks/scribbles-worker-spec.md T5), and
// prints the report, with Checkpoint A's numbers. Reads only the answer
// files: no model, no database.
//
//   ANSWERS_DIR=./answers node lib/scripts/score-decider.js
//
// A slow reader's answers can come in parts (answers-second-1.json,
// answers-second-2.json); they're joined back up here.
//
// A reader whose file is missing (its job failed) counts as no answer for
// every sentence, so the report shows what's missing rather than failing.
// A broken file (cut off by a time limit mid-save, or by a download) is
// left out the same way, but the run still ends red after the report, so
// a run with a file left out never counts as a success
// (tasks/score-broken-file-plan.md).
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { questionVersion } from "../reviewer/asks.js";
import { READERS } from "../reviewer/decide.js";
import {
  answersTable,
  formatDecideReport,
  reportOf,
  scoreDecider,
  type AnswerFile,
} from "../reviewer/eval/decideScore.js";
import { formatAllSkillsReport } from "../reviewer/eval/allSkillsReport.js";
import { formatFiveSkillsReport, formatSimilesReport } from "../reviewer/eval/fiveSkillsReport.js";
import { lookReport } from "../reviewer/eval/lookReport.js";
import { formatNewSkillsReport } from "../reviewer/eval/newSkillsReport.js";
import { formatPicksReport } from "../reviewer/eval/picksReport.js";
import { formatSkillJudgeReport } from "../reviewer/eval/skillJudgeReport.js";
import { formatSomeoneElseReport } from "../reviewer/eval/someoneElseReport.js";
import { setFor, setNameOf } from "../reviewer/eval/sets.js";
import { readAnswerFile } from "./answerFile.js";

// SET is which made-up set the answers are for (reviewer/eval/sets.ts)
const chosen = setFor(process.env.SET);
if ("stop" in chosen) {
  console.error(chosen.stop);
  process.exit(1);
}
const rows = chosen.rows;
const dir = process.env.ANSWERS_DIR ?? ".";
const files: AnswerFile[] = [];
const names = existsSync(dir) ? readdirSync(dir) : [];
const leftOut: string[] = [];
const LEFT_OUT = "Its sentences count as not answered.";
for (const reader of READERS) {
  const paths = names
    .filter((name) => new RegExp(`^answers-${reader}(-\\d+)?\\.json$`).test(name))
    .sort()
    .map((name) => join(dir, name));
  if (paths.length === 0) {
    console.warn(`No answers from the ${reader} reader (in ${dir})`);
    continue;
  }
  const parts = paths.flatMap((path) => {
    const read = readAnswerFile(path, readFileSync(path, "utf8"), { cut: LEFT_OUT, wrong: LEFT_OUT });
    if ("file" in read) return [{ path, file: read.file }];
    console.warn(read.stop);
    leftOut.push(read.stop);
    return [];
  });
  if (parts.length === 0) {
    console.warn(`No answers from the ${reader} reader (in ${dir})`);
    continue;
  }
  for (const { path, file } of parts) {
    if (setNameOf(file.setName) !== chosen.name) {
      console.error(`${path} is for the "${setNameOf(file.setName)}" set, not "${chosen.name}".`);
      process.exit(1);
    }
    // Answers to another version of the set can't be matched to its rows,
    // and two models' or versions' answers are never mixed. Rows are only
    // ever added at the end, so answers to a shorter set still fit: the
    // rows added since count as not answered.
    if (file.set > rows.length) {
      console.error(`${path} is for a set of ${file.set} sentences; this one has only ${rows.length}.`);
      process.exit(1);
    }
    if (file.set < rows.length) {
      console.warn(`${path} is for the first ${file.set} sentences: the ${rows.length - file.set} added since have no answers.`);
    }
    if (file.reader !== reader || file.model !== parts[0].file.model || file.digest !== parts[0].file.digest) {
      console.error(`${path} isn't from the same ${reader} model as ${parts[0].path}.`);
      process.exit(1);
    }
  }
  files.push({ ...parts[0].file, answers: parts.flatMap(({ file }) => file.answers) });
}

// The second look has a report of its own, and ends red when it fails
if (chosen.name === "second-look") {
  const { ok, text } = lookReport(rows, files);
  const report = [...leftOut, text].join("\n\n");
  console.log(report);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  process.exit(ok && !leftOut.length ? 0 : 1);
}

const scored = scoreDecider(rows, files);
// The files left out, above the report, so its missing answers have their cause
// Which question the answers are to: a later change to its words isn't in them
const asked = [...new Set(files.filter((file) => file.reader !== "safety").map((file) => file.checklistVersion ?? "not saved"))].join(", ");
const report = [...leftOut, `Checklist question asked: ${asked || "none"}; now: ${questionVersion("checklist")}.`, ...(chosen.name === "all-skills" ? [formatAllSkillsReport(rows, files)] : chosen.name === "five-skills" ? [formatFiveSkillsReport(rows, files)] : chosen.name === "similes" ? [formatSimilesReport(rows, files)] : chosen.name.startsWith("picks") ? [formatPicksReport(rows, files)] : chosen.name.startsWith("skill-judge") || chosen.name.startsWith("hyperbole") || chosen.name.startsWith("allusion") ? [formatSkillJudgeReport(rows, files)] : [chosen.name === "new-skills" ? formatNewSkillsReport(rows, files) : formatDecideReport(reportOf(scored), rows, files), formatSomeoneElseReport(rows, files)])].join("\n\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
// In the log only: every answer, by sentence number
console.log(`\n### Every answer\n\n${answersTable(scored)}`);
if (leftOut.length) process.exit(1);
