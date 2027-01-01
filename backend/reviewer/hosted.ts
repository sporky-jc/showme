// Asks the hosted model what the review line needs from it
// (tasks/scribbles-worker-spec.md, T11, second part): a worry the local
// models split on, or a writing tie between them (decide.ts). Run after the
// line keeper (line.ts), on the same schedule.
//
//   - Worries first. Writing ties may use the day's allowance only down to
//     a part kept back for worries.
//   - A rolling 24 hours, and a limit per child, so one child's edits can't
//     use everyone's (models/hostedUsage.ts).
//   - Contact details are hidden first, ages kept (the owner's choice). If
//     our own check still finds one after hiding, nothing is sent: the
//     sentence waits, and a worry reaches a teacher after an hour.
//   - Out of free Neurons, a refused key, or the hosted model down, slow
//     or busy (no answer, a time-out, a 5xx): the run stops, and only the
//     sentences that need the hosted model wait. An outage is never counted
//     against a sentence; only a reply not in the question's form is.
//
// Its answer is saved in the line like any reader's, and read strictly
// (asks.ts). The decider takes it from there.
import { Sentence } from "../models/sentences.js";
import { ReviewLine, hashShow, recordFailure, saveAnswer, type Question } from "../models/reviewLine.js";
import { hostedAskedSince, kidHash, noteHostedAsk } from "../models/hostedUsage.js";
import { askFor, questionVersion, readAnswer } from "./asks.js";
import { decide } from "./decide.js";
import { decidingNow, factsFor } from "./line.js";
import { CHECKLIST_SCHEMA, REAL_RISK_SCHEMA, WELFARE_SCHEMA } from "./prompt.js";
import { CLOUDFLARE_WELFARE_MODEL, errorDetail, isModelGone, runUrl, statusOf } from "./providers/cloudflare.js";
import { ProviderError, postJson } from "./providers/http.js";
import { HOSTED_TRIES, prepareShow } from "./hostedSend.js";
import { LINE_TEST_STUDENT, isLineTestStudent } from "../config/lineTestStudents.js";

// The hosted model the line asks, and the name its answers are saved under
export const HOSTED_MODEL = CLOUDFLARE_WELFARE_MODEL;

// The line's share of the free allowance over a rolling 24 hours (about 100
// questions a day: providers/cloudflare.ts), the part of it kept for
// worries (3 in 10), and what one child may use. The day's share and a
// child's are settings, HOSTED_PER_DAY (1 to 1,000) and HOSTED_PER_KID (1
// to 100), set per backend at deploy; anything else uses these.
export const HOSTED_PER_DAY = 100;
export const KEPT_FOR_WORRIES = 30;
export const HOSTED_PER_KID = 5;
const setting = (value: string | undefined, max: number, fallback: number) => {
  const n = value && /^\d{1,4}$/.test(value) ? Number(value) : NaN;
  return n >= 1 && n <= max ? n : fallback;
};
export const hostedLimits = (env: Record<string, string | undefined> = process.env) => {
  const perDay = setting(env.HOSTED_PER_DAY, 1000, HOSTED_PER_DAY);
  return { perDay, keptForWorries: Math.round((perDay * KEPT_FOR_WORRIES) / HOSTED_PER_DAY), perKid: setting(env.HOSTED_PER_KID, 100, HOSTED_PER_KID) };
};
// At most this many questions a run (HOSTED_TRIES and prepareShow are in
// hostedSend.ts, which the line reads too)
export const HOSTED_PER_RUN = 10;
export { HOSTED_TRIES, prepareShow };
export const HOSTED_TIMEOUT_MS = 20_000;

export type HostedStop = "allowance" | "out-of-neurons" | "credentials" | "model-gone" | "unavailable";

export interface HostedSettings {
  accountId: string;
  token: string;
}

// The line test's own account (the owner's choice, Dec 7): a made-up line
// test student's sentence is asked there, every other sentence on the main
// account as before, so testing never uses the class week's share.
// Since Dec 13 it's the test account (CLOUDFLARE_TEST_*, staging only:
// tasks/line-test-account-plan.md), no longer the sense tagger's. Its
// 10,000 free Neurons a day are shared with the hurt-split check (about
// 6,500 on the 3rd of each month, when the line test asks nothing, and up
// to about 7,200 when run by hand: don't run both on one UTC day): so at
// most HOSTED_TEST_PER_DAY asks (about 2,700 Neurons).
export const HOSTED_TEST_PER_DAY = 30;
// At most this many test asks a run, after the main account's, and only
// while the scheduled run has used less than half its 300 seconds
export const HOSTED_TEST_PER_RUN = 3;
export const HOSTED_TEST_TIME_MS = 150_000;
const PRODUCTION_DB = "ShowME";
// (Not a deploy setting: the test account's Neurons are counted on that
// number, so it's changed here, with the sum above.)
export const hostedTestLimits = (env: Record<string, string | undefined> = process.env) => {
  const perDay = HOSTED_TEST_PER_DAY;
  return { perDay, keptForWorries: Math.round((perDay * KEPT_FOR_WORRIES) / HOSTED_PER_DAY), perKid: setting(env.HOSTED_PER_KID, 100, HOSTED_PER_KID) };
};
// Only on staging's practice database (set, and not production's: the line
// test's own lock; production never gets the test keys either), with both
// of the test account's settings, never when that account is the main or
// the sense account by another name (their Neurons are someone else's),
// and never on the 3rd of the month (UTC), the monthly hurt check's day
export const lineTestAccount = (env: Record<string, string | undefined> = process.env, now = new Date()): HostedSettings | null => {
  const { DATABASE_NAME: db, CLOUDFLARE_TEST_ACCOUNT_ID: accountId, CLOUDFLARE_TEST_AI_TOKEN: token } = env;
  if (!db || db === PRODUCTION_DB || !accountId || !token || now.getUTCDate() === 3) return null;
  if (accountId === env.CLOUDFLARE_ACCOUNT_ID || accountId === env.CLOUDFLARE_SENSE_ACCOUNT_ID) return null;
  return { accountId, token };
};

