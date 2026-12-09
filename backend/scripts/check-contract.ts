// Checks that every sentence and profile in a database fits the API
// contract (contract/api.ts), changing nothing. The server sends answers
// through the contract, and a stored document that doesn't fit makes the
// request that sends it fail. So run this before deploying a change to the
// contract's answers, against each database that change will meet.
//
//   npm run check:contract               the practice database (.env.local)
//   npm run check:contract:production    the real one (.env only)
//
// It only reads. It prints counts and the names of fields that don't fit,
// never anything stored in them (no names, emails or sentences). It also
// counts profiles left with the old placeholder id "test". The checks
// themselves are in scripts/contractChecks.ts.
import mongoose from "mongoose";
import { messageOf } from "../utils/errors.js";
import { checkContract } from "./contractChecks.js";

const databaseAccess = process.env.DATABASE_ACCESS;
if (!databaseAccess) {
  console.error("Can't run: DATABASE_ACCESS (from .env) is not set.");
  process.exit(1);
}

try {
  // Read only: the models must not build their indexes here
  await mongoose.connect(databaseAccess, { dbName: process.env.DATABASE_NAME, autoIndex: false, autoCreate: false });
  console.log(`Checking database "${mongoose.connection.name}" (read only).`);
  if (!(await checkContract())) process.exitCode = 1;
} catch (error) {
  console.error(messageOf(error));
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
