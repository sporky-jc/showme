import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { backupTick, hasShrunk } from "../backup/nightly.js";
import type { KeptCopy } from "../backup/store.js";
import { memoryStore } from "./backupStore.js";
import { createSentence, createUser } from "./helpers.js";

// The nightly copy in the timer: when it's tried, what it says, and that no
// trouble in it gets out
const at = (time: string) => `2026-12-26T${time}:00Z`;
const copy = (hoursBefore: number, from: string, counts: Record<string, number> = { profiles: 1, sentences: 1 }): KeptCopy => ({
  name: `${hoursBefore}`,
  at: new Date(Date.parse(at(from)) - hoursBefore * 3_600_000),
  counts,
});

describe("the nightly copy", () => {
  beforeEach(async () => {
    vi.stubEnv("BACKUP_BUCKET", "a-bucket");
    await createSentence(await createUser());
  });
  afterEach(() => vi.unstubAllEnvs());

  it("does nothing at all without a bucket", async () => {
    vi.stubEnv("BACKUP_BUCKET", "");
    const store = vi.fn();
    expect(await backupTick(at("10:00"), { store })).toEqual({ long: false });
    expect(store).not.toHaveBeenCalled();
  });

  it("saves one at 10:00, and none again that night", async () => {
    const memory = memoryStore(() => new Date(at("10:00")));
    const store = async () => memory.store;
    const first = await backupTick("2026-12-26T09:59:58Z", { store });
    expect(first).toMatchObject({ long: true, entry: { level: "info", message: "Backup: ok", fields: { backup: "ok", copies: 1, newestHoursOld: 0, oneMoment: false, databaseFull: false } } });
    expect(await backupTick(at("10:40"), { store })).toEqual({ long: false });
    expect(await backupTick(at("11:00"), { store })).toMatchObject({ long: false, entry: { fields: { backup: "ok" } } });
    expect(memory.files.size).toBe(1);
  });

  it("a run a minute early counts as that night's", async () => {
    const memory = memoryStore();
    memory.copies.push({ ...copy(0, "09:59"), at: new Date("2026-12-26T09:59:07Z") });
    expect(await backupTick("2026-12-26T10:39:07Z", { store: async () => memory.store })).toEqual({ long: false });
  });

  it("tries three times a night, and yesterday's copy or one made by hand before 10:00 doesn't count", async () => {
    const memory = memoryStore();
    memory.copies.push(copy(1, "10:00"), copy(24, "10:00"));
    memory.store.keep = async () => {
      throw new Error("down");
    };
    const tries = [];
    for (let minute = 0; minute < 24 * 60; minute += 10) {
      const time = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      if ((await backupTick(at(time), { store: async () => memory.store })).long) tries.push(time);
    }
    expect(tries).toEqual(["10:00", "10:40", "11:20"]);
  });

  it("says once an hour when the newest is late or there is none", async () => {
    const memory = memoryStore();
    const tick = (time: string) => backupTick(at(time), { store: async () => memory.store });
    expect(await tick("15:00")).toMatchObject({ entry: { level: "warn", fields: { backup: "late", newestHoursOld: null } } });
    expect(await tick("15:10")).toEqual({ long: false });
    memory.copies.push(copy(27, "15:00"));
    expect(await tick("15:00")).toMatchObject({ entry: { fields: { backup: "late", newestHoursOld: 27 } } });
    memory.copies.push(copy(25, "15:00"));
    expect(await tick("15:00")).toMatchObject({ entry: { level: "info", fields: { backup: "ok" } } });
  });

  it("a fault is one plain line: the step and the kind, never the words", async () => {
    const memory = memoryStore();
    memory.store.keep = async () => {
      throw new Error("mongodb+srv://user:secret@host Brave Otter");
    };
    const result = await backupTick(at("10:00"), { store: async () => memory.store });
    expect(result).toEqual({ long: true, entry: { level: "warn", message: "Backup: failed", fields: { backup: "failed", step: "keep", why: "Error" } } });
    const noLibrary = await backupTick(at("15:00"), { store: () => Promise.reject(new Error("Cannot find package")) });
    expect(noLibrary).toMatchObject({ long: false, entry: { fields: { backup: "failed", step: "look" } } });
  });

  it("one that hangs is stopped, and isn't kept", async () => {
    const memory = memoryStore();
    memory.store.write = () => new PassThrough({ highWaterMark: 1 });
    memory.store.readPending = () => new PassThrough();
    const result = await backupTick(at("10:00"), { store: async () => memory.store, saveLimitMs: 300 });
    expect(result).toMatchObject({ long: true, entry: { fields: { backup: "failed", why: "OutOfTime" } } });
    expect(memory.files.size).toBe(0);
    memory.store.kept = () => new Promise(() => {});
    expect(await backupTick(at("15:00"), { store: async () => memory.store, lookLimitMs: 100 })).toMatchObject({ entry: { fields: { why: "OutOfTime" } } });
  });
});

// A save that would finish well after its time
describe("a slow copy", () => {
  it("is never kept once its time is up", async () => {
    vi.stubEnv("BACKUP_BUCKET", "a-bucket");
    await createUser();
    const memory = memoryStore();
    const { readPending } = memory.store;
    memory.store.readPending = (name) => {
      const slow = new PassThrough();
      setTimeout(() => readPending(name).pipe(slow), 2500);
      return slow;
    };
    expect(await backupTick(at("10:00"), { store: async () => memory.store, saveLimitMs: 2000 })).toMatchObject({ long: true, entry: { fields: { backup: "failed", why: "OutOfTime" } } });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(memory.pending.size).toBe(1);
    expect(memory.files.size).toBe(0);
    vi.unstubAllEnvs();
  }, 30_000);
});

describe("far fewer than before", () => {
  const kept = (...sentences: number[]) => sentences.map((n, i) => copy(i * 24, "10:00", { profiles: 20, sentences: n }));
  it("a wiped or halved database says so for as long as a fuller copy is kept", () => {
    expect(hasShrunk(kept(0, 0, 3))).toBe(true);
    expect(hasShrunk(kept(40, 100))).toBe(true);
    expect(hasShrunk(kept(60, 100))).toBe(false);
    expect(hasShrunk(kept(1, 3))).toBe(false);
    expect(hasShrunk(kept(0, 0))).toBe(false);
    expect(hasShrunk([])).toBe(false);
  });
});
