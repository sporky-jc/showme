import { Readable, type Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { StringDecoder } from "node:string_decoder";
import { createGunzip, createGzip } from "node:zlib";
import mongoose, { type mongo } from "mongoose";

// A copy of the whole database in one gzipped file
// (tasks/claude-nightly-backup-plan.md). One line a document, as MongoDB's
// own exact JSON (every id, date and number type kept). The last line lists
// the collections, how many documents each has and their indexes: a file
// without it was cut off, and is no copy.

const { EJSON } = mongoose.mongo.BSON;

type Index = { name: string; key: Record<string, unknown> } & Record<string, unknown>;
export type CopiedCollection = { name: string; count: number; indexes: Index[] };
export type CopyList = { takenAt: string; oneMoment: boolean; collections: CopiedCollection[] };

export const countsOf = (list: CopyList): Record<string, number> =>
  Object.fromEntries(list.collections.map(({ name, count }) => [name, count]));

// Values as the database holds them: a number stays the kind it was
const AS_STORED = { promoteValues: false, promoteLongs: false, promoteBuffers: false };
// Documents asked for at a time. (MongoDB would send up to 16 MB at once, and
// the timer has 256 MiB for everything.)
const BATCH = 200;

// Without one moment for the whole copy, a sentence is read before its
// author and a kid before their family, so neither is saved without the other
const FIRST = ["sentences", "profiles", "classes"];
const inOrder = (names: string[]) => [...FIRST.filter((name) => names.includes(name)), ...names.filter((name) => !FIRST.includes(name)).sort()];

// Every collection the database has, so a new one is never forgotten
export const collectionNames = async (db: mongo.Db) =>
  inOrder(
    (await db.listCollections({}, { nameOnly: true }).toArray())
      .filter(({ name, type }) => type === "collection" && !name.startsWith("system."))
      .map(({ name }) => name)
  );

// Reading everything as it was at one moment needs a replica set (Atlas is
// one; a database on its own isn't). undefined: this database can't.
const oneMomentSession = async (client: mongo.MongoClient, db: mongo.Db, name: string | undefined) => {
  if (!name) return undefined;
  const session = client.startSession({ snapshot: true });
  try {
    await db.collection(name).findOne({}, { session, projection: { _id: 1 } });
    return session;
  } catch {
    await session.endSession();
    return undefined;
  }
};

// Write a copy to `to`. It only reads the database.
export const writeCopy = async (client: mongo.MongoClient, db: mongo.Db, to: Writable, signal?: AbortSignal): Promise<CopyList> => {
  const list: CopyList = { takenAt: new Date().toISOString(), oneMoment: false, collections: [] };
  const lines = async function* () {
    const names = await collectionNames(db);
    const session = await oneMomentSession(client, db, names[0]);
    list.oneMoment = Boolean(session);
    try {
      for (const name of names) {
        const indexes = (await db.collection(name).indexes()) as Index[];
        let count = 0;
        for await (const doc of db.collection(name).find({}, { session, signal, batchSize: BATCH, ...AS_STORED })) {
          count++;
          yield `${EJSON.stringify({ in: name, doc }, { relaxed: false })}\n`;
        }
        list.collections.push({ name, count, indexes });
      }
      yield `${EJSON.stringify({ list }, { relaxed: false })}\n`;
    } finally {
      await session?.endSession();
    }
  };
  await pipeline(Readable.from(lines()), createGzip(), to, { signal });
  return list;
};

// (The parser's own error quotes the line, which can be a kid's words)
const parsed = (line: string) => {
  try {
    return EJSON.parse(line, { relaxed: false });
  } catch {
    throw new Error("The copy has a line that can't be read");
  }
};

// Split on "\n" only. (Node's readline also splits on characters that can
// stand inside a kid's sentence.)
const linesOf = async function* (chunks: AsyncIterable<Buffer>) {
  const decoder = new StringDecoder("utf8");
  let rest = "";
  for await (const chunk of chunks) {
    const parts = (rest + decoder.write(chunk)).split("\n");
    rest = parts.pop() ?? "";
    yield* parts;
  }
  if (rest + decoder.end()) throw new Error("The copy is cut off");
};

// Read a copy through and check it against its own list; throws if it isn't
// whole. `each` gets every document, with how long its line was.
export const readCopy = async (
  from: Readable,
  { each, signal }: { each?: (name: string, doc: mongo.Document, size: number) => Promise<void>; signal?: AbortSignal } = {}
): Promise<CopyList> => {
  const seen = new Map<string, number>();
  let list: CopyList | undefined;
  await pipeline(
    from,
    createGunzip(),
    async (chunks: AsyncIterable<Buffer>) => {
      for await (const line of linesOf(chunks)) {
        if (list) throw new Error("The copy goes on after its list");
        const said = parsed(line);
        if (said.list) {
          // (The list's own numbers are plain ones)
          list = EJSON.parse(line, { relaxed: true }).list as CopyList;
          continue;
        }
        seen.set(said.in, (seen.get(said.in) ?? 0) + 1);
        await each?.(said.in, said.doc, line.length);
      }
    },
    { signal }
  );
  if (!list) throw new Error("The copy is cut off");
  const counts = countsOf(list);
  const whole = [...seen.keys()].every((name) => Object.hasOwn(counts, name)) && Object.entries(counts).every(([name, count]) => (seen.get(name) ?? 0) === count);
  if (!whole) throw new Error("The copy doesn't match its own list");
  return list;
};
