// Saves a copy of a database by hand, the same way the nightly one is made
// (backup/nightly.ts). For the first copy, before the server saves its own.
// Run it in Google Cloud Shell, so nothing lands on a laptop:
//
//   npm run backup:save -- the-bucket-name
//
// It asks for the database's address (hidden as you type). It only reads
// the database.
import mongoose from "mongoose";
import { saveCopy } from "../backup/save.js";
import { bucketStore } from "../backup/store.js";
import { messageOf } from "../utils/errors.js";
import { ask } from "./ask.js";

const bucket = process.argv[2];
if (!bucket) {
  console.error("Say which bucket: npm run backup:save -- the-bucket-name");
  process.exit(1);
}
let client: mongoose.mongo.MongoClient | undefined;
try {
  const address = await ask("The database's address (it won't show): ", { hidden: true });
  const database = await ask("The database's name: ");
  if (!database) throw new Error("It needs a name.");
  client = await new mongoose.mongo.MongoClient(address).connect();
  const db = client.db(database);
  // (A wrong name is an empty database, and its copy would look fine)
  if (!(await db.collection("profiles").findOne({}, { projection: { _id: 1 } }))) throw new Error(`There are no people in "${database}". Check the name.`);
  const { name, list } = await saveCopy(client, db, await bucketStore(bucket));
  console.log(`Saved and checked: ${name}, from "${db.databaseName}"`);
  console.log(list.oneMoment ? "Everything is from one moment." : "This database couldn't be read at one moment, so something written during the copy may be only partly in it.");
  console.table(list.collections.map((c) => ({ collection: c.name, documents: c.count })));
} catch (error) {
  console.error(`No copy was saved: ${messageOf(error)}`);
  process.exitCode = 1;
} finally {
  await client?.close();
}
