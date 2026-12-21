import type { Request, Response } from "express";
import mongoose from "mongoose";
import { logger } from "firebase-functions/logger";

// GET /health, for an uptime check (tasks/claude-health-check-plan.md).
// Unlike /version, it asks the database, so 200 means the server and its
// database both work, and 503 means the database isn't answering.
//
// It answers only { database: "ok" | "down" }: no version, no counts, no
// error text (an error can hold the database's address). Each server pings
// at most once every HEALTH_CACHE_MS; calls in between get the last answer,
// and calls during a ping share it, so calling it often can't make the
// database work harder. That's why it needs no rate limit.

export const PING_TIMEOUT_MS = 3_000;
// A server that has just started is still connecting: it may take this long
// in all, so a cold start isn't mistaken for the database being down
export const CONNECTING_TIMEOUT_MS = 8_000;
export const HEALTH_CACHE_MS = 10_000;

let last: { at: number; ok: boolean } | undefined;
let pending: Promise<boolean> | undefined;

// For tests: start with no remembered answer
export const forgetLastHealthCheck = () => {
  last = undefined;
  pending = undefined;
  joined = 0;
};

// Connected (1): ping. Connecting (2): wait for it, then ping. Anything
// else (not connected, between tries, closing): down at once. Never waits
// for mongoose's own hold on requests. Any error is "down", never a 500.
const databaseAnswers = async () => {
  const state = mongoose.connection.readyState;
  if (state !== 1 && state !== 2) return false;
  let timer: NodeJS.Timeout | undefined;
  const tooSlow = new Promise<boolean>((resolve) => {
    timer = setTimeout(
      () => resolve(false),
      state === 1 ? PING_TIMEOUT_MS : CONNECTING_TIMEOUT_MS,
    );
  });
  const ping = async () => {
    if (state === 2) await mongoose.connection.asPromise();
    const db = mongoose.connection.db;
    if (!db) return false;
    await db.admin().ping();
    return true;
  };
  try {
    return await Promise.race([ping(), tooSlow]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

// For tests: how many calls joined a check that was already out
let joined = 0;
export const callsThatJoinedACheck = () => joined;

const check = async () => {
  if (last && Date.now() - last.at < HEALTH_CACHE_MS) return last.ok;
  if (pending) {
    joined++;
    return pending;
  }
  const mine = databaseAnswers().then((ok) => {
    last = { at: Date.now(), ok };
    // One line per real check, for an alarm to key on; never the error.
    // A logger fault must not change the answer.
    if (!ok) {
      try {
        logger.write({
          severity: "WARNING",
          message: "The database isn't answering",
          health: "database-down",
        });
      } catch {
        // nothing to do
      }
    }
    return ok;
  });
  pending = mine;
  // Only this check clears its own place (forgetLastHealthCheck may have
  // started a newer one meanwhile)
  void mine.finally(() => {
    if (pending === mine) pending = undefined;
  });
  return mine;
};

export const health = async (_req: Request, res: Response) => {
  const ok = await check();
  res.status(ok ? 200 : 503).json({ database: ok ? "ok" : "down" });
};