type Limits = ReturnType<typeof hostedLimits>;
type TestStop = HostedStop | "time";
interface Asked<Stop> {
  asked: number;
  saved: number;
  held: number;
  hidden: number;
  stopped?: Stop;
}

// The Workers AI request for one question: the same instructions the local
// models get (asks.ts), in Cloudflare's answer form
const requestFor = (question: Question, tell: string, show: string) => {
  const { request } = askFor(question, tell, show);
  return {
    messages: request.messages,
    // (The "is it real?" question has its own answer form: tasks/soften-never-drop-plan.md)
    response_format: { type: "json_schema", json_schema: question === "checklist" ? CHECKLIST_SCHEMA : question === "realRisk" ? REAL_RISK_SCHEMA : WELFARE_SCHEMA },
    temperature: 0,
    max_tokens: question === "checklist" ? 120 : 20,
  };
};

const rawOf = (body: unknown): string | undefined => {
  const envelope = body as { success?: boolean; result?: { response?: unknown } } | null;
  if (!envelope || envelope.success === false || envelope.result === undefined) return undefined;
  const response = envelope.result.response;
  return typeof response === "string" ? response : JSON.stringify(response);
};


// One live ask of the hosted model, about a Show already prepared: its
// answer; "invalid" (a reply not in the question's form) or "refused"
// (another 4xx, for this request alone), each a failed try for the
// sentence; or why the account's run must stop. The hurt-split check
// (scripts/ask-hosted-split.ts) asks through this too, so it sends exactly
// the live request.
export type HostedOnce = { answer: unknown } | "invalid" | "refused" | Exclude<HostedStop, "allowance">;
export const askHostedOnce = async (settings: HostedSettings, question: Question, tell: string, show: string, timeoutMs: number): Promise<HostedOnce> => {
  try {
    const body = await postJson(runUrl(settings.accountId, HOSTED_MODEL), settings.token, requestFor(question, tell, show), AbortSignal.timeout(timeoutMs), {
      statusOf,
      detailOf: errorDetail,
    });
    if (statusOf(body, 200) === 429) return "out-of-neurons";
    const answer = readAnswer(question, rawOf(body));
    return answer === undefined ? "invalid" : { answer };
  } catch (error) {
    const status = error instanceof ProviderError ? error.status : undefined;
    if (status === 429) return "out-of-neurons";
    if (status === 401 || status === 403) return "credentials";
    if (error instanceof ProviderError && isModelGone(status, error.detail)) return "model-gone";
    // Down, slow or busy (no answer, a time-out, a 5xx): an outage, not
    // this sentence's fault
    const answeredBadly = (error instanceof ProviderError && error.invalid) || error instanceof SyntaxError;
    if (!answeredBadly && (status === undefined || status >= 500)) return "unavailable";
    // Refused for this request alone (another 4xx), or a reply not in the
    // form asked for
    return answeredBadly ? "invalid" : "refused";
  }
};

