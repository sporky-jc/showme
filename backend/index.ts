// Settings come from .env (and .env.local in the emulator). Firebase loads
// them into process.env before this file runs, both when deployed and in the
// emulator, so no library is needed here.
import { onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions/logger";
import mongoose from "mongoose";
import app from "./app.js";
import { connectWithRetry } from "./config/db.js";
import { prepareProfiles } from "./models/profile.js";
import { messageOf } from "./utils/errors.js";
import { RUN_DEADLINE_MS as REVIEW_DEADLINE_MS, reviewWaitingSentences } from "./reviewer/queue.js";
import { keepLine } from "./reviewer/line.js";
import { askHosted, lineTestAccount } from "./reviewer/hosted.js";
import { watchLine, watchLogEntry } from "./reviewer/watch.js";
import { reviewerSetup } from "./reviewer/settings.js";
import { applyLineDecisions } from "./reviewer/apply.js";
import { isFullTick } from "./reviewer/tick.js";
import { tagApprovedSentences } from "./tagger/queue.js";
import { taggerSetup } from "./tagger/settings.js";
import { readOwnerSettings } from "./models/ownerSettings.js";
import { removalsLogLine, runRemovals } from "./controllers/timedRemovals.js";
import { backupTick } from "./backup/nightly.js";

mongoose.set("strictQuery", false);
// Connect to mongodb via mongoose. DATABASE_NAME overrides the database in the
// connection string; set it in .env.local so only the emulator uses the dev DB.
// Requests that arrive before the connection is ready wait for it (mongoose
// holds them for up to 10 seconds), so the function can start serving at once.
const databaseAccess = process.env.DATABASE_ACCESS;
if (databaseAccess) {
  connectWithRetry(() =>
    mongoose.connect(databaseAccess, {
      dbName: process.env.DATABASE_NAME,
      // Give up on one attempt after 10s (default 30s), so a retry comes sooner
      serverSelectionTimeoutMS: 10000,
      // Give up on a question the database leaves unanswered for 20s. (The
      // driver asks most questions twice, so 40s, not a minute and a half.)
      socketTimeoutMS: 20000,
      // Each server's share of the connections the database allows: the 10
      // servers below, and the scheduled jobs, must fit in 500
      maxPoolSize: 20,
    })
  )
    // Then the profiles' email index and roles (models/profile.ts). A failure
    // here is logged and tried again the next time a server starts.
    .then(prepareProfiles)
    .catch((error) => logger.error(`Couldn't prepare the profiles: ${messageOf(error)}`));
} else {
  logger.error("DATABASE_ACCESS is not set; the database is unavailable.");
}

// 2nd generation: one instance serves many requests at once.
export const apiv2 = onRequest(
  {
    region: "us-central1",
    memory: "512MiB",
    // Up to 80 requests share one instance before another one starts.
    concurrency: 80,
    // A spending cap: never run more than 10 instances, whatever the traffic.
    maxInstances: 10,
  },
  app
);

// Every 5 minutes: the review line moves. Every other run (every 10
// minutes, reviewer/tick.ts), first the watch and the sense tagger, and
// after the line, the hosted model and the old reviewer.
//
// Scribbles the reviewer: suggestions for the sentences
// waiting for the teacher (reviewer/queue.ts). It does nothing unless
// REVIEWER_MODE is "suggest" and a provider is set up, and nothing while a
// teacher has paused it from the Teacher page; and nothing it does
// changes what students or the gallery see. In "decide" the review line does
// the work instead, and Scribbles applies its plain decisions only while the
// owner's "Scribbles decides" switch is on too (reviewer/apply.ts). Google's Cloud Scheduler runs
// it (free for up to 3 schedules per billing account).
export const reviewer = onSchedule(
  {
    schedule: "every 5 minutes",
    region: "us-central1",
    // (256 MiB ran out twice in a week on staging, and cost a backup try)
    memory: "512MiB",
    timeoutSeconds: 300,
    // One run at a time (and one request per instance: decide mode applies
    // decisions, tasks/decide-mode-plan.md)
    maxInstances: 1,
    concurrency: 1,
    // A missed run is simply picked up by the next one
    retryCount: 0,
  },
  async (event) => {
    const full = isFullTick(event.scheduleTime);
    // The watch first (reviewer/watch.ts), on its own: one log line each
    // run, which Google Cloud Monitoring alerts on
    // (docs/scribbles-watch-alerts.md). Before anything else, so a failure
    // later in this run can't stop it. Only where the review line runs.
    const lineMode = (mode: string) => mode === "suggest" || mode === "decide";
    if (full && lineMode(reviewerSetup().mode) && process.env.WORKER_KEY) {
      try {
        const { level, message, fields } = watchLogEntry(await watchLine());
        logger[level](message, fields);
      } catch {
        // No line this run: two in a row missing raise the "watch stopped" alert
        logger.warn("Scribbles watch couldn't check the review line");
      }
    }

    const started = Date.now();
    // "Remove" and "Delete my account" that are due (controllers/
    // timedRemovals.ts): on every run, whatever the reviewer's state, for at
    // most 30 seconds of new work. On its own: a fault here never stops the
    // reviewing below, and the reviewing can't stop this.
    try {
      const line = removalsLogLine(await runRemovals());
      if (line) logger[line.level](line.message);
    } catch {
      logger.warn("Removals: the timed step couldn't run");
    }

    // The nightly copy of the database (backup/nightly.ts), only with
    // BACKUP_BUCKET set. After the removals, so what was due is already
    // gone. A copy can take 120 seconds, so a run that tries one (or waits
    // on a slow bucket) leaves the slow steps below (AI models) to the next
    // full run.
    let slowSteps = full;
    if (full) {
      const { long, entry } = await backupTick(event.scheduleTime);
      if (entry) logger[entry.level](entry.message, entry.fields);
      slowSteps = !long;
    }

    // Then the sense tagger (tagger/queue.ts): highlights for approved
    // sentences, from two models that must agree. It runs whether or not
    // Scribbles is on, only while the owner's switch is on (Owner settings
    // on the Teacher page), the Cloudflare keys are set and the
    // senseHighlights feature is on (never in production), and starts no
    // new sentence after 45 seconds. Scribbles gets the rest of its 240.
    const tagger = taggerSetup();
    if (slowSteps && tagger && (await readOwnerSettings()).senseTagger) {
      const { tagged, unreadable, gaveUp, stopped, detail } = await tagApprovedSentences(tagger);
      if (tagged > 0 || stopped) {
        logger.info(
          `Sense tagger saved ${tagged} sentence(s)${unreadable ? `, ${unreadable} with unreadable answers` : ""}${gaveUp ? `, ${gaveUp} given up on after repeated failures` : ""}${stopped ? `, stopped: ${stopped}` : ""}${detail ? ` (Cloudflare: ${detail})` : ""}`
        );
      }
    }

    const setup = reviewerSetup();
    if (setup.mode === "off") return;
    // The review line for the worker on the VM (reviewer/line.ts): only once
    // its key is set (WORKER_KEY), in "suggest" or "decide". No AI, no
    // network.
    if (lineMode(setup.mode) && process.env.WORKER_KEY) {
      const { entered, stepped, settled, failed = 0 } = await keepLine();
      if (failed > 0) {
        // Counts only, with a field a later alert can key on
        logger.warn(`Review line: ${entered} put in line, ${stepped} stepped, ${failed} couldn't be looked at, settled ${JSON.stringify(settled)}`, { reviewLineFailed: failed });
      } else if (entered > 0 || Object.keys(settled).length > 0) {
        logger.info(`Review line: ${entered} put in line, ${stepped} stepped, settled ${JSON.stringify(settled)}`);
      }
      // In "decide", Scribbles applies what the line settled straight after
      // it moves, before the hosted model (reviewer/apply.ts). It checks every
      // switch itself, the owner's and the teachers' pause included, and
      // logs its own counts. A fault here never stops the rest of the run.
      if (setup.mode === "decide") {
        try {
          await applyLineDecisions();
        } catch (error) {
          const kind = error instanceof Error ? error.name : typeof error;
          logger.warn(`Scribbles couldn't apply decisions this run (${kind})`, { scribblesApplyStopped: kind });
        }
      }
      // What the line needs from the hosted model, within its allowance
      // (reviewer/hosted.ts): contact details hidden, worries first
      const { CLOUDFLARE_ACCOUNT_ID: accountId, CLOUDFLARE_AI_TOKEN: token } = process.env;
      if (slowSteps && accountId && token) {
        // The line test's sentences on its own account, on staging only
        // (hosted.ts, lineTestAccount: the test account)
        const testAccount = lineTestAccount();
        const hosted = await askHosted({ accountId, token }, testAccount ? { test: { settings: testAccount, startedAt: started } } : {});
        if (hosted.asked > 0 || hosted.held > 0 || hosted.stopped) {
          logger.info(`Review line, hosted model: ${hosted.asked} asked, ${hosted.saved} answered, ${hosted.held} held back, ${hosted.hidden} contact details hidden${hosted.stopped ? `, stopped: ${hosted.stopped}` : ""}`);
        }
        const onTest = hosted.test;
        if (onTest && (onTest.asked > 0 || onTest.held > 0 || (onTest.stopped && onTest.stopped !== "time"))) {
          logger.info(`Review line, hosted model on the line test's account: ${onTest.asked} asked, ${onTest.saved} answered, ${onTest.held} held back${onTest.stopped ? `, stopped: ${onTest.stopped}` : ""}`);
        }
      }
    }
    // The old reviewer, every other run too, and only in "suggest"
    if (!slowSteps || setup.mode !== "suggest") return;
    // No new review starts after 240 seconds (RUN_DEADLINE_MS), well inside
    // the 300 above
    const { reviewed, stopped } = await reviewWaitingSentences(setup, {
      deadlineMs: Math.max(0, REVIEW_DEADLINE_MS - (Date.now() - started)),
    });
    // Paused from the Teacher page before anything was saved: the reviewer
    // has already said so, in one line
    if (stopped === "paused" && reviewed === 0) return;
    logger.info(`Reviewer saved ${reviewed} suggestion(s)${stopped ? `, stopped early: ${stopped}` : ""}`);
  }
);
