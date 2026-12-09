import mongoose from "mongoose";

// A family: a grown-up's kids together, who get in with its code instead of
// with Google (spec/SPEC-family-sign-up.md). Its kids are the profiles whose
// classId is its _id (models/profile.ts). The collection is still called
// Class, from when only the owner could make one.
const classSchema = new mongoose.Schema({
  // What kids type first to find their family (utils/kidWords.ts)
  code: { type: String, required: true, unique: true },
  // The grown-up it belongs to: their profile
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "Profile", required: true },
  // The grown-up's one family: every grown-up has exactly one of these (the
  // index below sees to it). Only the owner may have others besides, one for
  // each home they look after.
  main: { type: Boolean, default: false },
  // How many kids it has, kept here so the most-kids rule can be checked
  // and counted in one step (controllers/classes.ts). Families from before
  // this have none until their next new kid.
  kidCount: { type: Number },
  // Someone in the family has had a sentence approved: from then on its
  // kids get the full daily writing budget (models/writingBudget.ts)
  hadApproved: { type: Boolean, default: false },
  // The owner paused this family: no way in works for its kids, they can't
  // write, and the Teacher page leaves their sentences out (task 17)
  paused: { type: Boolean, default: false },
  // The live number from the grown-up, if any (utils/familyNumber.ts): only
  // a scrambled copy of it, when it stops working, whether the device keeps
  // the kids ("ours") or not ("once"), the kids it is for, and the tries it
  // has had. Using it, or a new one, removes it.
  number: {
    type: new mongoose.Schema(
      {
        hash: { type: String, required: true },
        until: { type: Date, required: true },
        kind: { type: String, enum: ["once", "ours"], required: true },
        kidIds: { type: [String], required: true },
        tries: { type: Number, default: 0 },
      },
      { _id: false }
    ),
  },
  // The last number died from wrong tries: My kids says so, until "New
  // code" or the next number
  numberDied: { type: Boolean, default: false },
  // Only on classes made before families: unused now
  name: { type: String },
  grade: { type: String },
  createdAt: { type: Date, default: Date.now },
});

classSchema.index({ owner: 1 });
// One main family for each grown-up, even when two requests make it at once
classSchema.index({ owner: 1 }, { name: "one_main_family", unique: true, partialFilterExpression: { main: true } });

const Class = mongoose.model("Class", classSchema);

// The most kids a parent's family holds. The site's owner looks after kids
// from many homes, so the owner's families hold more.
export const MAX_KIDS = 6;
export const MAX_KIDS_OWNER = 40;

// A number from the grown-up: how long it works, and how many tries it gets
// (right or wrong) before it is dead
export const NUMBER_MINUTES = 30;
export const NUMBER_TRIES = 5;

export default Class;
