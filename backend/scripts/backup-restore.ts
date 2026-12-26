// Puts a copy back into an EMPTY database, and refuses any other
// (backup/restore.ts). Run it in Google Cloud Shell, so kids' writing never
// lands on a laptop:
//
//   npm run backup:restore -- the-bucket-name
//
// It lists the copies, then asks which one, and for the empty database's
// address (hidden as you type) and name.
import mongoose from "mongoose";
import { restoreCopy } from "../backup/restore.js";
import { bucketStore } from "../backup/store.js";
import { messageOf } from "../utils/errors.js";
import { ask } from "./ask.js";

const bucket = process.argv[2];
if (!bucket) {
  console.error("Say which bucket: npm run backup:restore -- the-bucket-name");
  process.exit(1);
}
let client: mongoose.mongo.MongoClient | undefined;
try {
  const store = await bucketStore(bucket);
  const kept = await store.kept();
  if (!kept.length) throw new Error("There are no copies in this bucket.");
  console.table(kept.map(({ name, counts }) => ({ copy: name, people: counts.profiles, sentences: counts.sentences })));
  const name = (await ask("Which copy? (Enter: the newest, the first in the list): ")) || kept[0].name;
  if (!kept.some((copy) => copy.name === name)) throw new Error("That isn't one of the copies.");
  const address = await ask("The EMPTY database's address (it won't show): ", { hidden: true });
  const database = await ask("The EMPTY database's name: ");
  if (!database) throw new Error("It needs a name.");
  client = await new mongoose.mongo.MongoClient(address).connect();
  const { list, held, begun } = await restoreCopy(client.db(database), () => store.readKept(name));
  console.log(`"${database}" now holds ${name}. Every count matches the copy's list:`);
  console.table(list.collections.map((c) => ({ collection: c.name, documents: c.count })));
  console.log(`Removals and deletions waiting in the copy: ${held} not begun (each has at least 2 more days, so "Keep" can be pressed again), ${begun} already begun (they'll finish).`);
} catch (error) {
  console.error(`Not restored: ${messageOf(error)}`);
  process.exitCode = 1;
} finally {
  await client?.close();
}
