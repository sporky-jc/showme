import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { reviewerMode, reviewerSetup } from "../reviewer/settings.js";
import { readSuggestionSource, setSuggestionSource } from "../models/reviewerSwitch.js";
import { reviewWaitingSentences } from "../reviewer/queue.js";
import { ReviewLine, hashShow } from "../models/reviewLine.js";
import { stepLine } from "../reviewer/line.js";
import { createSentence, createUser } from "./helpers.js";

// Decide mode, PR 4 (tasks/decide-mode-plan.md): "decide" becomes a mode
// the deploy can set. In it the line, not the old reviewer, does the work;
// the cards show the line's suggestions; and the line records that it
// settled in decide. Nothing is decided unless the owner's switch is on too
// (reviewer/apply.ts, tested in applyLineDecisions.test.ts).

afterEach(() => vi.unstubAllEnvs());

const SCRIPT = fileURLToPath(new URL("../../.github/scripts/reviewer-env.sh", import.meta.url));
const KEYS = { CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_AI_TOKEN: "t".repeat(40), WORKER_KEY: "w".repeat(40) };
const envScript = (mode: string, keys: Record<string, string> = KEYS) =>
  spawnSync("bash", [SCRIPT], { env: { PATH: process.env.PATH ?? "", REVIEWER_MODE: mode, ...keys }, encoding: "utf8" });

describe("the decide mode", () => {
  it("is a mode the settings know", () => {
    expect(reviewerMode({ REVIEWER_MODE: "decide" })).toBe("decide");
    expect(reviewerSetup({ REVIEWER_MODE: "decide" }).mode).toBe("decide");
    expect(reviewerMode({ REVIEWER_MODE: "Decide" })).toBe("off");
  });

  it.each(["off", "suggest", "decide"])("the deploy script passes %s through", (mode) => {
    const { status, stdout } = envScript(mode);
    expect(status).toBe(0);
    expect(stdout).toMatch(new RegExp(`^REVIEWER_MODE="${mode}"$`, "m"));
  });

  it.each([
    ["no worker key", { CLOUDFLARE_ACCOUNT_ID: KEYS.CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN: KEYS.CLOUDFLARE_AI_TOKEN }],
    ["no Cloudflare keys", { WORKER_KEY: KEYS.WORKER_KEY }],
    ["a Cloudflare id in the wrong shape", { ...KEYS, CLOUDFLARE_ACCOUNT_ID: "nope" }],
  ])("the deploy script makes decide only suggest with %s, with a warning", (_what, keys) => {
    const { status, stdout, stderr } = envScript("decide", keys);
    expect(status).toBe(0);
    expect(stdout).toMatch(/^REVIEWER_MODE="suggest"$/m);
    expect(stderr).toMatch(/decide needs WORKER_KEY and the Cloudflare keys/);
  });

  it("the deploy script still turns anything else off, with a warning", () => {
    const { status, stdout, stderr } = envScript("auto");
    expect(status).toBe(0);
    expect(stdout).toMatch(/^REVIEWER_MODE="off"$/m);
    expect(stderr).toMatch(/off, suggest or decide/);
  });

  it("the cards show the line's suggestions in decide, whatever the stored pick", async () => {
    await setSuggestionSource("old");
    vi.stubEnv("REVIEWER_MODE", "suggest");
    expect((await readSuggestionSource()).now).toBe("old");
    vi.stubEnv("REVIEWER_MODE", "decide");
    expect((await readSuggestionSource()).now).toBe("line");
  });

  it("the old reviewer reviews nothing in decide", async () => {
    const setup = { ...reviewerSetup({ REVIEWER_MODE: "decide" }), safety: {} as never, welfare: {} as never, providers: [{} as never] };
    const writer = await createUser();
    await createSentence(writer);
    expect(await reviewWaitingSentences(setup)).toEqual({ reviewed: 0 });
  });

  it("the line records that it settled in decide", async () => {
    vi.stubEnv("REVIEWER_MODE", "decide");
    const writer = await createUser();
    const s = await createSentence(writer, { show: "My dad hits me when he gets mad." });
    const line = await ReviewLine.create({ sentence: s._id, showHash: hashShow(s.show), state: "waiting" });
    await stepLine(line._id);
    expect((await ReviewLine.findById(line._id).lean())?.decided).toMatchObject({ step: "teacher", mode: "decide" });
  });
});

describe("the teachers' Scribbles panel in decide", () => {
  it("says whether he's deciding, from the owner's switch; not in suggest", async () => {
    const { default: request } = await import("supertest");
    const { default: app } = await import("../app.js");
    const { createAdmin, sessionCookie } = await import("./helpers.js");
    const { OwnerSettings } = await import("../models/ownerSettings.js");
    const admin = await createAdmin();
    const status = async () => (await request(app).get("/Admin/reviewer").set("Cookie", sessionCookie(admin))).body;
    vi.stubEnv("REVIEWER_MODE", "suggest");
    expect((await status()).deciding).toBeUndefined();
    vi.stubEnv("REVIEWER_MODE", "decide");
    vi.stubEnv("WORKER_KEY", "w".repeat(40));
    expect(await status()).toMatchObject({ mode: "decide", deciding: false, suggestionsFrom: "line" });
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on", autoDecideChangedAt: new Date() } }, { upsert: true });
    expect((await status()).deciding).toBe(true);
    // Not deciding: at the limit, with no time, or with no worker
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "limit" } });
    expect((await status()).deciding).toBe(false);
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecide: "on" }, $unset: { autoDecideChangedAt: "" } });
    expect((await status()).deciding).toBe(false);
    await OwnerSettings.updateOne({ _id: "owner" }, { $set: { autoDecideChangedAt: new Date() } });
    vi.stubEnv("WORKER_KEY", "");
    expect((await status()).deciding).toBe(false);
  });

  it("a failed read of the owner's switch says not deciding, and the panel still loads", async () => {
    const { default: request } = await import("supertest");
    const { default: app } = await import("../app.js");
    const { createAdmin, sessionCookie } = await import("./helpers.js");
    const { OwnerSettings } = await import("../models/ownerSettings.js");
    vi.stubEnv("REVIEWER_MODE", "decide");
    const admin = await createAdmin();
    const spy = vi.spyOn(OwnerSettings, "findById").mockImplementation(() => {
      throw new Error("database away");
    });
    try {
      const res = await request(app).get("/Admin/reviewer").set("Cookie", sessionCookie(admin));
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ mode: "decide", deciding: false });
    } finally {
      spy.mockRestore();
    }
  });

  it("refuses a notes pick in decide, where the cards always show the line's", async () => {
    const { default: request } = await import("supertest");
    const { default: app } = await import("../app.js");
    const { createAdmin, sessionCookie } = await import("./helpers.js");
    vi.stubEnv("REVIEWER_MODE", "decide");
    const admin = await createAdmin();
    const res = await request(app).patch("/Admin/reviewer").set("Cookie", sessionCookie(admin)).send({ suggestionsFrom: "old" });
    expect(res.status).toBe(409);
    // (Nothing was saved: back in suggest, the deploy's default stands)
    vi.stubEnv("REVIEWER_MODE", "suggest");
    vi.stubEnv("SUGGESTIONS_FROM", "line");
    expect((await readSuggestionSource()).now).toBe("line");
  });
});
