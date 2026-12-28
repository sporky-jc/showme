import { afterAll, afterEach, beforeAll, vi } from "vitest";
import type { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import { logger } from "firebase-functions/logger";
import {
  classesRateLimitStore,
  decisionsRateLimitStore,
  looksRateLimitStore,
  likesRateLimitStore,
  logoutRateLimitStore,
  lookRateLimitStore,
  refresherRateLimitStore,
  setRateLimitStore,
  reviewCountRateLimitStore,
  reviewerSwitchRateLimitStore,
  reviewTipsRateLimitStore,
  sentenceWritesPerDayStore,
  sentenceWritesPerMinuteStore,
  signedInRateLimitStore,
  testLoginRateLimitStore,
  workerRateLimitStore,
} from "../middlewares/rateLimit.js";
import { startDatabase } from "./startDatabase.js";

let mongod: MongoMemoryServer;

// Keep log lines out of the test output. Tests that check what gets logged
// read them from logger.write's calls instead.
vi.spyOn(logger, "write").mockImplementation(() => {});

// Start a throwaway MongoDB and point mongoose at it, just as index.ts
// connects to Atlas in production.
beforeAll(async () => {
  mongod = await startDatabase();
  await mongoose.connect(mongod.getUri());
});

// Wipe every collection between tests so each test starts from an empty
// database and no test depends on what another test left behind.
afterEach(async () => {
  const db = mongoose.connection.db;
  if (!db) throw new Error("Not connected to the test database");
  const collections = await db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  // Likewise the rate limits' request counts
  await classesRateLimitStore.resetAll();
  await likesRateLimitStore.resetAll();
  await lookRateLimitStore.resetAll();
  await refresherRateLimitStore.resetAll();
  await setRateLimitStore.resetAll();
  await sentenceWritesPerMinuteStore.resetAll();
  await sentenceWritesPerDayStore.resetAll();
  await reviewTipsRateLimitStore.resetAll();
  await decisionsRateLimitStore.resetAll();
  await looksRateLimitStore.resetAll();
  await reviewCountRateLimitStore.resetAll();
  await reviewerSwitchRateLimitStore.resetAll();
  await testLoginRateLimitStore.resetAll();
  await workerRateLimitStore.resetAll();
  await signedInRateLimitStore.resetAll();
  await logoutRateLimitStore.resetAll();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});
