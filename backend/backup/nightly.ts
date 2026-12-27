import mongoose, { type mongo } from "mongoose";
import { TICK_MS } from "../reviewer/tick.js";
import { saveCopy } from "./save.js";
import { bucketStore, type KeptCopy, type Store } from "./store.js";

// The nightly copy of the database (tasks/claude-nightly-backup-plan.md),
// part of the 5-minute timer (index.ts). Nothing at all without
// BACKUP_BUCKET. A copy is tried at 10:00 UTC (2 or 3am Pacific), and again
// at 10:40 and 11:20 if there's still none for the night. Once an hour one
// log line says how the backups are (docs/production-alarms.md).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
// All of one try: writing, reading back and keeping. The timer has 300
// seconds, and removals may take 30 before this.
export const SAVE_LIMIT_MS = 120_000;
// The hourly look at the bucket
export const LOOK_LIMIT_MS = 10_000;
export const LATE_AFTER_MS = 26 * HOUR;
// Atlas Free holds about 512 MB, and a copy much over 300 MB may not fit in
// its 120 seconds
export const FULL_MB = 300;

const TRIES = [10 * 60, 10 * 60 + 40, 11 * 60 + 20];
const minuteOfDay = (at: Date) => at.getUTCHours() * 60 + at.getUTCMinutes();
export const isTryTime = (at: Date) => TRIES.some((start) => minuteOfDay(at) >= start && minuteOfDay(at) < start + 10);
const isLookTime = (at: Date) => at.getUTCMinutes() < 10;
// (A run up to half a tick early counts as 10:00's, so its copy does too)
const nightStart = (at: Date) => Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), 10) - TICK_MS / 2;

// Far fewer people or sentences than the fullest copy kept: a wiped
// database still makes a "good" copy, while the real ones age out
const LOST = ["profiles", "sentences"];
export const hasShrunk = (kept: KeptCopy[]) => {
  const [newest] = kept;
  if (!newest) return false;
  return LOST.some((name) => {
    const now = newest.counts[name] ?? 0;
    const most = Math.max(...kept.map(({ counts }) => counts[name] ?? 0));
    return most > 0 && (now === 0 || (most >= 10 && now < most / 2));
  });
};

// What the Free plan counts, over every database it lets us see (staging's
// may share the plan with production's)
const databaseMb = async (client: mongo.MongoClient, db: mongo.Db) => {
  const names = await db
    .admin()
    .listDatabases({ nameOnly: true })
    .then(({ databases }) => databases.map(({ name }) => name).filter((name) => !["admin", "local", "config"].includes(name)))
    .catch(() => [db.databaseName]);
  const sizes = await Promise.all(names.map((name) => client.db(name).stats()));
  return Math.round(sizes.reduce((sum, { dataSize, indexSize }) => sum + dataSize + indexSize, 0) / 1_000_000);
};

const within = async <T>(ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> => {
  const stop = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error("Out of time");
      error.name = "OutOfTime";
      reject(error);
      stop.abort();
    }, ms);
  });
  try {
    return await Promise.race([work(stop.signal), late]);
  } finally {
    clearTimeout(timer);
  }
};

export type BackupState = "ok" | "late" | "failed" | "shrunk";
export type BackupEntry = { level: "info" | "warn"; message: string; fields: { backup: BackupState } & Record<string, unknown> };
// `long`: a copy was tried, or the bucket was slow to answer, so the run may
// not have time for its slow steps
export type BackupTick = { long: boolean; entry?: BackupEntry };
const LONG_MS = 5_000;

const entryOf = (backup: BackupState, fields: Record<string, unknown>): BackupEntry => {
  const bad = backup !== "ok" || fields.databaseFull === true;
  return { level: bad ? "warn" : "info", message: `Backup: ${backup}${fields.databaseFull ? ", and the database is getting full" : ""}`, fields: { backup, ...fields } };
};

type Parts = { store?: () => Promise<Store>; saveLimitMs?: number; lookLimitMs?: number };

// One full run of the timer. Never throws, and logs nothing itself.
export const backupTick = async (scheduleTime: string | undefined, parts: Parts = {}): Promise<BackupTick> => {
  const bucket = process.env.BACKUP_BUCKET;
  // To the nearest run, as tick.ts does: a time a moment early still counts
  const at = new Date(Math.round((Date.parse(scheduleTime ?? "") || Date.now()) / TICK_MS) * TICK_MS);
  if (!bucket || !(isTryTime(at) || isLookTime(at))) return { long: false };
  const { store: openStore = () => bucketStore(bucket), saveLimitMs = SAVE_LIMIT_MS, lookLimitMs = LOOK_LIMIT_MS } = parts;

  const started = Date.now();
  let step = "look";
  let tried = false;
  const isLong = () => tried || Date.now() - started > LONG_MS;
  try {
    const { db } = mongoose.connection;
    if (!db) throw new Error("No database");
    const client = mongoose.connection.getClient();
    const look = await within(lookLimitMs, async () => {
      const store = await openStore();
      return { store, kept: await store.kept() };
    });
    let { kept } = look;
    let saved: { seconds: number; oneMoment: boolean } | undefined;
    if (isTryTime(at) && !(kept[0] && kept[0].at.getTime() >= nightStart(at))) {
      tried = true;
      const { oneMoment, ...after } = await within(saveLimitMs, async (signal) => {
        const { list } = await saveCopy(client, db, look.store, { signal, onStep: (next) => (step = next) });
        step = "look";
        return { oneMoment: list.oneMoment, kept: await look.store.kept() };
      });
      kept = after.kept;
      saved = { seconds: Math.round((Date.now() - started) / 1000), oneMoment };
    } else if (!isLookTime(at)) {
      return { long: isLong() };
    }
    step = "size";
    const mb = await within(lookLimitMs, () => databaseMb(client, db));
    const hours = kept[0] ? Math.round((at.getTime() - kept[0].at.getTime()) / HOUR) : null;
    const late = !kept[0] || at.getTime() - kept[0].at.getTime() > LATE_AFTER_MS;
    return {
      long: isLong(),
      entry: entryOf(late ? "late" : hasShrunk(kept) ? "shrunk" : "ok", {
        copies: kept.length,
        newestHoursOld: hours,
        databaseMb: mb,
        databaseFull: mb > FULL_MB,
        ...saved,
      }),
    };
  } catch (error) {
    const why = error instanceof Error ? error.name : typeof error;
    return { long: isLong(), entry: entryOf("failed", { step, why }) };
  }
};
