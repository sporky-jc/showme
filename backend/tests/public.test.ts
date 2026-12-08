import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import app from "../app.js";
import tellList from "../public/tellList.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import {
  authorsIn,
  createSentence,
  createUser,
  fieldsOf,
  logLineFor,
  SENTENCE_FIELDS,
  showsIn,
} from "./helpers.js";

describe("GET / (tell sentences)", () => {
  it("returns every tell sentence, exactly as listed, without needing a login", async () => {
    const res = await request(app).get("/");

    expect(res.status).toBe(200);
    // Straight from public/tellList.ts: no database round trips, no _id fields.
    expect(res.body).toEqual(tellList);
  });
});

describe("GET /Collections (approved sentences)", () => {
  it("returns only approved sentences, newest first, with authors, without needing a login", async () => {
    const user = await createUser();
    await createSentence(user, { show: "old", approved: true, createdAt: new Date("2024-01-01") });
    await createSentence(user, { show: "new", approved: true, createdAt: new Date("2024-03-01") });
    await createSentence(user, { show: "pending" });

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["new", "old"]);
    expect(res.body[0].author.firstName).toBe("Ada");
  });

  // Anyone can load this page, so it must show a student's first name and
  // last initial and nothing else from their profile: not their surname,
  // email, Google account id (`id`), admin flag or login token version. The
  // initial is still sent as lastName, which the website shows the first
  // letter of (so the website live during a deploy shows the same "Alan T.").
  it("shows only each author's first name and last initial, never the rest of their profile", async () => {
    const ada = await createUser();
    const alan = await createUser({
      id: "google-user-2",
      firstName: "Alan",
      lastName: "Turing",
      email: "alan@example.com",
    });
    await createSentence(ada, { approved: true, createdAt: new Date("2024-01-01") });
    await createSentence(alan, { approved: true, createdAt: new Date("2024-02-01") });

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(200);
    // Exactly these fields: any other field on an author fails the test
    expect(authorsIn(res)).toStrictEqual([
      { firstName: "Alan", lastName: "T" },
      { firstName: "Ada", lastName: "L" },
    ]);
    // Nowhere in the answer, not just not in the author
    expect(JSON.stringify(res.body)).not.toMatch(/Turing|Lovelace|example\.com|google-user/);
    // Each sentence also stores its author's Google account id, as GID
    for (const sentence of res.body) {
      expect(sentence).not.toHaveProperty("GID");
    }
  });

  // A surname starting with a letter outside the basic set (two UTF-16 code
  // units) is cut after that letter, not halfway through it
  it("cuts a surname to its first letter, whole", async () => {
    const ada = await createUser({ lastName: "\u{1D4DB}ovelace" });
    await createSentence(ada, { approved: true });

    const res = await request(app).get("/Collections");

    expect(authorsIn(res)).toStrictEqual([{ firstName: "Ada", lastName: "\u{1D4DB}" }]);
  });

  // Exactly the contract's fields: not the GID, hideedit, likedBy or
  // database bookkeeping (__v) a stored sentence also has
  it("sends each sentence as the contract lists it, and nothing else", async () => {
    const ada = await createUser();
    await createSentence(ada, { approved: true });

    const res = await request(app).get("/Collections");

    expect(res.body).toHaveLength(1);
    expect(fieldsOf(res.body[0])).toEqual([...SENTENCE_FIELDS, "author"].sort());
  });

  // A last name isn't required, and an old account might even hold null.
  // Either way the author is sent with no last name, and the page shows the
  // first name alone.
  it.each([
    ["no last name", undefined],
    ["a null last name", null],
    ["a blank last name", "  "],
  ])("sends an author with %s as just a first name", async (_, lastName) => {
    const ada = await createUser();
    await Profile.collection.updateOne({ _id: ada._id }, [
      lastName === undefined
        ? { $unset: "lastName" }
        : { $set: { lastName } },
    ]);
    await createSentence(ada, { approved: true });

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(200);
    expect(authorsIn(res)).toStrictEqual([{ firstName: "Ada" }]);
  });

  // Stored data that doesn't fit the contract (here a sentence missing its
  // text, written straight to the database) fails the request: it's logged
  // as an error, and nothing unchecked is sent.
  it("fails, sending no sentences, when stored data doesn't fit the contract", async () => {
    const ada = await createUser();
    await createSentence(ada, { approved: true, show: "A fine sentence." });
    await Sentence.collection.insertOne({
      title: "day2",
      tell: "It is hot outside.",
      approved: true,
      toRedo: false,
      author: ada._id,
      GID: ada.id,
      createdAt: new Date(),
    });

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(409);
    expect(Object.keys(res.body)).toEqual(["message"]);
    expect(JSON.stringify(res.body)).not.toContain("A fine sentence.");
    expect((await logLineFor("/Collections")).severity).toBe("ERROR");
  });

  // A few old sentences have no stored date, and one can still be approved.
  // The gallery reads without the schema's fill-ins, so it fills these two
  // in itself: one such sentence must not fail the list for everyone.
  it.each([
    ["no stored date", { $unset: { createdAt: "" } }],
    ["a stored null for its date", { $set: { createdAt: null } }],
    ["no stored toRedo", { $unset: { toRedo: "" } }],
    ["a stored null for toRedo", { $set: { toRedo: null } }],
  ])("still answers 200 when an approved sentence has %s", async (_, change) => {
    const ada = await createUser();
    const odd = await createSentence(ada, { show: "The odd one.", approved: true });
    await Sentence.collection.updateOne({ _id: odd._id }, change);

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["The odd one."]);
    expect(res.body[0].toRedo).toBe(false);
    expect(typeof res.body[0].createdAt).toBe("string");
  });

  // Its place in the list is when it was first saved (the time its id
  // holds), and nothing is written back to the database
  it("puts a sentence with no stored date where its first save belongs, and stores nothing", async () => {
    const ada = await createUser();
    await createSentence(ada, { show: "long ago", approved: true, createdAt: new Date("2022-01-01") });
    // An id from 2023: "now" would put it first, not in the middle
    const made = await createSentence(ada, { show: "undated", approved: true });
    const { createdAt: _date, toRedo: _toRedo, ...raw } = (await Sentence.collection.findOne({ _id: made._id }))!;
    const undated = { ...raw, _id: mongoose.Types.ObjectId.createFromTime(new Date("2023-01-01").getTime() / 1000) };
    await Sentence.collection.deleteOne({ _id: made._id });
    await Sentence.collection.insertOne(undated);
    await createSentence(ada, { show: "later", approved: true, createdAt: new Date("2024-01-01") });

    const res = await request(app).get("/Collections");

    expect(res.status).toBe(200);
    expect(showsIn(res)).toEqual(["later", "undated", "long ago"]);
    const stored = await Sentence.collection.findOne({ _id: undated._id });
    expect(stored).not.toHaveProperty("createdAt");
    expect(stored).not.toHaveProperty("toRedo");
  });

  it("keeps newest first even for sentences written within the same second", async () => {
    const user = await createUser();
    // Saved first, 350 ms older: the database would hand it back first
    await createSentence(user, {
      show: "older",
      approved: true,
      createdAt: new Date("2026-10-06T04:02:45.643Z"),
    });
    await createSentence(user, {
      show: "newer",
      approved: true,
      createdAt: new Date("2026-10-06T04:02:45.993Z"),
    });

    const res = await request(app).get("/Collections");

    expect(showsIn(res)).toEqual(["newer", "older"]);
  });

  it("sorts old sentences whose date was stored as text among the others", async () => {
    const user = await createUser();
    await createSentence(user, {
      show: "oldest",
      approved: true,
      createdAt: new Date("2023-03-11T18:58:18.036Z"),
    });
    await createSentence(user, {
      show: "newest",
      approved: true,
      createdAt: new Date("2024-01-01T00:00:00.000Z"),
    });
    // Some early sentences hold their date as text, not a Date. Written
    // straight to the collection, past the app, as they were back then.
    await Sentence.collection.insertOne({
      title: "day1",
      tell: "It is cold outside.",
      show: "middle (date stored as text)",
      approved: true,
      toRedo: false,
      author: user._id,
      GID: user.id,
      createdAt: "2023-03-23T00:28:12.589Z",
    });

    const res = await request(app).get("/Collections");

    expect(showsIn(res)).toEqual([
      "newest",
      "middle (date stored as text)",
      "oldest",
    ]);
  });
});
