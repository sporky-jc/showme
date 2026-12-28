import type { NextFunction, Request, Response } from "express";
import { TECHNIQUES, TestLoginBody } from "../contract/api.js";
import Profile, { type Role } from "../models/profile.js";
import { Sentence } from "../models/sentences.js";
import Class from "../models/class.js";
import { messageOf } from "../utils/errors.js";
import { startSession } from "./auth.js";
import { isValidTestPass, testPassSet, type TestSet } from "../utils/testPass.js";
import { TEST_ACCOUNT_PREFIX } from "../config/testAccounts.js";

// A login door for automated browser tests (QA Wolf) on the STAGING backend.
// A robot can't click through "Sign in with Google", so instead it sends a
// short-lived pass (see utils/testPass.ts) and gets logged in as one of a few
// fixed test accounts.
// With `fresh: true` it first deletes that test account's own sentences, and
// takes back every like it gave, so a test starts from a clean slate (Day 1,
// nothing liked) every run; the app itself has no way to delete a sentence.
// A test account has seen every refresher (none opens by itself over the
// page), unless the login asks for `refreshers: "new"`.
//
// Each browser test that wipes sentences gets its own student account, so
// tests running at the same time can't wipe each other's sentences.
//
// The door is shut (the route answers 404, as if it didn't exist) unless ALL
// of these hold:
//   - TEST_LOGIN_KEY is set (only the staging deploy writes it), and is at
//     least 32 characters long, so it can't be guessed
//   - the code knows it is running in the staging Firebase project, so a
//     key copied anywhere else by mistake (production, or a server that
//     can't tell which project it's in) can't open it
// The same name as the "staging" alias in backend/.firebaserc (a test checks)
export const STAGING_PROJECT = "showme-staging";
const MIN_KEY_LENGTH = 32;

// Every test account's id starts with TEST_ACCOUNT_PREFIX (see
// config/testAccounts.ts)
export {
  TEST_ACCOUNT_PREFIX,
  TEST_SENTENCES,
  isTestAccount,
} from "../config/testAccounts.js";

// Every test student has the same name, so pages show "Test S." whichever
// one a test uses; only the id and email (built from the role) differ
interface TestAccount {
  id: string;
  role: Role;
  firstName: string;
  lastName: string;
  email: string;
  isAdmin: boolean;
}

const testStudent = (role: string, firstName = "Test"): TestAccount => ({
  id: `${TEST_ACCOUNT_PREFIX}${role}`,
  firstName,
  lastName: "Student",
  email: `test-${role}@showme.test`,
  role: "googleStudent",
  isAdmin: false,
});

// A test parent, for My kids and the screens kids get in by. A grown-up who
// isn't a teacher. The kids it adds are test accounts too (their ids start
// "test-kid-", config/kidAccounts.ts), and `fresh: true` removes them all.
const testParent = (role: string, firstName = "Test"): TestAccount => ({
  id: `${TEST_ACCOUNT_PREFIX}${role}`,
  firstName,
  lastName: "Parent",
  email: `test-${role}@showme.test`,
  role: "grownUp",
  isAdmin: false,
});

// Every test teacher is "Test Admin"; the id and email come from the role
const testAdmin = (role: string): TestAccount => ({
  id: `${TEST_ACCOUNT_PREFIX}${role}`,
  firstName: "Test",
  lastName: "Admin",
  email: `test-${role}@showme.test`,
  role: "grownUp",
  isAdmin: true,
});

