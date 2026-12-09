import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { failed, FAILED } from "../utils/errors.js";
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
  it("POST /MyPage answers 500, not 409, when the save throws", async () => {
    const ada = await createUser();
    const save = vi.spyOn(Sentence.prototype, "save").mockRejectedValueOnce(new Error("database is down"));
    onTestFinished(() => save.mockRestore());

    const res = await request(app)
      .post("/MyPage")
      .set("Cookie", sessionCookie(ada))
      .send({ title: "day1", show: "Frost bit my fingers." });

    expect(res.status).toBe(500);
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

// The answer never carries the error's own words (the database's, the
// contract's): one plain line goes out, and the real error is kept for the
// request's log line (middlewares/requestLog.ts).
describe("a request that breaks on the server says one plain line", () => {
  afterEach(() => vi.unstubAllEnvs());
  const plain = (res: request.Response) => {
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Something went wrong. Try again." });
  };

  it("GET /Collections doesn't send the database's words when the query throws", async () => {
    breaks("find");

    plain(await request(app).get("/Collections"));
  });

  it("a signed-in route (GET /MyPage) doesn't either", async () => {
    const ada = await createUser();
    breaks("find");

    plain(await request(app).get("/MyPage").set("Cookie", sessionCookie(ada)));
  });

  it("a kid's sign-in (POST /auth/kid) doesn't either", async () => {
    vi.stubEnv("FEATURES", "classCodes");
    const exec = vi.spyOn(mongoose.Query.prototype, "exec").mockRejectedValueOnce(new Error("database is down"));
    onTestFinished(() => exec.mockRestore());

    plain(await request(app).post("/auth/kid").send({ code: "BCDF2345", kidId: "kid-1", secret: "frog map tent" }));
  });

  it("failed() keeps the real error for the request's log line", () => {
    const res = { locals: {} as Record<string, unknown>, status: vi.fn().mockReturnThis(), json: vi.fn() };
    const error = new Error("database is down");

    failed(res as never, error);

    expect(res.locals.error).toBe(error);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ message: FAILED });
  });
});
