import Class from "./class.js";
import Profile from "./profile.js";
import { Sentence } from "./sentences.js";
import { isTestAccount } from "../config/testAccounts.js";

// A kid's daily writing budget (spec/SPEC-family-sign-up.md): how many times
// a kid may save in one Pacific day. A new sentence and an edit each count
// as one. It is smaller until someone in the kid's family has had a sentence
// approved, so a family nobody knows yet can't send much to be reviewed.
//
// The count is kept on the kid's profile, in the database, so every server
// sees the same number (the limits in middlewares/rateLimit.ts are kept in
// each server's memory, and only damp abuse).
export const SAVES_PER_DAY = 10;
export const SAVES_PER_DAY_NEW_FAMILY = 5;

// What a kid past their budget is told (POST and PATCH /MyPage)
export const BUDGET_SPENT = "That's a lot of saving for one day! Try again tomorrow.";

// The day in Pacific time, as "2026-12-05"
export const pacificDay = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);

// Whether anyone in the family has ever had a sentence approved. Once true
// it is written on the family and stays true, even if that sentence is
// edited or removed later.
const familyIsKnown = async (classId: unknown) => {
  const family = await Class.findById(classId, "hadApproved");
  if (!family) return false;
  if (family.hadApproved) return true;
  const kids = await Profile.find({ classId: family._id, role: "kid" }, "id").lean();
  const approved = await Sentence.exists({ approved: true, GID: { $in: kids.map((kid) => kid.id) } });
  if (!approved) return false;
  await Class.updateOne({ _id: family._id }, { $set: { hadApproved: true } });
  return true;
};

// Takes one save off a kid's budget for `today`. False when none is left.
// Each step is one write that checks and counts together, so saves sent at
// the same moment can't go past the budget.
//
// Only kids have a budget: Google students keep the limits they have, and
// so do the staging test accounts (a test parent's kids among them), which
// every run of the browser tests shares all day.
type Writer = { _id: unknown; id: string; role?: string | null; classId?: unknown };
const hasBudget = (user: Writer) => user.role === "kid" && !isTestAccount(user.id);

export const spendSave = async (user: Writer, today = pacificDay()) => {
  if (!hasBudget(user)) return true;
  // A new day starts the count again
  await Profile.updateOne({ _id: user._id, savesDay: { $ne: today } }, { $set: { savesDay: today, savesToday: 0 } });
  const spend = async (budget: number) =>
    (
      await Profile.updateOne(
        { _id: user._id, savesDay: today, savesToday: { $lt: budget } },
        { $inc: { savesToday: 1 } }
      )
    ).modifiedCount === 1;
  if (await spend(SAVES_PER_DAY_NEW_FAMILY)) return true;
  return (await familyIsKnown(user.classId)) && (await spend(SAVES_PER_DAY));
};

// Puts back a save that was taken on `day`, when the sentence wasn't saved
// after all
export const giveSaveBack = async (user: Writer, day: string) => {
  if (!hasBudget(user)) return;
  await Profile.updateOne({ _id: user._id, savesDay: day, savesToday: { $gt: 0 } }, { $inc: { savesToday: -1 } });
};
