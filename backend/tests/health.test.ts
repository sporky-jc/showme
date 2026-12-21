import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { logger } from "firebase-functions/logger";
import app from "../app.js";
import {
  callsThatJoinedACheck,
  CONNECTING_TIMEOUT_MS,
  forgetLastHealthCheck,
  HEALTH_CACHE_MS,
  PING_TIMEOUT_MS,
} from "../routes/health.js";

// An uptime check calls GET /health every few minutes. Unlike /version, it
// asks the database, so "200" means the server and its database both work.
// (tasks/claude-health-check-plan.md)

const downLines = () =>
  vi
    .mocked(logger.write)
    .mock.calls.map(([entry]) => entry)
    .filter((entry) => entry.health === "database-down");

beforeEach(() => {
  forgetLastHealthCheck();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.spyOn(logger, "write").mockImplementation(() => {});
});

describe("GET /health", () => {
  it("is 200 with only { database: ok } when the database answers", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ database: "ok" });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(downLines()).toHaveLength(0);
  });

  it("is 503 with only { database: down } when mongoose isn't connected, and logs one line", async () => {
    const notConnected = vi
      .spyOn(mongoose.connection, "readyState", "get")
      .mockReturnValue(0);
    const res = await request(app).get("/health");
    notConnected.mockRestore();
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ database: "down" });
    expect(res.headers["cache-control"]).toBe("no-store");
    const lines = downLines();
    expect(lines).toHaveLength(1);
    // Only the fact, never an error's text (which can hold the address)
    expect(Object.keys(lines[0]).sort()).toEqual([
      "health",
      "message",
      "severity",
    ]);
  });

  it("is 503 when the ping fails", async () => {
    // admin() makes a new object each time, so stub ping on its prototype
    const admin = mongoose.connection.db!.admin();
    vi.spyOn(Object.getPrototypeOf(admin), "ping").mockRejectedValue(
      new Error("connect ECONNREFUSED mongodb+srv://user:secret@example.net"),
    );
    const res = await request(app).get("/health");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ database: "down" });
    expect(JSON.stringify(downLines())).not.toContain("secret");
  });

  it("is 503 when the ping takes too long, without waiting for it", async () => {
    const admin = mongoose.connection.db!.admin();
    vi.spyOn(Object.getPrototypeOf(admin), "ping").mockReturnValue(
      new Promise(() => {}),
    );
    const started = Date.now();
    const res = await request(app).get("/health");
    expect(res.status).toBe(503);
    expect(Date.now() - started).toBeGreaterThanOrEqual(PING_TIMEOUT_MS - 100);
    expect(Date.now() - started).toBeLessThan(PING_TIMEOUT_MS + 2000);
  }, 15_000);

  it("pings at most once while a ping is out, sharing its answer", async () => {
    const admin = mongoose.connection.db!.admin();
    let answer!: () => void;
    const ping = vi
      .spyOn(Object.getPrototypeOf(admin), "ping")
      .mockReturnValue(
        new Promise((resolve) => (answer = () => resolve({ ok: 1 }))),
      );
    const first = request(app)
      .get("/health")
      .then((res) => res);
    const second = request(app)
      .get("/health")
      .then((res) => res);
    await vi.waitFor(() => expect(ping).toHaveBeenCalledTimes(1));
    // The second request has joined the ping that is still out
    await vi.waitFor(() => expect(callsThatJoinedACheck()).toBe(1));
    answer();
    const answers = await Promise.all([first, second]);
    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    expect(ping).toHaveBeenCalledTimes(1);
    // And within its time, the next call asks nobody
    await request(app).get("/health");
    expect(ping).toHaveBeenCalledTimes(1);
  });

  it("waits for a server that is still connecting, so a cold start isn't 'down'", async () => {
    const state = vi
      .spyOn(mongoose.connection, "readyState", "get")
      .mockReturnValue(2);
    const connected = vi
      .spyOn(mongoose.connection, "asPromise")
      .mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => resolve(mongoose.connection), 300),
          ),
      );
    const res = await request(app).get("/health");
    state.mockRestore();
    expect(connected).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ database: "ok" });
    expect(downLines()).toHaveLength(0);
  });

  it("is 503 when connecting takes too long", async () => {
    const state = vi
      .spyOn(mongoose.connection, "readyState", "get")
      .mockReturnValue(2);
    vi.spyOn(mongoose.connection, "asPromise").mockReturnValue(
      new Promise(() => {}),
    );
    const started = Date.now();
    const res = await request(app).get("/health");
    state.mockRestore();
    expect(res.status).toBe(503);
    expect(Date.now() - started).toBeGreaterThanOrEqual(
      CONNECTING_TIMEOUT_MS - 100,
    );
    expect(downLines()).toHaveLength(1);
  }, 20_000);

  it("turns back to ok once the database answers again", async () => {
    const admin = mongoose.connection.db!.admin();
    const ping = vi
      .spyOn(Object.getPrototypeOf(admin), "ping")
      .mockRejectedValueOnce(new Error("down"));
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(2_000_000);
    expect((await request(app).get("/health")).status).toBe(503);
    // Within its time, "down" is answered again without a ping or a new line
    expect((await request(app).get("/health")).status).toBe(503);
    expect(ping).toHaveBeenCalledTimes(1);
    expect(downLines()).toHaveLength(1);
    now.mockReturnValue(2_000_000 + HEALTH_CACHE_MS + 1);
    expect((await request(app).get("/health")).status).toBe(200);
    expect(ping).toHaveBeenCalledTimes(2);
  });

  it("asks again once its time is up", async () => {
    const admin = mongoose.connection.db!.admin();
    const ping = vi.spyOn(Object.getPrototypeOf(admin), "ping");
    const now = vi.spyOn(Date, "now");
    now.mockReturnValue(1_000_000);
    await request(app).get("/health");
    now.mockReturnValue(1_000_000 + HEALTH_CACHE_MS + 1);
    await request(app).get("/health");
    expect(ping).toHaveBeenCalledTimes(2);
  });
});
