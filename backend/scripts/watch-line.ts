// The watch on Scribbles' review line (reviewer/watch.ts):
//
//   node lib/scripts/watch-line.js
//
// Run every 30 minutes by the "Scribbles watch" workflow. Prints the
// report in Markdown, then a last line `problems: <list or none>` for the
// workflow to act on. Counts and minutes only, never a sentence's words.
//
// Safety lock, as line-test.ts: it only runs on a database other than the
// production one (the watch is for staging until production runs the line).
import mongoose from "mongoose";
import { watchLine, watchMarkdown } from "../reviewer/watch.js";
import { messageOf } from "../utils/errors.js";

const PRODUCTION_DB = "ShowME";

const dbName = process.env.DATABASE_NAME;
if (!dbName || dbName === PRODUCTION_DB) {
  console.error(`Refusing to run: DATABASE_NAME is "${dbName ?? "(not set)"}". This only runs on the practice database.`);
  process.exit(1);
}
const databaseAccess = process.env.DATABASE_ACCESS;
if (!databaseAccess) {
  console.error("Can't run: DATABASE_ACCESS is not set.");
  process.exit(1);
}

mongoose
  .connect(databaseAccess, { dbName, serverSelectionTimeoutMS: 10000 })
  .then(async () => {
    const report = await watchLine();
    console.log(watchMarkdown(report));
    console.log(`problems: ${report.problems.join(",") || "none"}`);
  })
  .catch((error) => {
    console.error(messageOf(error));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
