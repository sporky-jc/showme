import Class from "../models/class.js";
import Profile from "../models/profile.js";
import { isTestAccount } from "../config/testAccounts.js";
import { isOwnerEmail } from "../middlewares/owner.js";

// Who may pause a family (task 17), asked by the server on every call:
// - the test teacher (QA Wolf's browser tests): only a family whose
//   grown-up is a test account, so a test run never stops a real family;
// - otherwise only the site's owner, and only a family that isn't a test
//   one;
// - nobody else.
const pauserKind = async (userId: string | undefined) => {
  if (isTestAccount(userId)) return "test" as const;
  const user = await Profile.findOne({ id: { $eq: userId } }, { email: 1 }).lean<{ email?: string }>();
  return isOwnerEmail(user?.email) ? ("owner" as const) : null;
};

// Whether this signed-in teacher may pause any family at all
export const mayPauseAtAll = async (userId: string | undefined) => (await pauserKind(userId)) !== null;

// Which of these families this signed-in teacher may pause or unpause
export const familiesMayPause = async (userId: string | undefined, familyIds: unknown[]) => {
  const kind = familyIds.length > 0 ? await pauserKind(userId) : null;
  if (!kind) return new Set<string>();
  const families = await Class.find({ _id: { $in: familyIds } }, { owner: 1 }).lean();
  const grownUps = await Profile.find({ _id: { $in: families.map((family) => family.owner) } }, { id: 1 }).lean();
  const testGrownUps = new Set(grownUps.filter((grownUp) => isTestAccount(grownUp.id)).map((grownUp) => String(grownUp._id)));
  return new Set(
    families.filter((family) => testGrownUps.has(String(family.owner)) === (kind === "test")).map((family) => String(family._id))
  );
};
