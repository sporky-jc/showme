import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { gunzipSync, gzipSync } from "node:zlib";
import mongoose, { type mongo } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { collectionNames, readCopy, writeCopy } from "../backup/copy.js";
import { HOLD_MS, restoreCopy } from "../backup/restore.js";
import { saveCopy } from "../backup/save.js";
import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import { memoryStore } from "./backupStore.js";
import { createSentence, createUser } from "./helpers.js";

const { Double, Long, ObjectId, Decimal128, Binary } = mongoose.mongo.BSON;
const DAY = 24 * 60 * 60 * 1000;
const client = () => mongoose.connection.getClient();
const live = () => mongoose.connection.db!;
const empty = () => client().db("restored");

// Every document as the exact bytes the database holds
const bytesOf = async (db: mongo.Db) => {
  const all: Record<string, string[]> = {};
  for (const name of await collectionNames(db)) {
    const docs = await db.collection(name).find({}, { raw: true }).sort({ _id: 1 }).toArray();
    if (docs.length) all[name] = docs.map((doc) => Buffer.from(doc as unknown as Uint8Array).toString("hex"));
  }
  return all;
};
const indexesOf = async (db: mongo.Db, name: string) => (await db.collection(name).indexes()).sort((a, b) => (a.name! < b.name! ? -1 : 1));

const save = async () => {
  const memory = memoryStore();
  const { name, list } = await saveCopy(client(), live(), memory.store);
  return { ...memory, name, list, open: () => memory.store.readKept(name) };
};

describe("a copy of the database", () => {
  beforeAll(() => Promise.all([Profile.init(), Sentence.init(), Class.init()]));
  beforeEach(async () => {
    await empty().dropDatabase();
  });

  it("comes back exactly, with its indexes", async () => {
    const ada = await createUser();
    await createSentence(ada, { show: "Two\u2028lines\nand \"quotes\" 🐙" });
    await live()
      .collection("odd")
      .insertOne({ _id: new ObjectId(), five: new Double(5), minus: new Double(-0), long: Long.fromString("9007199254740993"), money: Decimal128.fromString("1.10"), bytes: new Binary(Buffer.from([0, 255])), at: new Date(-1), none: null, list: [1, [2.5]], in: "x", $odd: 1, "a.b": 2 });
    const before = await bytesOf(live());
    const { open, list } = await save();
    expect(await bytesOf(live())).toEqual(before);

    const done = await restoreCopy(empty(), open);
    expect(await bytesOf(empty())).toEqual(before);
    for (const name of ["profiles", "sentences", "classes", "deletedaccounts"]) {
      if (list.collections.some((c) => c.name === name)) expect(await indexesOf(empty(), name)).toEqual(await indexesOf(live(), name));
    }
    expect(done).toMatchObject({ held: 0, begun: 0 });
  });

  it("has every collection the database has", async () => {
    await live().collection("brandnew").insertOne({ a: 1 });
    const { list } = await save();
    expect(list.collections).toContainEqual(expect.objectContaining({ name: "brandnew", count: 1 }));
  });

  it("reads sentences, then people, then families when it can't read one moment", async () => {
    await createSentence(await createUser());
    await Class.collection.insertOne({ name: "x" });
    const { list } = await save();
    expect(list.oneMoment).toBe(false);
    expect(list.collections.slice(0, 3).map((c) => c.name)).toEqual(["sentences", "profiles", "classes"]);
  });

  it("a cut-off, changed or longer file is no copy", async () => {
    await createSentence(await createUser());
    const { files, name } = await save();
    const file = files.get(name)!;
    const lines = gunzipSync(file).toString().trimEnd().split("\n");
    const read = (kept: string[]) => readCopy(Readable.from([gzipSync(kept.map((l) => `${l}\n`).join(""))]));
    await expect(read(lines)).resolves.toBeTruthy();
    await expect(read(lines.slice(0, -1))).rejects.toThrow("cut off");
    await expect(read(lines.slice(1))).rejects.toThrow("own list");
    await expect(read([...lines, lines[0]])).rejects.toThrow("after its list");
    await expect(readCopy(Readable.from([file.subarray(0, file.length / 2)]))).rejects.toThrow();
  });

  it("isn't kept when it fails its check", async () => {
    await createUser();
    const memory = memoryStore();
    memory.store.readPending = () => Readable.from([gzipSync("half a li")]);
    await expect(saveCopy(client(), live(), memory.store)).rejects.toThrow("cut off");
    expect(memory.files.size).toBe(0);
  });

  it("isn't kept once its time is up", async () => {
    await createUser();
    const memory = memoryStore();
    const stop = new AbortController();
    await expect(saveCopy(client(), live(), memory.store, { signal: stop.signal, onStep: (step) => step === "check" && stop.abort() })).rejects.toThrow();
    expect(memory.files.size).toBe(0);
  });
});

