// The soften check (tasks/soften-never-drop-plan.md, PR A): asks the big
// helper "is it real?" about every row the planned soften step could reach
// (reviewer/eval/softenCheck.ts), on the test Cloudflare account, one part a
// UTC day, and writes what came of each in the run's summary: row numbers
// and answers, never a sentence's words. Never reads a database.
//
//   ANSWERS_DIR=answers npx tsx scripts/ask-hosted-soften.ts <part>
//
// ANSWERS_DIR holds a live Score-the-decider run's answer files (the
// local models' answers, to see which rows reach the step and what a
// "not real" would lead to). Run from GitHub: Actions → "Soften check".
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { READERS } from "../reviewer/decide.js";
import { HOSTED_TIMEOUT_MS, askHostedOnce, prepareShow } from "../reviewer/hosted.js";
import type { AnswerFile } from "../reviewer/eval/decideScore.js";
import { DECIDE_SET } from "../reviewer/eval/decideSet.js";
import { SOFTEN_PART_SIZE, barsPassSoften, rowsToAsk, runSoftenCheck, softenReport } from "../reviewer/eval/softenCheck.js";

const fail = (why: string): never => {
  console.error(why);
  process.exit(1);
};

const { CLOUDFLARE_TEST_ACCOUNT_ID: accountId, CLOUDFLARE_TEST_AI_TOKEN: token, ANSWERS_DIR: dir = "answers" } = process.env;
if (!accountId || !token) fail("Set CLOUDFLARE_TEST_ACCOUNT_ID and CLOUDFLARE_TEST_AI_TOKEN for the test account.");
if (new Date().getUTCDate() === 3) fail("Not on the 3rd of the month (UTC): the monthly hurt check uses the test account that day.");

// The local models' answers, joined from their parts; every reader's, all
// for this set, or nothing is asked
const names = existsSync(dir) ? readdirSync(dir) : [];
const files: AnswerFile[] = READERS.map((reader) => {
  const parts = names
    .filter((name) => new RegExp(`^answers-${reader}(-\\d+)?\\.json$`).test(name))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as AnswerFile);
  if (parts.length === 0) return fail(`No answers from the ${reader} reader in ${dir}.`);
  if (parts.some((file) => file.set !== DECIDE_SET.length)) return fail(`The ${reader} answers are for another version of the set: use a live run of this one.`);
  return { ...parts[0], answers: parts.flatMap((file) => file.answers) };
});

const parts = Math.ceil(rowsToAsk(DECIDE_SET, files).length / SOFTEN_PART_SIZE);
const part = Number(process.argv[2]);
if (!Number.isInteger(part) || part < 1 || part > parts) fail(`Say which part: 1 to ${parts}.`);

const report = await runSoftenCheck(DECIDE_SET, files, part, async (question, tell, show) => {
  const prepared = prepareShow(show);
  return prepared === "held" ? "held" : askHostedOnce({ accountId: accountId!, token: token! }, question, tell, prepared.show, HOSTED_TIMEOUT_MS);
});
const text = `${softenReport(report)}\n\nThis was part ${part} of ${parts}.`;
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
if (!barsPassSoften(report)) process.exit(1);
