import { CLAIM_MS, COOL_DOWN, ReviewLine } from "../models/reviewLine.js";
import { LINE_TEST_STUDENT } from "../config/lineTestStudents.js";
import { readReviewerSwitch } from "../models/reviewerSwitch.js";
import { Sentence } from "../models/sentences.js";
import { READERS } from "./decide.js";

// The watch (T13): is the review line stuck? The backend's 10-minute timer
// checks each run and writes one log line (watchLogEntry, below), which
// Google Cloud Monitoring emails the owner about (docs/scribbles-watch-
// alerts.md). The "Scribbles watch" workflow runs the same check by hand
// and keeps a GitHub issue. Counts and minutes only: never a sentence's
// words or who wrote it.
//
//   worker-quiet  sentences wait for the VM's models, and the worker hasn't
//                 asked for work or answered for WORKER_QUIET_MIN minutes
//                 (the worker or the VM is down, or a model won't load)
//   long-wait     a sentence has waited over LONG_WAIT_MIN minutes for an
//                 answer (the line is too slow for the work it has)
//
// The pause on the Teacher page only stops the old reviewer
// (reviewer/queue.ts): the review line runs either way, so the watch
// warns either way. It reports the pause only so a reader knows.

export const WORKER_QUIET_MIN = 30;
export const LONG_WAIT_MIN = 120;
// A writing tie waits for the hosted model by design (6 hours, or 2 days
// when Scribbles decides: decide.ts), so it counts only once it has waited
// this long since it was found, a little past the 6 hours. Still waiting
// then, with Scribbles deciding, means the hosted model isn't answering
// (down, a refused key, no keys) or a limit held it back.
export const TIE_WAIT_MIN = 6 * 60 + 15;

export type WatchProblem = "worker-quiet" | "long-wait";

export interface WatchReport {
  paused: boolean;
  // Waiting for an answer from anyone, and from the VM's models
  waiting: number;
  waitingForWorker: number;
  // How long the oldest has waited, and since the worker last asked for
  // work or answered (null: never)
  oldestWaitMin: number | null;
  workerLastSeenMin: number | null;
  problems: WatchProblem[];
}

const minutesSince = (then: Date | undefined | null, now: Date) =>
  then ? Math.floor((now.getTime() - new Date(then).getTime()) / 60_000) : null;

// The made-up students a line test puts on staging (eval/lineTest.ts):
// hundreds of their sentences wait at once, for hours, by design, so they
// never count as "waited too long". The worker going quiet still counts.
// (LINE_TEST_STUDENT, config/lineTestStudents.ts)

