// The hurt-split check (tasks/stage4-hurt-split-check-plan.md): asks the
// hosted model its live question ("put-down" since
// tasks/stage4-put-down-quiet-signs-plan.md) about made-up put-down reports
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
import { reportMarkdown, runHurtSplit, runSettings } from "../reviewer/eval/hurtSplit.js";
import { HURT_SPLIT_SET } from "../reviewer/eval/hurtSplitSet.js";

const settings = runSettings(process.argv[2], process.env);
if ("refused" in settings) {
  console.error(settings.refused);
  process.exit(1);
}
const { part, accountId, token } = settings;

const report = await runHurtSplit(HURT_SPLIT_SET, part, async (question, tell, show) => {
  const prepared = prepareShow(show);
  return prepared === "held" ? "held" : askHostedOnce({ accountId, token }, question, tell, prepared.show, HOSTED_TIMEOUT_MS);
});
const text = reportMarkdown(report);
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
// A run that couldn't finish is seen as a failed run
if (report.stopped) process.exit(1);
