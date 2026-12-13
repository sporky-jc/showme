// The hurt-split check (tasks/stage4-hurt-split-check-plan.md): asks the
// hosted model its live question ("put-down" since
// tasks/stage4-put-down-quiet-signs-plan.md) about made-up put-down reports
// (reviewer/eval/hurtSplitSet.ts), as a split would, and writes what came of
// each in the run's summary: row numbers and answers, never a sentence's
// words. Never reads the database.
//
// Run from GitHub: Actions → "Hurt-split check" → Run workflow. On the
// sense Cloudflare account (the default): one part a UTC day ("hurt", then
// "put-down"), at most 40 asks, never on a Sunday (UTC: the weekly tagger
// measure uses that day's Neurons). On the test account (CLOUDFLARE_TEST_*,
// a separate account, shared only with the line test: the owner's choice,
// tasks/stage4-hurt-check-one-run-plan.md): "both" parts in one run, at
// most 80 asks. Each account's keys only reach the step that uses them
// (HURT_SPLIT_ACCOUNT). Never the main account (the AI reviewer's).
import { appendFileSync } from "node:fs";
import { HOSTED_TIMEOUT_MS, askHostedOnce, prepareShow } from "../reviewer/hosted.js";
import { barsPass, reportMarkdown, runHurtSplit, runSettings } from "../reviewer/eval/hurtSplit.js";
import { HURT_SPLIT_SET } from "../reviewer/eval/hurtSplitSet.js";

// The account comes from the workflow step that holds its keys
const settings = runSettings(process.argv[2], process.env, new Date(), process.env.HURT_SPLIT_ACCOUNT ?? "sense");
if ("refused" in settings) {
  console.error(settings.refused);
  process.exit(1);
}
const { part, accountId, token, cap } = settings;

const report = await runHurtSplit(HURT_SPLIT_SET, part, async (question, tell, show) => {
  const prepared = prepareShow(show);
  return prepared === "held" ? "held" : askHostedOnce({ accountId, token }, question, tell, prepared.show, HOSTED_TIMEOUT_MS);
}, cap);
const text = reportMarkdown(report);
console.log(text);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
// A run that couldn't finish, or missed a bar (its "Bars" section says
// which), is seen as a failed run: the monthly run then opens an issue
if (report.stopped || !barsPass(report)) process.exit(1);
