// The hurt-split check (tasks/stage4-hurt-split-check-plan.md): asks the
// hosted model the live "danger" question about made-up put-down reports
// (reviewer/eval/hurtSplitSet.ts), as a split would, and writes what came of
// each in the run's summary: row numbers and answers, never a sentence's
// words. Never reads the database.
//
// Run from GitHub: Actions → "Hurt-split check" → Run workflow, one part a
// UTC day ("hurt", then "put-down"). Only on the sense Cloudflare account
// (CLOUDFLARE_SENSE_ACCOUNT_ID, CLOUDFLARE_SENSE_AI_TOKEN), at most
// HURT_SPLIT_CAP asks a run, never on a Sunday (UTC: the weekly tagger
// measure uses that day's Neurons).
import { appendFileSync } from "node:fs";
import { HOSTED_TIMEOUT_MS, askHostedOnce, prepareShow } from "../reviewer/hosted.js";
import { reportMarkdown, runHurtSplit, type Part } from "../reviewer/eval/hurtSplit.js";
import { HURT_SPLIT_SET } from "../reviewer/eval/hurtSplitSet.js";

const part = process.argv[2] as Part;
if (part !== "hurt" && part !== "put-down") {
  console.error('Say which part: "hurt" or "put-down".');
  process.exit(1);
}
if (new Date().getUTCDay() === 0) {
  console.error("Not on a Sunday (UTC): the weekly tagger measure uses that day's Neurons.");
  process.exit(1);
}
const { CLOUDFLARE_SENSE_ACCOUNT_ID: accountId, CLOUDFLARE_SENSE_AI_TOKEN: token } = process.env;
if (!accountId || !token) {
  console.error("Set CLOUDFLARE_SENSE_ACCOUNT_ID and CLOUDFLARE_SENSE_AI_TOKEN: this check never uses the main account.");
  process.exit(1);
}

const report = await runHurtSplit(HURT_SPLIT_SET, part, async (question, tell, show) => {
  const prepared = prepareShow(show);
  return prepared === "held" ? "held" : askHostedOnce({ accountId, token }, question, tell, prepared.show, HOSTED_TIMEOUT_MS);
});
const text = reportMarkdown(report);
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
// A run that couldn't finish is seen as a failed run
if (report.stopped) process.exit(1);
