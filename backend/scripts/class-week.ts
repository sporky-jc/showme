// Stage 4's week of made-up kids writing at home, on staging (spec/SPEC-line-testing.md):
//
//   node lib/scripts/class-week.js start 2026-12-04   plan a new week of 7 days from that date
//   node lib/scripts/class-week.js tick               do whatever is due by now
//   node lib/scripts/class-week.js report             how the line did so far (Markdown)
//   node lib/scripts/class-week.js clear              take it all away again
//   node lib/scripts/class-week.js trail h092         one row's whole trail (read only)
//
// Run by the "Class week on staging" workflow. Made-up sentences only, under
// made-up students (emails ending in @classweek.example). Prints counts;
// the report quotes the made-up sentences Scribbles disagreed on (they're in
// this repository already, heldOutSet.ts).
//
// Safety lock, as line-test.ts: it only runs on a database other than the
// production one.
import mongoose from "mongoose";
import { clearClassWeek, startClassWeek, tickClassWeek } from "../reviewer/eval/classWeek.js";
import { classWeekMarkdown, classWeekReport } from "../reviewer/eval/classWeekReport.js";
import { classWeekTrail } from "../reviewer/eval/classWeekTrail.js";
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

const [action, start] = process.argv.slice(2);

const run = async () => {
  switch (action) {
    case "start": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(start ?? "")) throw new Error("Say start YYYY-MM-DD (the first of the 7 days).");
      const { planned, days, cleared } = await startClassWeek(start);
      console.log(`Planned ${planned} sentences for ${days.join(", ")} (cleared ${cleared.sentences} from an earlier week).`);
      break;
    }
    case "tick": {
      const done = await tickClassWeek();
      console.log(
        done.running
          ? `Wrote ${done.firsts} new sentences and ${done.seconds} second tries; noted ${done.scribbles} decided by Scribbles; ${done.rounds} look-overs decided ${done.decided}.`
          : "No week of kids at home is running."
      );
      break;
    }
    case "report": {
      const report = await classWeekReport();
      console.log(report ? classWeekMarkdown(report) : "No week of kids at home is running.");
      break;
    }
    case "clear": {
      const { sentences } = await clearClassWeek();
      console.log(`Took away ${sentences} made-up sentences, their line records and decisions.`);
      break;
    }
    case "trail": {
      console.log(await classWeekTrail(start ?? ""));
      break;
    }
    default:
      throw new Error("Say start YYYY-MM-DD, tick, report, clear or trail <row>.");
  }
};

mongoose
  .connect(databaseAccess, { dbName, serverSelectionTimeoutMS: 10000 })
  .then(run)
  .catch((error) => {
    console.error(messageOf(error));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
