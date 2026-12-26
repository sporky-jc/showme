import type { Readable } from "node:stream";
import type { mongo } from "mongoose";
import { countsOf, type CopyList, readCopy } from "./copy.js";

// Put a copy back (scripts/backup-restore.ts), only ever into a database
// that holds nothing.

export const HOLD_MS = 2 * 24 * 60 * 60 * 1000;
const BATCH = 500;
const BATCH_SIZE = 4_000_000;

export type Restored = { list: CopyList; held: number; begun: number };

// A removal or deletion waiting in the copy may have been called off since
// ("Keep"). One that hasn't begun gets 2 more days, so it can be again.
const holdRemovals = async (db: mongo.Db, now: Date) => {
  const profiles = db.collection("profiles");
  const until = new Date(now.getTime() + HOLD_MS);
  let held = 0;
  for (const [due, begun] of [["removeAt", "removingSince"], ["deleteAt", "deletingSince"]]) {
    const { matchedCount } = await profiles.updateMany({ [due]: { $type: "date" }, [begun]: { $exists: false } }, { $max: { [due]: until } });
    held += matchedCount;
  }
  const begun = await profiles.countDocuments({ $or: [{ removingSince: { $exists: true } }, { deletingSince: { $exists: true } }] });
  return { held, begun };
};

// `open` opens the copy from its start: it's read twice, first to check all
// of it before anything is written
export const restoreCopy = async (db: mongo.Db, open: () => Readable, now = new Date()): Promise<Restored> => {
  const mustBeEmpty = async () => {
    if ((await db.listCollections({}, { nameOnly: true }).toArray()).length > 0) {
      throw new Error("This database isn't empty. A copy only goes into an empty one: nothing was changed.");
    }
  };
  await mustBeEmpty();
  await readCopy(open());
  // (Reading it through takes a while)
  await mustBeEmpty();

  let waiting: { name: string; docs: mongo.Document[]; size: number } = { name: "", docs: [], size: 0 };
  const flush = async () => {
    if (waiting.docs.length) {
      try {
        await db.collection(waiting.name).insertMany(waiting.docs);
      } catch {
        // (The database's own error can quote a document)
        throw new Error(`Couldn't write to "${waiting.name}". Don't use this database.`);
      }
    }
    waiting = { name: "", docs: [], size: 0 };
  };
  const list = await readCopy(open(), {
    each: async (name, doc, size) => {
      if (name !== waiting.name || waiting.docs.length >= BATCH || waiting.size + size > BATCH_SIZE) await flush();
      waiting.name = name;
      waiting.docs.push(doc);
      waiting.size += size;
    },
  });
  await flush();

  for (const [name, count] of Object.entries(countsOf(list))) {
    const now = await db.collection(name).countDocuments();
    if (now !== count) throw new Error(`"${name}" has ${now} documents, and the copy has ${count}. Don't use this database.`);
  }
  const removals = await holdRemovals(db, now);
  // Last: some indexes delete old documents by themselves
  for (const { name, indexes } of list.collections) {
    for (const { key, v: _v, ns: _ns, ...options } of indexes) {
      if (options.name === "_id_") continue;
      try {
        await db.collection(name).createIndex(key as mongo.IndexSpecification, options);
      } catch {
        throw new Error(`Couldn't build the index "${options.name}" of "${name}". Don't use this database.`);
      }
    }
  }
  return { list, ...removals };
};