describe("putting a copy back", () => {
  beforeEach(async () => {
    await empty().dropDatabase();
  });

  it("never touches a database that has anything in it", async () => {
    await createUser();
    const { open } = await save();
    await empty().collection("mine").insertOne({ a: 1 });
    const before = await bytesOf(empty());
    await expect(restoreCopy(empty(), open)).rejects.toThrow("isn't empty");
    expect(await bytesOf(empty())).toEqual(before);
    await expect(restoreCopy(live(), open)).rejects.toThrow("isn't empty");
  });

  it("writes nothing from a broken copy", async () => {
    await expect(restoreCopy(empty(), () => Readable.from([gzipSync('{"in":"profiles","doc":{"a":1}}\n')]))).rejects.toThrow("cut off");
    expect(await collectionNames(empty())).toEqual([]);
  });

  it("looks again that it's empty after reading the copy, and never quotes a line it can't read", async () => {
    await createUser();
    const { open } = await save();
    // Someone else's write lands while the copy is being read
    const late = () =>
      Readable.from(
        (async function* () {
          await empty().collection("mine").insertOne({ a: 1 });
          yield* open();
        })()
      );
    await expect(restoreCopy(empty(), late)).rejects.toThrow("isn't empty");
    expect(await collectionNames(empty())).toEqual(["mine"]);
    await empty().dropDatabase();
    await expect(restoreCopy(empty(), () => Readable.from([gzipSync('"My dog Rex\n')]))).rejects.toThrow(/^The copy has a line that can't be read$/);
  });

  it("holds removals that haven't begun for 2 days, and no others", async () => {
    const now = new Date();
    const due = new Date(now.getTime() - 60_000);
    const later = new Date(now.getTime() + 5 * DAY);
    await live()
      .collection("profiles")
      .insertMany([
        { id: "due", email: "a@example.com", removeAt: due },
        { id: "later", email: "b@example.com", removeAt: later },
        { id: "begun", email: "c@example.com", removeAt: due, removingSince: due },
        { id: "account", email: "d@example.com", deleteAt: due },
        { id: "staying", email: "e@example.com" },
      ]);
    const { open } = await save();
    const done = await restoreCopy(empty(), open, now);
    const held = new Date(now.getTime() + HOLD_MS);
    const people = await empty().collection("profiles").find({}, { projection: { _id: 0, id: 1, removeAt: 1, deleteAt: 1 } }).toArray();
    expect(people).toEqual([{ id: "due", removeAt: held }, { id: "later", removeAt: later }, { id: "begun", removeAt: due }, { id: "account", deleteAt: held }, { id: "staying" }]);
    expect(done).toMatchObject({ held: 3, begun: 1 });
  });
});

// Atlas is a replica set, which can read everything as it was at one moment
describe("on a replica set", () => {
  let set: MongoMemoryReplSet;
  let there: mongo.MongoClient;
  beforeAll(async () => {
    set = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    there = await new mongoose.mongo.MongoClient(set.getUri()).connect();
  });
  afterAll(async () => {
    await there.close();
    await set.stop();
  });

  it("saves one moment: what's written during the copy isn't in it", async () => {
    const db = there.db("one");
    await db.collection("sentences").insertMany(Array.from({ length: 3000 }, (_, i) => ({ i, words: randomBytes(200).toString("hex") })));
    await db.collection("classes").insertOne({ first: true });
    // (A database just made can't be read this way for a moment)
    await vi.waitFor(
      async () => {
        const session = there.startSession({ snapshot: true });
        try {
          for (const name of ["sentences", "classes"]) expect(await db.collection(name).findOne({}, { session })).toBeTruthy();
        } finally {
          await session.endSession();
        }
      },
      { timeout: 20_000, interval: 200 }
    );
    const { store } = memoryStore();
    const to = store.write("x");
    let landed: Promise<unknown> | undefined;
    to.once("data", () => (landed = db.collection("classes").insertOne({ late: true })));
    const list = await writeCopy(there, db, to);
    await landed;
    expect(list.oneMoment).toBe(true);
    expect(list.collections.map(({ name, count }) => [name, count])).toEqual([["sentences", 3000], ["classes", 1]]);
    expect(await db.collection("classes").countDocuments()).toBe(2);
  }, 30_000);
});
