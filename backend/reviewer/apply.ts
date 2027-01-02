// Scribbles decides (tasks/decide-mode-plan.md, PR 2; the spec's T16): in
// "decide" mode, the review line's plain decisions are applied as a
// teacher's click would be. A plain approve goes to the gallery, and a
// plain send-back goes back to the kid with its tip. Everything that tells a
// teacher (a "teacher" step, or an approve or send-back with a `teacher`
// field) waits for a teacher, exactly as today. One note is Scribbles' to
// apply: "look", a worry the hosted model cleared (reviewer/decide.ts), and
// the sentence is marked for the teacher's "have a look" list as it's
// written (teacherMark, models/sentences.ts).
//
// Only versions settled while every switch was on are applied, by two rules:
//   1. the line saved the mode it settled in (`decided.mode`): only
//      "decide" counts, so nothing settled in "suggest" ever is;
//   2. each switch keeps the time it last changed, written with the change
//      (the Owner switch's autoDecideChangedAt; the teachers' pause's
//      pausedAt and resumedAt): a version must have settled at least
//      MARGIN_MS after all of them.
// And right before each write, every switch must still be on, and the
// version at most FRESH_MS old. A switch that can't be read counts as off.
//
// Logs counts only: never words, names or ids of kids.
import type { Types } from "mongoose";
import { logger } from "firebase-functions/logger";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { Sentence } from "../models/sentences.js";
import { readAutoDecide, stopAutoDecideAtLimit } from "../models/ownerSettings.js";
import { readReviewerSwitch } from "../models/reviewerSwitch.js";
import { mayAutoDecide } from "../models/decisionGuards.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { TEST_SENTENCES } from "../config/testAccounts.js";
import { LINE_TEST_STUDENT } from "../config/lineTestStudents.js";
import { misspelledWords } from "./spelling.js";
import { onlyLacksCapital } from "./noticedTips.js";
import { teacherOnly } from "./rules.js";
import { rulesNow } from "./secondLook.js";
import { MAX_SEND_BACKS, mayGoBackAgain } from "./sendBacks.js";
import { reviewerMode } from "./settings.js";
import { TIP_IDS, type TipId } from "./tips.js";

// At most this many decisions a run, and in any hour (counted from the
// line's own claims, skipped ones too, so the count errs high)
export const DECIDE_PER_RUN = 50;
export const DECIDE_PER_HOUR = 60;
// A version older than this is a teacher's, whatever else holds: a last
// backstop, three scheduled runs
export const FRESH_MS = 15 * 60 * 1000;
// "After a switch changed" means at least this long after: so a slow write,
// or two servers' clocks a little apart, can't let a version in
export const MARGIN_MS = 1000;
const HOUR = 60 * 60 * 1000;

type Stop = "mode" | "owner" | "paused" | "limit";
export type ApplyResult = { approved: number; sentBack: number; skipped: Record<string, number>; stopped?: Stop };

// Whether every switch is on now, and since when (the latest change of any)
export const switchesNow = async (env: NodeJS.ProcessEnv): Promise<{ on: true; since: Date } | { on: false; stop: Stop }> => {
  if (reviewerMode(env) !== "decide") return { on: false, stop: "mode" };
  let owner;
  try {
    owner = await readAutoDecide();
  } catch {
    return { on: false, stop: "owner" };
  }
  // On with no time it was turned on: nothing can be shown to have settled after it
  if (owner.state !== "on" || !owner.changedAt) return { on: false, stop: "owner" };
  let pause;
  try {
    pause = await readReviewerSwitch();
  } catch {
    return { on: false, stop: "paused" };
  }
  if (pause.paused) return { on: false, stop: "paused" };
  const times = [owner.changedAt, pause.pausedAt, pause.resumedAt].filter((t): t is Date => t instanceof Date);
  return { on: true, since: new Date(Math.max(...times.map((t) => t.getTime()))) };
};

const TIPS = new Set<string>(TIP_IDS);
const isTestWriter = (GID: string | undefined) => !GID || TEST_SENTENCES.test(GID) || LINE_TEST_STUDENT.test(GID);

