import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../app.js";
import { SETS } from "../contract/api.js";
import { SET_WRITES_PER_MINUTE } from "../middlewares/rateLimit.js";
import Profile from "../models/profile.js";
import { createUser, sessionCookie } from "./helpers.js";

// PUT /Login/set: the set of Tells a student starts at (tasks/new-tells-plan.md)

type Who = Awaited<ReturnType<typeof createUser>>;
const choose = (who: Who, body: object) => request(app).put("/Login/set").set("Cookie", sessionCookie(who)).send(body);
const saved = async (who: Who) => (await Profile.findById(who._id).lean())?.startSet;

describe("the set a student starts at", () => {
  it("needs a login", async () => {
    expect((await request(app).put("/Login/set").send({ set: "advanced", from: "google-user-1" })).status).toBe(401);
  });

  it("is null until somebody chooses one", async () => {
    const res = await request(app).get("/Login").set("Cookie", sessionCookie(await createUser()));
    expect(res.body.startSet).toBeNull();
  });

  it.each(SETS)("saves %s, and sends the student back", async (set) => {
    const ada = await createUser();
    const res = await choose(ada, { set, from: ada.id });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: ada.id, startSet: set });
    expect((await request(app).get("/Login").set("Cookie", sessionCookie(ada))).body.startSet).toBe(set);
  });

  it("can change again, and changes nobody else's", async () => {
    const ada = await createUser();
    const alan = await createUser({ id: "google-user-2", firstName: "Alan", email: "alan@example.com" });
    await choose(ada, { set: "advanced", from: ada.id });
    await choose(ada, { set: "beginner", from: ada.id });
    expect(await saved(ada)).toBe("beginner");
    expect(await saved(alan)).toBeUndefined();
  });

  // Two tabs of one browser share one login: a choice made on Ada's page must
  // not land on Alan, who has signed in since
  it("refuses a choice from someone else's page", async () => {
    const alan = await createUser({ id: "google-user-2", firstName: "Alan", email: "alan@example.com" });
    const res = await choose(alan, { set: "advanced", from: "google-user-1" });
    expect(res.status).toBe(403);
    expect(res.body.wrongWriter).toBe(true);
    expect(await saved(alan)).toBeUndefined();
  });

  it("refuses a choice that doesn't say who it is from", async () => {
    const ada = await createUser();
    expect((await choose(ada, { set: "advanced" })).status).toBe(400);
    expect(await saved(ada)).toBeUndefined();
  });

  it.each(["hard", "ADVANCED", "", null, { $ne: "" }, ["advanced"]])("refuses a set that isn't one: %j", async (set) => {
    const ada = await createUser();
    expect((await choose(ada, { set, from: ada.id })).status).toBe(400);
    expect(await saved(ada)).toBeUndefined();
  });

  it("is only for students: a grown-up can't save one, and is sent none", async () => {
    const parent = await createUser({ id: "google-parent", role: "grownUp", email: "parent@example.com" });
    expect((await choose(parent, { set: "advanced", from: parent.id })).status).toBe(403);
    expect((await request(app).get("/Login").set("Cookie", sessionCookie(parent))).body).not.toHaveProperty("startSet");
  });

  it("limits how often a student changes it in a minute", async () => {
    const ada = await createUser();
    for (let i = 0; i < SET_WRITES_PER_MINUTE; i++) expect((await choose(ada, { set: "beginner", from: ada.id })).status).toBe(200);
    expect((await choose(ada, { set: "beginner", from: ada.id })).status).toBe(429);
  });
});
