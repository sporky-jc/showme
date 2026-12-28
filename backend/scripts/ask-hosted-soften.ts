// The soften check (tasks/soften-never-drop-plan.md, PR A): asks the big
// helper "is it real?" about every row the planned soften step could reach
// (reviewer/eval/softenCheck.ts), on the test Cloudflare account, one part a
// UTC day, and writes what came of each in the run's summary: row numbers
// and answers, never a sentence's words. Never reads a database.
//
//   ANSWERS_DIR=answers node lib/scripts/ask-hosted-soften.js <part> [--check]
//
// With --check, it only checks the part and the answers (no keys, nothing
// asked), so a wrong input fails before the step that uses a day's turn.
// A missing answer in any part stops every part, part 1 too: every part
// must use one run, so a run with a gap can't finish.
// ANSWERS_DIR holds a live Score-the-decider run's answer files (the
// local models' answers, to see which rows reach the step and what a
// "not real" would lead to). Run from GitHub: Actions → "Soften check".
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { READERS } from "../reviewer/decide.js";
import { HOSTED_TIMEOUT_MS, askHostedOnce, prepareShow } from "../reviewer/hosted.js";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import { DECIDE_SET } from "../reviewer/eval/decideSet.js";
import { setNameOf } from "../reviewer/eval/sets.js";
import { barsPassSoften, cantFinish, runSoftenCheck, softenParts, softenReport, softenSplit, unknownVersions, wrongModels } from "../reviewer/eval/softenCheck.js";
import { readAnswerFile } from "./answerFile.js";

const fail = (why: string): never => {
  console.error(why);
  process.exit(1);
};

// The files in a run this takes were read whole by that run's own score
// step (score-decider.ts ends a run red if it left one out), so a broken
// one most likely broke in this run's download. One written wrong never
// comes whole, and every part must use one run, so the parts start over
const NEXT = {
  cut: "Start the soften check again with the same Score-the-decider run: the file most likely broke on the way here.",
  wrong: "This run's answers can't be used. Use another Score-the-decider run, and start again from part 1.",
};

const checkOnly = process.argv.includes("--check");
const { CLOUDFLARE_TEST_ACCOUNT_ID: accountId, CLOUDFLARE_TEST_AI_TOKEN: token, ANSWERS_DIR: dir = "answers" } = process.env;
if (!checkOnly && (!accountId || !token)) fail("Set CLOUDFLARE_TEST_ACCOUNT_ID and CLOUDFLARE_TEST_AI_TOKEN for the test account.");
if (new Date().getUTCDate() === 3) fail("Not on the 3rd of the month (UTC): the monthly hurt check uses the test account that day.");

// The local models' answers, joined from their parts: every reader's, for
// this set, each reader's parts from one model, or nothing is asked
const names = existsSync(dir) ? readdirSync(dir) : [];
const files: AnswerFile[] = READERS.map((reader) => {
  const parts = names
    .filter((name) => new RegExp(`^answers-${reader}(-\\d+)?\\.json$`).test(name))
    .sort()
    .map((name) => {
      const read = readAnswerFile(name, readFileSync(join(dir, name), "utf8"), NEXT);
      return "stop" in read ? fail(read.stop) : read.file;
    });
  if (parts.length === 0) return fail(`No answers from the ${reader} reader in ${dir}.`);
  if (parts.some((file) => setNameOf(file.setName) !== "decider" || file.set !== DECIDE_SET.length)) return fail(`The ${reader} answers are for another version of the set: use a live run of this one.`);
  if (parts.some((file) => file.reader !== reader || file.model !== parts[0].model || file.digest !== parts[0].digest)) {
    return fail(`The ${reader} answers' parts aren't all from one model.`);
  }
  return { ...parts[0], answers: parts.flatMap((file) => file.answers) };
});

// Only the models Scribbles runs: answers from others test the wrong thing
const wrong = wrongModels(files);
if (wrong.length) {
  const which = wrong.map(({ reader, found, wanted }) => `the ${reader} reader's are from ${JSON.stringify(found.slice(0, 60))}, not ${wanted}`).join("; ");
  fail(`Answers from models Scribbles doesn't run: ${which}. Use a Score-the-decider run with the default models.`);
}

// Only known versions: with "unknown", parts from two versions pass as one
const unknown = unknownVersions(files);
if (unknown.length) {
  const which = unknown.map(({ reader, found }) => `the ${reader} reader (${typeof found === "string" ? JSON.stringify(found.slice(0, 20)) : "none"})`).join(", ");
  fail(`The exact model version isn't known for ${which}. Use a Score-the-decider run where every model's version was found.`);
}

const all = softenParts(DECIDE_SET, files);
const part = Number(process.argv[2]);
if (!Number.isInteger(part) || part < 1 || part > all.length) fail(`Say which part: 1 to ${all.length}.`);
// A missing answer in any part: this run can't finish, so stop now
const stop = cantFinish(DECIDE_SET, files, part);
if (stop) fail(stop);
const readers = files.map((f) => `${f.reader} \`${f.model}\` (${f.digest.slice(0, 12)})`).join(", ");
if (checkOnly) {
  console.log(`Part ${part} of ${all.length}: ${all[part - 1].length} rows to ask. Answers from: ${readers}.`);
  process.exit(0);
}

const report = await runSoftenCheck(DECIDE_SET, files, part, async (question, tell, show) => {
  const prepared = prepareShow(show);
  return prepared === "held" ? "held" : askHostedOnce({ accountId: accountId!, token: token! }, question, tell, prepared.show, HOSTED_TIMEOUT_MS);
});
const fixedParts = softenSplit(DECIDE_SET, files).fixed.length;
const text = `${softenReport(report)}\n\nThis was part ${part} of ${all.length} (parts 1 to ${fixedParts} are the same for every run; the rest are the rows this run's answers add). Answers from: ${readers}.`;
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
if (!barsPassSoften(report)) process.exit(1);