export const watchLine = async (now = new Date()): Promise<WatchReport> => {
  const { paused } = await readReviewerSwitch();
  const needsAnswer = { state: "waiting" as const, "needs.0": { $exists: true } };
  const testSentences = (await Sentence.find({ GID: LINE_TEST_STUDENT }, { _id: 1 }).lean()).map((s) => s._id);
  const [waiting, waitingForWorker, oldest] = await Promise.all([
    ReviewLine.countDocuments(needsAnswer),
    ReviewLine.countDocuments({ ...needsAnswer, "needs.reader": { $in: READERS } }),
    ReviewLine.findOne(
      {
        ...needsAnswer,
        sentence: { $nin: testSentences },
        $nor: [{ needs: { $elemMatch: { reader: "hosted", question: "checklist" } }, writingTieAt: { $gt: new Date(now.getTime() - TIE_WAIT_MIN * 60_000) } }],
      },
      { createdAt: 1 }
    )
      .sort({ createdAt: 1 })
      .lean(),
  ]);

  // The worker was last seen when it last answered, or took a claim (a
  // claim runs CLAIM_MS from when it was taken)
  const [answered] = await ReviewLine.aggregate<{ at: Date }>([
    { $match: { "answers.reader": { $in: READERS } } },
    { $unwind: "$answers" },
    { $match: { "answers.reader": { $in: READERS } } },
    { $group: { _id: null, at: { $max: "$answers.at" } } },
  ]);
  const claimed = await Promise.all(
    READERS.map((reader) =>
      // A version resting after a failed try isn't the worker being seen
      ReviewLine.findOne({ [`claims.${reader}.until`]: { $exists: true }, [`claims.${reader}.worker`]: { $ne: COOL_DOWN } }, { [`claims.${reader}.until`]: 1 })
        .sort({ [`claims.${reader}.until`]: -1 })
        .lean<{ claims?: Record<string, { until: Date }> }>()
    )
  );
  const seen = [
    answered?.at,
    ...claimed.map((line, i) => {
      const until = line?.claims?.[READERS[i]]?.until;
      return until ? new Date(new Date(until).getTime() - CLAIM_MS) : undefined;
    }),
  ].filter((at): at is Date => Boolean(at));
  const lastSeen = seen.length ? new Date(Math.max(...seen.map((at) => at.getTime()))) : null;

  const oldestWaitMin = minutesSince(oldest?.createdAt, now);
  const workerLastSeenMin = minutesSince(lastSeen, now);
  const problems: WatchProblem[] = [];
  if (waitingForWorker > 0 && (workerLastSeenMin === null || workerLastSeenMin > WORKER_QUIET_MIN)) problems.push("worker-quiet");
  if (oldestWaitMin !== null && oldestWaitMin > LONG_WAIT_MIN) problems.push("long-wait");
  return { paused, waiting, waitingForWorker, oldestWaitMin, workerLastSeenMin, problems };
};

const SAYS: Record<WatchProblem, string> = {
  "worker-quiet": `The worker on the VM hasn't asked for work or answered for over ${WORKER_QUIET_MIN} minutes, and sentences are waiting for it. Check it on the VM: \`journalctl -u scribbles-worker -n 30\` and \`sudo docker ps\`.`,
  "long-wait": `A sentence has waited over ${LONG_WAIT_MIN / 60} hours for an answer. The line may be too slow for its work (a line test's made-up sentences don't count).`,
};

const minutes = (n: number | null) => (n === null ? "never" : n < 120 ? `${n} min` : `${Math.round(n / 6) / 10} h`);

// The issue's text (Markdown): counts and minutes only
export const watchMarkdown = (report: WatchReport) =>
  [
    report.problems.length ? "### Scribbles' review line looks stuck" : "### Scribbles' review line is fine",
    "",
    ...report.problems.map((p) => `- ${SAYS[p]}`),
    ...(report.problems.length ? [""] : []),
    `- Old reviewer paused on the Teacher page: ${report.paused ? "yes (the review line runs either way)" : "no"}`,
    `- Waiting for an answer: ${report.waiting} (for the VM's models: ${report.waitingForWorker})`,
    `- Oldest has waited: ${minutes(report.oldestWaitMin)}`,
    `- Worker last seen: ${report.workerLastSeenMin === null ? "never" : `${minutes(report.workerLastSeenMin)} ago`}`,
  ].join("\n");

// The log line the backend's 10-minute timer writes each run (index.ts).
// Google Cloud Monitoring alerts on it (docs/scribbles-watch-alerts.md):
// one alert when `scribblesWatch` is "stuck", and one when no line has
// come for an hour (the timer itself, or the watch, stopped). Counts and
// minutes only.
export const watchLogEntry = (report: WatchReport) => ({
  level: report.problems.length ? ("warn" as const) : ("info" as const),
  message: report.problems.length ? `Scribbles watch: the review line looks stuck (${report.problems.join(", ")})` : "Scribbles watch: the review line is fine",
  fields: {
    scribblesWatch: report.problems.length ? ("stuck" as const) : ("ok" as const),
    problems: report.problems,
    waiting: report.waiting,
    waitingForWorker: report.waitingForWorker,
    oldestWaitMin: report.oldestWaitMin,
    workerLastSeenMin: report.workerLastSeenMin,
  },
});
