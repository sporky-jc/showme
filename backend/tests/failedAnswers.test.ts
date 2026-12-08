import { describe, expect, it, onTestFinished, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { createAdmin, createSentence, createUser, sessionCookie } from "./helpers.js";

// When something breaks on the server (the database is down, say), the
// answer is 500. Not 409: the website reads 409 from a save as "You already
// sent a sentence for this day!", though nothing was saved.
const down = () => {
  throw new Error("database is down");
};
const breaks = (method: "find" | "findOneAndUpdate") => {
  const spy = vi.spyOn(Sentence, method).mockImplementationOnce(down);
  onTestFinished(() => spy.mockRestore());
};

describe("a request that breaks on the server answers 500", () => {
  it("POST /MyPage answers 500, not 409, when the save throws, and saves nothing", async () => {
    const ada = await createUser();
    const save = vi.spyOn(Sentence.prototype, "save").mockRejectedValueOnce(new Error("database is down"));
    onTestFinished(() => save.mockRestore());

    const res = await request(app)
      .post("/MyPage")
      .set("Cookie", sessionCookie(ada))
      .send({ title: "day1", show: "Frost bit my fingers." });

    expect(res.status).toBe(500);
    expect(await Sentence.countDocuments()).toBe(0);
  });

  it("PATCH /MyPage answers 500, not 409, when the save throws", async () => {
    const ada = await createUser();
    await createSentence(ada, { title: "day1" });
    breaks("findOneAndUpdate");

    const res = await request(app)
      .patch("/MyPage")
      .set("Cookie", sessionCookie(ada))
      .send({ title: "day1", show: "A better sentence." });

    expect(res.status).toBe(500);
  });

  it("GET /MyPage answers 500, not 404", async () => {
    const ada = await createUser();
    breaks("find");

    const res = await request(app).get("/MyPage").set("Cookie", sessionCookie(ada));

    expect(res.status).toBe(500);
  });

  it("GET /Admin answers 500, not 409", async () => {
    const teacher = await createAdmin();
    breaks("find");

    const res = await request(app).get("/Admin").set("Cookie", sessionCookie(teacher));

    expect(res.status).toBe(500);
  });

  it("GET /Collections answers 500, not 409", async () => {
    breaks("find");

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(500);
  });
});
