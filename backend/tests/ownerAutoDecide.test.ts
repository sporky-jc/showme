import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { OwnerSettings, readAutoDecide } from "../models/ownerSettings.js";
import { ReviewLine } from "../models/reviewLine.js";
import { DECIDE_PER_HOUR } from "../reviewer/apply.js";
import { createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// Decide mode, PR 3 (tasks/decide-mode-plan.md): the "Scribbles decides"
// switch in the Owner settings. Only the owner turns it on or off; each
// change saves its time in the same write. It never makes Scribbles decide
// where the deploy's REVIEWER_MODE isn't "decide": the panel is told which.

const OWNER = "owner@example.com";
const owner = () => createAdmin({ email: OWNER });
const settingsFor = (user: { id: string }) => request(app).get("/Admin/owner").set("Cookie", sessionCookie(user));
const changeFor = (user: { id: string }, body: unknown) =>
  request(app).patch("/Admin/owner").set("Cookie", sessionCookie(user)).send(body as object);

beforeEach(() => vi.stubEnv("OWNER_EMAIL", OWNER));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("the Scribbles decides switch", () => {
  it("is off until the owner turns it on, and says what the deploy says", async () => {
    vi.stubEnv("REVIEWER_MODE", "suggest");
    const res = await settingsFor(await owner());
    expect(res.status).toBe(200);
    expect(res.body.autoDecide).toEqual({ state: "off", deployDecides: false, lastHour: 0, perHour: DECIDE_PER_HOUR });
  });

  it("tells the panel when the deploy says decide", async () => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    expect((await settingsFor(await owner())).body.autoDecide.deployDecides).toBe(true);
  });

  it("the owner turns it on, with its time in the same write, and off again", async () => {
    const me = await owner();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-18T09:41:00Z"));
    const on = await changeFor(me, { autoDecide: "on" });
    expect(on.status).toBe(200);
    expect(on.body.autoDecide).toMatchObject({ state: "on", changedAt: "2026-12-18T09:41:00.000Z" });
    expect(await readAutoDecide()).toEqual({ state: "on", changedAt: new Date("2026-12-18T09:41:00Z") });
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"));
    const off = await changeFor(me, { autoDecide: "off" });
    expect(off.body.autoDecide).toMatchObject({ state: "off", changedAt: "2026-12-18T10:00:00.000Z" });
  });

  it("the owner clears the limit by turning it back on, with a new time", async () => {
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "limit", autoDecideChangedAt: new Date("2026-12-01T09:00:00Z") } }, { upsert: true });
    const me = await owner();
    expect((await settingsFor(me)).body.autoDecide.state).toBe("limit");
    const res = await changeFor(me, { autoDecide: "on" });
    expect(res.body.autoDecide.state).toBe("on");
    expect(new Date(res.body.autoDecide.changedAt).getTime()).toBeGreaterThan(new Date("2026-12-01T09:00:00Z").getTime());
  });

  it("refuses to clear the limit while the last hour is still at it", async () => {
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "limit", autoDecideChangedAt: new Date("2026-12-01T09:00:00Z") } }, { upsert: true });
    const writer = await createUser();
    const s = await createSentence(writer);
    await ReviewLine.insertMany(
      Array.from({ length: DECIDE_PER_HOUR }, (_, i) => ({ sentence: s._id, showHash: `h${i}`, state: "decided", appliedAt: new Date(), appliedBy: "scribbles" }))
    );
    const me = await owner();
    const res = await changeFor(me, { autoDecide: "on" });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/fewer than 60/);
    expect((await readAutoDecide()).state).toBe("limit");
    // Turning it off is always allowed
    expect((await changeFor(me, { autoDecide: "off" })).body.autoDecide.state).toBe("off");
  });

  it("turning it off when it's already off still saves the time", async () => {
    const me = await owner();
    const res = await changeFor(me, { autoDecide: "off" });
    expect(res.body.autoDecide.state).toBe("off");
    expect(res.body.autoDecide.changedAt).toBeDefined();
  });

  it.each([["limit"], ["decide"], [true], [null]])("refuses %j: only on or off can be asked for", async (value) => {
    const res = await changeFor(await owner(), { autoDecide: value });
    expect(res.status).toBe(400);
    expect((await readAutoDecide()).state).toBe("off");
  });

  it("refuses a teacher who isn't the owner", async () => {
    const teacher = await createAdmin({ id: "google-teacher-2", email: "teacher@example.com" });
    expect((await changeFor(teacher, { autoDecide: "on" })).status).toBe(403);
    expect((await readAutoDecide()).state).toBe("off");
  });

  it("counts Scribbles' decisions in the last hour, as the limit does", async () => {
    const writer = await createUser();
    const s = await createSentence(writer);
    const now = Date.now();
    await ReviewLine.insertMany([
      { sentence: s._id, showHash: "a", state: "decided", appliedAt: new Date(now - 10 * 60 * 1000), appliedBy: "scribbles" },
      { sentence: s._id, showHash: "b", state: "decided", appliedAt: new Date(now - 20 * 60 * 1000), appliedBy: "skipped:stale" },
      { sentence: s._id, showHash: "c", state: "decided", appliedAt: new Date(now - 2 * 60 * 60 * 1000), appliedBy: "scribbles" },
    ]);
    expect((await settingsFor(await owner())).body.autoDecide.lastHour).toBe(2);
  });

  it("changing another setting leaves it as it is", async () => {
    const me = await owner();
    await changeFor(me, { autoDecide: "on" });
    const before = await readAutoDecide();
    await changeFor(me, { signUpCeiling: 20 });
    expect(await readAutoDecide()).toEqual(before);
  });
});
