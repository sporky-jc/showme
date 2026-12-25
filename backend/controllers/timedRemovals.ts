import type { Types } from "mongoose";
import { carryOutAccount, claimDueAccount } from "./deleteAccount.js";
import { carryOutStudent, claimDueStudent, heldStudents } from "./deleteStudent.js";
import { carryOutKid, claimDueKid, finishRemovals, sweepStandIn } from "./removeKid.js";
import Profile from "../models/profile.js";

// The timed step of "Remove" and "Delete my account" (task 18): every 5
// minutes (index.ts) it carries out what is due. A due removal is a
// promise, so it runs whatever the reviewer is doing, and whether the
// classCodes feature is on or off.
//
// Each part and each item is on its own: a fault in one is counted and the
// rest go on (a kid's last sweep and a stand-in sentence are items too). Whatever didn't finish is taken up again by a later run
// (controllers/removeKid.ts, controllers/deleteAccount.ts,
// controllers/deleteStudent.ts).

// The most it starts in one run, and it starts nothing new once its time
// is up, so the reviewer keeps the rest of the run
export const MOST_KIDS = 10;
export const MOST_ACCOUNTS = 5;
export const REMOVALS_BUDGET_MS = 30 * 1000;
// Due this long ago and still here: something is stuck (the log says how many)
export const LATE_AFTER_MS = 30 * 60 * 1000;

export type RemovalCounts = {
  // Kids removed; kids' last sweeps finished
  kids: number;
  finished: number;
  // Accounts deleted; ones a later run goes on with; dates cleared for
  // accounts that can't be deleted
  accounts: number;
  waiting: number;
  refused: number;
  // Decided stand-in sentences whose delete was finished
  swept: number;
  faults: number;
  // Kids and accounts due over half an hour ago and still here
  late: number;
  stopped?: "time";
};

export const runRemovals = async (budgetMs = REMOVALS_BUDGET_MS, clock = () => new Date()): Promise<RemovalCounts> => {
  const counts: RemovalCounts = { kids: 0, finished: 0, accounts: 0, waiting: 0, refused: 0, swept: 0, faults: 0, late: 0 };
  const until = Date.now() + budgetMs;
  const timeIsUp = () => Date.now() >= until && ((counts.stopped = "time"), true);
  const part = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch {
      // (Counted only: an error's words could hold a name)
      counts.faults++;
    }
  };

  const oneByOne = { stop: timeIsUp, onFault: () => void counts.faults++ };

  // Kids' last sweeps first, so an account that waits on them can go on
  await part(async () => {
    counts.finished = await finishRemovals(clock(), oneByOne);
  });
  for (let n = 0; n < MOST_KIDS && !timeIsUp(); n++) {
    let none = false;
    await part(async () => {
      const kid = await claimDueKid(clock());
      if (!kid) return void (none = true);
      await carryOutKid(kid, clock);
      // (Counted only if they are gone: a run can leave one for a later run)
      if (!(await Profile.exists({ _id: kid._id }))) counts.kids++;
    });
    if (none) break;
  }
  for (let n = 0; n < MOST_ACCOUNTS && !timeIsUp(); n++) {
    let none = false;
    await part(async () => {
      const { account, refused } = await claimDueAccount(clock());
      counts.refused += refused;
      if (!account) return void (none = true);
      const outcome = await carryOutAccount(account, clock);
      if (outcome === "done") counts.accounts++;
      if (outcome === "waiting") counts.waiting++;
    });
    if (none) break;
  }
  // The same for students who sign in with Google, one step a run each
  const seen: Types.ObjectId[] = [];
  for (let n = 0; n < MOST_ACCOUNTS && !timeIsUp(); n++) {
    let none = false;
    await part(async () => {
      const { account, refused } = await claimDueStudent(clock(), { seen, stop: timeIsUp });
      counts.refused += refused;
      if (!account) return void (none = true);
      const outcome = await carryOutStudent(account, clock());
      if (outcome === "done") counts.accounts++;
      if (outcome === "waiting") counts.waiting++;
    });
    if (none) break;
  }
  await part(async () => {
    counts.swept = await sweepStandIn(oneByOne);
  });
  await part(async () => {
    const late = new Date(clock().getTime() - LATE_AFTER_MS);
    counts.late = await Profile.countDocuments({ $or: [{ removeAt: { $lte: late } }, { deleteAt: { $lte: late } }] });
    // (A student's account that waits for a sentence to be decided isn't stuck)
    if (counts.late > 0) counts.late -= await heldStudents(late, clock());
  });
  return counts;
};

// One line for the log, or none when there was nothing to do. Counts only:
// never a name, an id or a word.
export const removalsLogLine = (counts: RemovalCounts) => {
  const { stopped, ...numbers } = counts;
  if (!stopped && Object.values(numbers).every((n) => n === 0)) return undefined;
  return {
    level: counts.faults > 0 || counts.late > 0 ? ("warn" as const) : ("info" as const),
    message: `Removals: ${counts.kids} kid(s) removed, ${counts.finished} last sweep(s), ${counts.accounts} account(s) deleted, ${counts.waiting} waiting for a later run, ${counts.refused} refused, ${counts.swept} stand-in sentence(s) swept, ${counts.faults} fault(s), ${counts.late} late${stopped ? `, stopped: ${stopped}` : ""}`,
  };
};
