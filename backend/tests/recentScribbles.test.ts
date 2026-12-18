import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { saveDecision } from "../models/sentenceWrites.js";
import { RECENT_DECISIONS } from "../controllers/routes.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";
import { REMOVED_KID_ID } from "../models/removedKid.js";
import { asReviewed, createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// Decide mode, PR 5 (tasks/decide-mode-plan.md): teachers see which recent
// decisions Scribbles made, can ask for his alone (GET /Admin/decisions
// ?by=scribbles) with their own 50, and can go back further ("Show older",
// ?before=<decidedAt>_<id>), so every one of his decisions can be undone.

const decisions = (who: { id: string }, query = "") =>
  request(app).get(`/Admin/decisions${query}`).set("Cookie", sessionCookie(who));

let n = 0;
const decided = async (writer: { _id: never; id: string }, by: "teacher" | "scribbles", at: Date) => {
  n++;
  const s = await createSentence(writer, { show: `Sentence ${n} sparkled.`, title: `day-${n}` });
  await saveDecision({ _id: s._id, createdAt: s.createdAt, show: s.show }, "approve", null, by, { now: at });
  return s;
};

describe("GET /Admin/decisions and who decided", () => {
  it("says who decided each one, and when", async () => {
    const admin = await createAdmin();
    const writer = (await createUser()) as never;
    const at = new Date("2026-12-18T10:00:00Z");
    await decided(writer, "scribbles", at);
    await decided(writer, "teacher", new Date(at.getTime() + 1000));
    const res = await decisions(admin);
    expect(res.status).toBe(200);
    expect(res.body.map((d: { decidedBy?: string }) => d.decidedBy)).toEqual(["teacher", "scribbles"]);
    expect(res.body[1].decidedAt).toBe(at.toISOString());
  });

  it("an older decision with no decider shows none (a teacher's)", async () => {
    const admin = await createAdmin();
    const writer = await createUser();
    await createSentence(writer, { approved: true });
    const res = await decisions(admin);
    expect(res.body[0].decidedBy).toBeUndefined();
  });

  it("?by=scribbles lists only his, newest first, with their own 50", async () => {
    const admin = await createAdmin();
    const writer = (await createUser()) as never;
    const start = Date.parse("2026-12-18T10:00:00Z");
    for (let i = 0; i < RECENT_DECISIONS + 3; i++) await decided(writer, "scribbles", new Date(start + i * 1000));
    // Newer teachers' decisions, which would fill an unfiltered list
    for (let i = 0; i < RECENT_DECISIONS; i++) await decided(writer, "teacher", new Date(start + 100_000 + i * 1000));
    const res = await decisions(admin, "?by=scribbles");
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(RECENT_DECISIONS);
    expect(res.body.every((d: { decidedBy: string }) => d.decidedBy === "scribbles")).toBe(true);
    expect(res.body[0].decidedAt).toBe(new Date(start + (RECENT_DECISIONS + 2) * 1000).toISOString());
  });

  it("Show older reaches every one of his, ties at a page's edge included", async () => {
    const admin = await createAdmin();
    const writer = (await createUser()) as never;
    const same = new Date("2026-12-18T10:00:00Z");
    // More than a page, all decided in the same second
    const made = [];
    for (let i = 0; i < RECENT_DECISIONS + 5; i++) made.push(await decided(writer, "scribbles", same));
    const first = (await decisions(admin, "?by=scribbles")).body as { _id: string; decidedAt: string }[];
    expect(first).toHaveLength(RECENT_DECISIONS);
    const last = first.at(-1)!;
    const second = (await decisions(admin, `?by=scribbles&before=${encodeURIComponent(`${last.decidedAt}_${last._id}`)}`)).body as { _id: string }[];
    expect(second).toHaveLength(5);
    const seen = new Set([...first, ...second].map((d) => d._id));
    expect(seen.size).toBe(RECENT_DECISIONS + 5);
    expect([...seen].sort()).toEqual(made.map((s) => String(s._id)).sort());
  });

  it.each([
    ["?by=teacher"],
    ["?by=everyone"],
    ["?by=scribbles&by=scribbles"],
    ["?by[$ne]=x"],
    ["?before=yesterday"],
    ["?by=scribbles&before=2026-12-18T10:00:00.000Z_nope"],
    // (the right shape, but no such day)
    [`?by=scribbles&before=${encodeURIComponent(`2026-13-45T10:00:00.000Z_${"a".repeat(24)}`)}`],
    [`?by=scribbles&before=${encodeURIComponent(`2026-02-30T10:00:00.000Z_${"a".repeat(24)}`)}`],
    // (paging is only for his list)
    [`?before=${encodeURIComponent(`2026-12-18T10:00:00.000Z_${"a".repeat(24)}`)}`],
  ])(
    "refuses %s",
    async (query) => {
      const admin = await createAdmin();
      expect((await decisions(admin, query)).status).toBe(400);
    }
  );

  it("keeps the test admin to test accounts, with the filter too", async () => {
    const tester = await createAdmin({ id: `${TEST_ACCOUNT_PREFIX}admin`, email: "tester@example.com" });
    const real = (await createUser()) as never;
    const testKid = (await createUser({ id: `${TEST_ACCOUNT_PREFIX}kid`, email: "testkid@example.com" })) as never;
    await decided(real, "scribbles", new Date());
    const mine = await decided(testKid, "scribbles", new Date());
    const res = await decisions(tester, "?by=scribbles");
    expect(res.body.map((d: { _id: string }) => d._id)).toEqual([String(mine._id)]);
  });

  it("a real admin sees no test kid's, nor the removed kids' stand-in, with the filter", async () => {
    const admin = await createAdmin();
    const real = (await createUser()) as never;
    const testKid = (await createUser({ id: `${TEST_ACCOUNT_PREFIX}kid2`, email: "testkid2@example.com" })) as never;
    const shown = await decided(real, "scribbles", new Date());
    await decided(testKid, "scribbles", new Date());
    const gone = await decided(real, "scribbles", new Date());
    await Sentence.updateOne({ _id: gone._id }, { $set: { GID: REMOVED_KID_ID } });
    const res = await decisions(admin, "?by=scribbles");
    expect(res.body.map((d: { _id: string }) => d._id)).toEqual([String(shown._id)]);
  });

  it("an undo still answers with the whole list", async () => {
    const admin = await createAdmin();
    const writer = (await createUser()) as never;
    const s = await decided(writer, "scribbles", new Date());
    const stored = await Sentence.findById(s._id).lean();
    const res = await request(app)
      .patch("/Admin/undo")
      .set("Cookie", sessionCookie(admin))
      .send({ status: "approve", sentence: asReviewed({ _id: s._id, createdAt: stored!.createdAt }) });
    expect(res.status).toBe(201);
    expect(Array.isArray(res.body.decisions)).toBe(true);
    // (without the one just taken back)
    expect(res.body.decisions.map((d: { _id: string }) => d._id)).not.toContain(String(s._id));
  });
});