const TEST_ACCOUNTS: Record<string, TestAccount> = {
  student: testStudent("student"),
  "student-approve": testStudent("student-approve"),
  "student-redo": testStudent("student-redo"),
  "student-withdraw": testStudent("student-withdraw"),
  "student-pagination": testStudent("student-pagination"),
  "student-sort": testStudent("student-sort"),
  "student-double-submit": testStudent("student-double-submit"),
  "student-mobile": testStudent("student-mobile"),
  // Starts Write with nothing written, on a phone. As student-mobile it could
  // meet the sentence another phone test had just saved.
  "student-phone-write": testStudent("student-phone-write"),
  "student-likes": testStudent("student-likes"),
  // Writes a sentence and has it approved, so it needs its own account: a
  // fresh login as student-likes (the like-and-unlike test) would delete it
  "student-likes-own": testStudent("student-likes-own"),
  // A send that fails, then saves once on the retry
  "student-retry": testStudent("student-retry"),
  // The Today page: prompt, writing, and the latest sentences
  "student-today": testStudent("student-today"),
  // Two students taking turns on one device, so neither may see or change
  // the other's sentences
  "student-tablet-a": testStudent("student-tablet-a"),
  "student-tablet-b": testStudent("student-tablet-b"),
  // The Write page's sense tips and word count
  "student-senses": testStudent("student-senses"),
  // Edits a sentence while a teacher's page still shows the old words, so
  // the teacher's out-of-date Approve is refused (see ReviewBody)
  "student-stale-approval": testStudent("student-stale-approval"),
  // The refresher pop-ups: one that opens by itself for a new student, and
  // one opened again from its button
  "student-refresher-new": testStudent("student-refresher-new"),
  "student-refresher-again": testStudent("student-refresher-again"),
  // "Delete my account" (controllers/deleteStudent.ts): on staging the wait
  // is a minute, and then the account and its sentences go
  "student-delete": testStudent("student-delete"),
  admin: testAdmin("admin"),
  // Logs out, which ends every session of its account (see logout in
  // routes.ts), so it needs its own: logging out as "admin" would sign out
  // the other teacher tests running at the same time
  "admin-menu": testAdmin("admin-menu"),
  parent: testParent("parent"),
  // "Remove" a kid and "Delete my account" (task 18), each with a family
  // of its own, so the family the other tests share is never marked. On
  // staging their wait is a minute, not 7 days (controllers/classes.ts).
  "parent-remove": testParent("parent-remove"),
  "parent-delete": testParent("parent-delete"),
  // People testing by hand, from the /tester page on staging and previews
  // (tasks/tester-login-plan.md). No QA Wolf flow uses these, so a run never
  // wipes a tester's kids or sentences partway through a check. No tester
  // teacher: every test teacher shares one queue of all test sentences and
  // may pause any test family, so one would reach into QA Wolf's runs.
  "tester-parent": testParent("tester-parent", "Tester"),
  "tester-student": testStudent("tester-student", "Tester"),
};

// A preview's run gets accounts of its own (see utils/testPass.ts): the same
// ones, with "pr-" in the id and email ("test-pr-student"). They still start
// with TEST_ACCOUNT_PREFIX, so every rule about test accounts holds.
const accountFor = (role: string, set: TestSet): TestAccount => {
  const account = TEST_ACCOUNTS[role];
  if (set === "main") return account;
  const id = `${TEST_ACCOUNT_PREFIX}pr-${role}`;
  return { ...account, id, email: `${id}@showme.test` };
};

// Firebase tells the code which project it's running in
const currentProject = () => {
  if (process.env.GCLOUD_PROJECT) return process.env.GCLOUD_PROJECT;
  try {
    return JSON.parse(process.env.FIREBASE_CONFIG ?? "{}").projectId;
  } catch {
    return undefined;
  }
};

// The key that signs the short-lived passes GitHub gives QA Wolf (see
// utils/testPass.ts). It counts only if it's long enough not to be guessed.
const testLoginKey = () => {
  const key = process.env.TEST_LOGIN_KEY ?? "";
  return key.length >= MIN_KEY_LENGTH ? key : undefined;
};

// Only the staging server: never production, and never a server that can't
// tell which project it's in
export const isStagingServer = () => currentProject() === STAGING_PROJECT;

const doorIsOpen = () => testLoginKey() !== undefined && isStagingServer();

// Only a pass signed with the key that hasn't expired
const opensTheDoor = (given: string) => {
  const key = testLoginKey();
  return key !== undefined && isValidTestPass(given, key);
};

// The door and the pass, checked before the test login's rate limit (see
// routes.ts), so only requests with a valid pass count against it: wrong
// passes from anyone can't use up QA Wolf's logins.
export const testLoginDoor = (req: Request, res: Response, next: NextFunction) => {
  if (!doorIsOpen()) {
    return res.status(404).json({ message: "Not found" });
  }

  // The pass first: if it's missing, isn't text or isn't valid, that's all the
  // sender learns (401), whatever else the request holds.
  // (The request calls it "secret", the name QA Wolf's flows send it under.)
  const secret = TestLoginBody.shape.secret.safeParse(req.body?.secret);
  if (!secret.success || !opensTheDoor(secret.data)) {
    return res.status(401).json({ message: "Invalid test login secret" });
  }
  // For the rate limit and the login itself
  res.locals.testSet = testPassSet(secret.data);
  next();
};

