// Who may be decided for, in one place: the Teacher page's routes
// (controllers/routes.ts) and Scribbles' own decisions in "decide" mode
// (reviewer/apply.ts, tasks/decide-mode-plan.md) ask the same questions.
import Class from "./class.js";
import Profile from "./profile.js";
import { REMOVED_KID_ID } from "./removedKid.js";
import { TEST_SENTENCES } from "../config/testAccounts.js";
import { LINE_TEST_STUDENT } from "../config/lineTestStudents.js";

// The kids of every paused family
export const pausedWriters = async () => {
  const families = await Class.find({ paused: true }, { _id: 1 }).lean();
  if (families.length === 0) return [];
  const kids = await Profile.find({ classId: { $in: families.map((family) => family._id) }, role: "kid" }, { _id: 1 }).lean();
  return kids.map((kid) => kid._id);
};

// Whether this writer's family is paused. Asked last before a teacher's
// decision, or its undo, is written.
export const writerIsPaused = async (author: unknown) => {
  const writer = await Profile.findOne({ _id: { $eq: author }, role: "kid" }, { classId: 1 }).lean();
  return writer?.classId ? (await Class.exists({ _id: writer.classId, paused: true })) !== null : false;
};

// Whether Scribbles may decide a sentence by this writer on its own. Never
// for a paused family's kid, the removed-kid stand-in (a teacher must look:
// models/removedKid.ts), a staging test account, or the line test's made-up
// students (the line test reads the settled steps and needs none applied).
// A sentence whose writer can't be told is left for a teacher too.
export const mayAutoDecide = async ({ author, GID }: { author: unknown; GID: string | undefined | null }) => {
  if (!author || !GID || GID === REMOVED_KID_ID || TEST_SENTENCES.test(GID) || LINE_TEST_STUDENT.test(GID)) return false;
  return !(await writerIsPaused(author));
};
