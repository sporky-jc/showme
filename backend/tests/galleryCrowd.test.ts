import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../app.js";
import { Sentence } from "../models/sentences.js";
import { createSentence, createUser } from "./helpers.js";

// Everyone who opens the gallery together shares one read of it
// (utils/shareReads.ts), and it is never an old one
const gallery = () => request(app).get("/Collections");

describe("GET /Collections, for a crowd", () => {
  it("does not read the list once each, and answers everyone the same", async () => {
    const ada = await createUser();
    await createSentence(ada, { title: "day1", show: "Frost bit my toes.", approved: true });
    const find = vi.spyOn(Sentence, "find");

    const answers = await Promise.all(Array.from({ length: 30 }, gallery));

    expect(find.mock.calls.length).toBeLessThan(10);
    find.mockRestore();
    for (const res of answers) {
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toBe("application/json; charset=utf-8");
      expect(res.body.map((sentence: { show: string }) => sentence.show)).toEqual(["Frost bit my toes."]);
    }
  });

  it("never hands out a sentence that left before they asked, even while others are reading", async () => {
    const ada = await createUser();
    const sentence = await createSentence(ada, { title: "day1", show: "Frost bit my toes.", approved: true });
    for (let round = 0; round < 10; round++) {
      await Sentence.updateOne({ _id: sentence._id }, { $set: { approved: true } });
      const before = [gallery(), gallery(), gallery()].map((call) => call.then((res) => res.status));
      await Sentence.updateOne({ _id: sentence._id }, { $set: { approved: false } });
      expect((await gallery()).body).toEqual([]);
      expect(await Promise.all(before)).toEqual([200, 200, 200]);
    }
  });
});