// After testLoginDoor
export const testLogin = async (req: Request, res: Response) => {
  // The rest, which must name one of the test accounts. Object.hasOwn,
  // so built-in names like "toString" don't count as roles.
  const body = TestLoginBody.safeParse(req.body);
  if (!body.success || !Object.hasOwn(TEST_ACCOUNTS, body.data.role)) {
    return res
      .status(400)
      .json({ message: `role must be one of: ${Object.keys(TEST_ACCOUNTS).join(", ")}` });
  }
  const { role, fresh, refreshers, set } = body.data;
  const account = accountFor(role, res.locals.testSet);

  try {
    // Only ever the test account's own sentences (matched by its fixed id),
    // both the sentences themselves and the profile's list of them, and its
    // own likes on other students' sentences
    if (fresh === true) {
      await Sentence.deleteMany({ GID: account.id });
      const existing = await Profile.findOneAndUpdate(
        { id: account.id },
        // (No "Delete my account" is left from a run before, pressed or
        // taken up: a run of the timed step that had it stops at its next
        // write to this profile)
        { $set: { ownSentences: [] }, $unset: { deleteAt: 1, deletingSince: 1, deleteNotes: 1, deleteCleanedAt: 1 } },
        { projection: "_id" }
      );
      if (existing) {
        await Sentence.updateMany(
          { likedBy: existing._id },
          { $pull: { likedBy: existing._id } }
        );
        // A test parent starts with an empty family: its kids go, with
        // what they wrote and the likes they gave. Only ever kids of this
        // test account's own families.
        const families = await Class.find({ owner: existing._id }, { _id: 1, toFinish: 1 }).lean();
        // ...nor anything of a kid whose removal was still being finished
        const finishing = families.flatMap((family) => family.toFinish ?? []);
        if (finishing.length > 0) {
          const gone = finishing.map((entry) => entry.profile);
          await Sentence.deleteMany({ GID: { $in: finishing.map((entry) => entry.id) } });
          await Sentence.updateMany({ likedBy: { $in: gone } }, { $pull: { likedBy: { $in: gone } } });
        }
        // ...and no start code, and no pause, is left from a run before
        await Class.updateMany({ owner: existing._id }, { $unset: { startCodes: 1, toFinish: 1 }, $set: { paused: false } });
        const kids = await Profile.find({ classId: { $in: families.map((family) => family._id) } }, { id: 1 }).lean();
        if (kids.length > 0) {
          await Sentence.deleteMany({ GID: { $in: kids.map((kid) => kid.id) } });
          await Sentence.updateMany({ likedBy: { $in: kids.map((kid) => kid._id) } }, { $pull: { likedBy: { $in: kids.map((kid) => kid._id) } } });
          await Profile.deleteMany({ _id: { $in: kids.map((kid) => kid._id) } });
        }
        await Class.updateMany({ owner: existing._id }, { $set: { kidCount: 0 } });
      }
    }

    // A test grown-up whose deletion is under way can do nothing (middlewares/
    // grownUp.ts): only a fresh login starts it over
    if (await Profile.exists({ id: account.id, deletingSince: { $exists: true } })) {
      return res.status(409).json({ message: "This test account is being deleted. Log in with fresh: true." });
    }

    // Create the test account the first time; reuse it after that. Every
    // login sets which refreshers it has seen: all of them, so none opens by
    // itself over a test's page, unless the test asks for a student new to
    // them (refreshers: "new"), to test the first one opening. And it starts at
    // the first set, unless the test asks for a student nobody has chosen a set
    // for (set: "new").
    const signedIn = () =>
      Profile.findOneAndUpdate(
        { id: account.id },
        {
          $setOnInsert: account,
          $set: { seenRefreshers: refreshers === "new" ? [] : [...TECHNIQUES], ...(set !== "new" && { startSet: "beginner" }) },
          ...(set === "new" && { $unset: { startSet: 1 } }),
        },
        { upsert: true, returnDocument: "after" }
      );
    // Two first logins at once: the other one made the account, and this
    // one met its id or email. A second go finds the account.
    const user = await signedIn().catch((error: unknown) => {
      if ((error as { code?: number }).code !== 11000) throw error;
      return signedIn();
    });

    startSession(res, user);
  } catch (error) {
    // Saved for this request's log line (see middlewares/requestLog.ts)
    res.locals.error = error;
    res
      .status(500)
      .json({ message: "Test login failed", error: messageOf(error) });
  }
};