type Version = { _id: Types.ObjectId; sentence: Types.ObjectId; showHash: string; decidedAt: Date; decided: { step: string; tip?: string; teacher?: string | null; check?: string | null } };
type Stored = {
  _id: Types.ObjectId;
  GID?: string;
  author?: Types.ObjectId;
  tell: string;
  show: string;
  createdAt?: Date;
  approved?: boolean;
  toRedo?: boolean;
  redoCount?: number;
  teacherMark?: { kind: string };
  undoneHashes?: string[];
};

export const applyLineDecisions = async ({ now = new Date(), env = process.env } = {}): Promise<ApplyResult> => {
  const result: ApplyResult = { approved: 0, sentBack: 0, skipped: {} };
  const skip = async (version: Version, why: string) => {
    result.skipped[why] = (result.skipped[why] ?? 0) + 1;
    await ReviewLine.updateOne({ _id: version._id }, { $set: { appliedBy: `skipped:${why}` } });
  };
  const done = (stopped?: Stop) => {
    if (stopped) result.stopped = stopped;
    const skipped = Object.entries(result.skipped).map(([why, n]) => `${n} ${why}`).join(", ");
    if (result.approved || result.sentBack || skipped) {
      logger.info(`Scribbles decided: ${result.approved} approved, ${result.sentBack} sent back${skipped ? `, skipped ${skipped}` : ""}${stopped ? `, stopped: ${stopped}` : ""}`);
    }
    return result;
  };

  let switches = await switchesNow(env);
  if (!switches.on) return done(switches.stop);

  // Marks a version Scribbles will never decide without claiming it (a test
  // kid, a sentence that's gone, a tip that isn't real), so it doesn't
  // count towards the hour, and the next run doesn't pick it again: a line
  // test's many versions can't fill every run's places
  const setAside = async (version: Version, why: string) => {
    result.skipped[why] = (result.skipped[why] ?? 0) + 1;
    await ReviewLine.updateOne({ _id: version._id, appliedAt: { $exists: false } }, { $set: { appliedBy: `skipped:${why}` } });
  };

  let usedThisHour = await ReviewLine.countDocuments({ appliedAt: { $gte: new Date(now.getTime() - HOUR) } });
  // Checked right before each claim, so only a version that would go past it
  // stops Scribbles. A failed write stops the run all the same (the error
  // goes up, after the counts are logged).
  const atLimit = async () => {
    if (usedThisHour < DECIDE_PER_HOUR) return false;
    let changed;
    try {
      // (Its time is when it's written, not when the run started: so it's
      // never earlier than an "on" the owner pressed during the run)
      changed = await stopAutoDecideAtLimit(new Date());
    } catch (error) {
      done("limit");
      throw error;
    }
    if (changed) {
      logger.warn(`Scribbles stopped deciding: ${usedThisHour} decisions in the last hour (the most is ${DECIDE_PER_HOUR})`, { scribblesDecideLimit: true });
    }
    return true;
  };

  const after = (since: Date) => new Date(Math.max(since.getTime() + MARGIN_MS, now.getTime() - FRESH_MS));
  const versions = await ReviewLine.find(
    {
      state: "decided",
      "decided.step": { $in: ["approve", "send-back"] },
      // No note, or only "have a look" (a worry the hosted model cleared)
      "decided.teacher": { $in: [null, "look"] },
      "decided.mode": "decide",
      appliedAt: { $exists: false },
      appliedBy: { $exists: false },
      decidedAt: { $gte: after(switches.since) },
    },
    { sentence: 1, showHash: 1, decidedAt: 1, decided: 1 }
  )
    .sort({ decidedAt: 1 })
    .limit(DECIDE_PER_RUN)
    .lean<Version[]>();

  for (const version of versions) {
    // Every switch again, and the version still settled after them all.
    // Outside the try: a limit that can't be written stops the run.
    switches = await switchesNow(env);
    if (!switches.on) return done(switches.stop);
    if (version.decidedAt.getTime() < after(switches.since).getTime()) continue;
    let sentence: Stored | null;
    try {
      const { tip } = version.decided;
      if (!tip || !TIPS.has(tip)) {
        await setAside(version, "tip");
        continue;
      }
      sentence = await Sentence.findById(version.sentence)
        .select("GID author tell show createdAt approved toRedo +redoCount +undoneHashes +teacherMark")
        .lean<Stored>();
      // Test accounts and the line test's students: set aside before the
      // claim, so they never use up the hour
      if (!sentence) {
        await setAside(version, "gone");
        continue;
      }
      if (isTestWriter(sentence.GID)) {
        await setAside(version, "test");
        continue;
      }
      // A second look whose mark no longer counts: a teacher's
      if (teacherOnly(await rulesNow(sentence))) {
        await setAside(version, "second-look");
        continue;
      }
    } catch (error) {
      logger.warn(`Scribbles couldn't read version ${String(version._id)} (${error instanceof Error ? error.name : typeof error})`, { scribblesApplyFailed: String(version._id) });
      continue;
    }
    // Outside the try: a limit that can't be written stops the run
    if (await atLimit()) return done("limit");
    try {
      const { step, tip, teacher } = version.decided as { step: string; tip: string; teacher?: string | null };

      // The claim: only the run that wins it goes on, and it's never cleared
      const { modifiedCount } = await ReviewLine.updateOne(
        // (Still settled as it was read: a worry that came late makes it a teacher's)
        { _id: version._id, appliedAt: { $exists: false }, state: "decided", "decided.step": step, decidedAt: version.decidedAt },
        { $set: { appliedAt: now, appliedBy: "scribbles" } }
      );
      if (modifiedCount === 0) continue;
      usedThisHour++;

      if (sentence.approved || sentence.toRedo || hashShow(sentence.show) !== version.showHash) {
        await skip(version, "stale");
        continue;
      }
      if (sentence.undoneHashes?.includes(version.showHash)) {
        await skip(version, "undone");
        continue;
      }
      // Words that worried before the kid changed them: a teacher looks
      // (reviewer/worryMark.ts)
      if (sentence.teacherMark?.kind === "worry") {
        await skip(version, "worry-mark");
        continue;
      }
      // Sent back twice already: a miss about the writing goes back once more,
      // with bigger help (stuck, models/sentences.ts); the rest is a teacher's
      const stuck = step === "send-back" && (sentence.redoCount ?? 0) >= MAX_SEND_BACKS;
      if (stuck && !mayGoBackAgain(version.decided, misspelledWords(sentence.show).some((word) => !onlyLacksCapital(word)))) {
        await skip(version, "send-back-limit");
        continue;
      }
      if (!(await mayAutoDecide({ author: sentence.author, GID: sentence.GID }))) {
        await skip(version, "writer");
        continue;
      }
      // Right before the write: every switch once more
      const last = await switchesNow(env);
      if (!last.on || version.decidedAt.getTime() < after(last.since).getTime()) {
        await skip(version, "switched-off");
        if (!last.on) return done(last.stop);
        continue;
      }

      // One write that matches only a waiting sentence with these words, by
      // this writer, whose words no teacher took back and with no worry
      // mark (one set by an edit in between): so a teacher's click,
      // a kid's edit, a removal or an undo in between wins
      const saved = await saveDecision(
        { _id: sentence._id, createdAt: sentence.createdAt, show: sentence.show },
        step === "approve" ? "approve" : "redo",
        step === "approve" ? null : (tip as TipId),
        "scribbles",
        {
          only: { author: sentence.author, GID: sentence.GID, undoneHashes: { $ne: version.showHash }, "teacherMark.kind": { $ne: "worry" } },
          now,
          // Marked for the teacher's "have a look" list in the same write
          look: teacher === "look",
          stuck,
          onRecordError: (error) => logger.warn(`Could not record Scribbles' decision (${error instanceof Error ? error.name : typeof error})`),
        }
      );
      if (!saved) {
        await skip(version, "stale");
        continue;
      }
      if (step === "approve") result.approved++;
      else result.sentBack++;
    } catch (error) {
      // One version that can't be applied doesn't stop the others. Its id
      // and the kind of error only: a message could quote the words. It
      // stays claimed, if it was, so it's never tried again.
      const kind = error instanceof Error ? error.name : typeof error;
      logger.warn(`Scribbles couldn't apply version ${String(version._id)} (${kind})`, { scribblesApplyFailed: String(version._id), error: kind });
    }
  }
  return done();
};
