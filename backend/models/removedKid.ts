import Profile from "./profile.js";

// The stand-in author, "Removed kid". When a grown-up removes a kid,
// everything of the kid's is deleted but a waiting sentence held as
// worrying: the owner still has to look at it, so it moves to this profile
// until they have (spec/SPEC-family-sign-up.md, "Remove").
//
// One profile for the whole site. Its id fits no rule for a Google account
// (all digits), a kid ("kid-") or a test account ("test-"). It is a kid in
// no family with no secret words, so it can't sign in and is on no family's
// list.
export const REMOVED_KID_ID = "removed-kid";
export const REMOVED_KID_NAME = "Removed kid";

// The stand-in's sentences are told by their GID, like a test account's
export const notFromRemovedKid = { GID: { $ne: REMOVED_KID_ID } };

// The stand-in's profile, made the first time it's needed (never at
// start-up: nothing new appears while no kid has been removed). Two calls
// at once can both try to make it; the one that loses reads it. (That
// leans on the index that keeps ids apart, models/profile.ts. The contract
// check reports an id held by two profiles.)
export const removedKid = async () => {
  const find = () =>
    Profile.findOneAndUpdate(
      { id: REMOVED_KID_ID },
      { $setOnInsert: { firstName: REMOVED_KID_NAME, role: "kid" } },
      { upsert: true, returnDocument: "after" }
    );
  try {
    return await find();
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error;
    return await find();
  }
};
