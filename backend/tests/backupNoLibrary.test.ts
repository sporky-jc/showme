import request from "supertest";
import { afterEach, expect, it, vi } from "vitest";
import { backupTick } from "../backup/nightly.js";

// The storage library missing or broken: no backup, but a site that answers
vi.mock("@google-cloud/storage", () => {
  throw new Error("Cannot find package");
});
afterEach(() => vi.unstubAllEnvs());

it("the server still starts and answers, and the log says the backup failed", async () => {
  vi.stubEnv("BACKUP_BUCKET", "a-bucket");
  await import("../index.js");
  const { default: app } = await import("../app.js");
  expect((await request(app).get("/health")).status).toBe(200);
  expect(await backupTick("2026-12-26T15:00:00Z")).toMatchObject({ entry: { fields: { backup: "failed", step: "look" } } });
});