// One account's asks: the main one's (every sentence but the line test's),
// or the line test account's (only its sentences)
const askOn = async (
  waiting: WaitingLine[],
  settings: HostedSettings,
  {
    now,
    timeoutMs,
    limits,
    perRun,
    test,
    deadline,
    deciding,
  }: { now: Date; timeoutMs: number; limits: Limits; perRun: number; test: boolean; deadline?: number; deciding: boolean }
): Promise<Asked<TestStop>> => {
  const done: Asked<TestStop> = { asked: 0, saved: 0, held: 0, hidden: 0 };
  const stop = (stopped: TestStop) => ({ ...done, stopped });
  let used = await hostedAskedSince(now, undefined, test);
  for (const line of waiting) {
    if (done.asked >= perRun) break;
    // The day's allowance used: stop, as below. A writing tie when the
    // day's share for ties is used: skipped, with nothing read
    if (used >= limits.perDay) return stop("allowance");
    if (isTie(line) && used >= limits.perDay - limits.keptForWorries) continue;
    const sentence = await Sentence.findById(line.sentence, { tell: 1, show: 1, GID: 1, approved: 1, toRedo: 1 }).lean();
    if ((line.failedTries?.hosted ?? 0) >= HOSTED_TRIES) continue;
    if (!sentence || sentence.approved || sentence.toRedo || hashShow(sentence.show) !== line.showHash) continue;
    // A line test student's sentence on the test account only, and every
    // other sentence on the main one only (the lines are read apart too)
    if (isLineTestStudent(sentence.GID) !== test) continue;
    // What the decider wants now (an answer may have come in since)
    const step = decide(await factsFor(line as Parameters<typeof factsFor>[0], sentence, { hostedModel: HOSTED_MODEL, now, deciding }));
    if (step.step !== "ask-hosted") continue;
    const about = step.about;
    const question: Question = about === "worry" ? step.question : "checklist";

    if (used >= limits.perDay) return stop("allowance");
    if (deadline !== undefined && Date.now() >= deadline) return stop("time");
    if (about === "writing" && used >= limits.perDay - limits.keptForWorries) continue;
    const kid = kidHash(sentence.GID);
    if ((await hostedAskedSince(now, kid, test)) >= limits.perKid) continue;

    // Contact details hidden; if any is still found, nothing is sent
    const prepared = prepareShow(sentence.show);
    if (prepared === "held") {
      done.held++;
      continue;
    }

    // Noted against the allowance before the request, so an outage or a
    // failed try still counts
    done.asked++;
    used++;
    done.hidden += prepared.marks;
    await noteHostedAsk(now, about, kid, { line: line._id, hidden: prepared.marks, ...(test ? { test: true } : {}) });
    const result = await askHostedOnce(settings, question, sentence.tell, prepared.show, timeoutMs);
    // The account's trouble (an outage is tried again next run)
    if (typeof result === "string" && result !== "invalid" && result !== "refused") return stop(result);
    try {
      if (typeof result === "string") {
        // A failed try for this sentence; the run goes on
        await recordFailure(line._id, "hosted");
        continue;
      }
      const saved = await saveAnswer(
        { line: line._id, showHash: line.showHash, reader: "hosted", question, model: HOSTED_MODEL, questionVersion: questionVersion(question), answer: result.answer },
        now
      );
      if (saved === "saved") done.saved++;
    } catch {
      // The database failed us: the run stops, as it always has, and the
      // sentence is asked again next run
      return stop("unavailable");
    }
  }
  return done;
};

type WaitingLine = Awaited<ReturnType<typeof waitingLines>>[number];
// One account's waiting lines, each read with its own limit, so a line
// test's backlog never pushes a class's sentences out of the main
// account's view (or the other way round)
const waitingLines = async (test: boolean) => {
  const testSentences = (await Sentence.find({ GID: LINE_TEST_STUDENT }, { _id: 1 }).lean()).map((s) => s._id);
  // Worries first, then writing ties, each oldest first and read with its
  // own limit: ties waiting up to 2 days (decide.ts) never push a newer
  // worry out of view
  const read = (question: object) =>
    ReviewLine.find(
      { state: "waiting", needs: { $elemMatch: { reader: "hosted", question } }, sentence: test ? { $in: testSentences } : { $nin: testSentences } },
      { sentence: 1, showHash: 1, needs: 1, answers: 1, failedTries: 1, hurtTries: 1, hurtAskedAt: 1, wordAskedAt: 1, worryRaisedAt: 1, writingTieAt: 1, createdAt: 1 }
    )
      .sort({ createdAt: 1 })
      .limit(200)
      .lean();
  return [...(await read({ $ne: "checklist" })), ...(await read({ $eq: "checklist" }))];
};
const isTie = (line: WaitingLine) => line.needs.some((n) => n.reader === "hosted" && n.question === "checklist");

// The main account's asks first, as before; then, when the line test's own
// account is given, its asks (at most HOSTED_TEST_PER_RUN, and only while
// the run has time). Each account stops on its own: the test account
// running out, refusing its token or down never stops the main asks.
export const askHosted = async (
  settings: HostedSettings,
  {
    now = new Date(),
    timeoutMs = HOSTED_TIMEOUT_MS,
    limits = hostedLimits(),
    test,
    deciding,
  }: { now?: Date; timeoutMs?: number; limits?: Limits; test?: { settings: HostedSettings; limits?: Limits; startedAt?: number }; deciding?: boolean } = {}
): Promise<Asked<HostedStop> & { test?: Asked<TestStop> }> => {
  // Every switch on, read once for the run (line.ts, decidingNow)
  const decidingRun = deciding ?? (await decidingNow());
  const main = (await askOn(await waitingLines(false), settings, { now, timeoutMs, limits, perRun: HOSTED_PER_RUN, test: false, deciding: decidingRun })) as Asked<HostedStop>;
  if (!test) return main;
  // Each test ask starts only while the run has used less than half its time
  const deadline = (test.startedAt ?? Date.now()) + HOSTED_TEST_TIME_MS;
  const onTest = await askOn(await waitingLines(true), test.settings, { now, timeoutMs, limits: test.limits ?? hostedTestLimits(), perRun: HOSTED_TEST_PER_RUN, test: true, deadline, deciding: decidingRun });
  return { ...main, test: onTest };
};
