import mongoose from "mongoose";

// A class: the kids who sign in with its code instead of with Google. Its
// kids are the profiles whose classId is its _id (models/profile.ts); a
// kid's grade is the class's.
const classSchema = new mongoose.Schema({
  // What kids type to find their class (utils/kidWords.ts)
  code: { type: String, required: true, unique: true },
  // The grown-up who made it: their profile
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "Profile", required: true, index: true },
  name: { type: String, required: true },
  grade: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});

const Class = mongoose.model("Class", classSchema);

// The most classes one grown-up can make, and the most kids in one
export const MAX_CLASSES = 20;
export const MAX_KIDS = 40;

export default Class;
