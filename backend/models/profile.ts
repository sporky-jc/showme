import mongoose from "mongoose";
import { SETS, TECHNIQUES, YES_WORDS } from "../contract/api.js";

// Who a profile belongs to:
// - "googleStudent": a student who signs in with Google (how every student
//   signed in before class codes)
// - "kid": a student who signs in with a class code. No email, last name or
//   grade is kept for them, and the app makes their id
//   (config/kidAccounts.ts).
// - "grownUp": a parent, a teacher or the site's owner, who signs in with
//   Google
export const ROLES = ["googleStudent", "kid", "grownUp"] as const;
export type Role = (typeof ROLES)[number];

// The index that keeps two profiles from having the same email. Only
// profiles that have an email are in it, so any number can have none.
export const EMAIL_INDEX = "email_when_set";
// The index it replaces (see prepareProfiles): it counted a missing email as
// an email too, so only one profile could have had none.
export const OLD_EMAIL_INDEX = "email_1";
// The index that keeps two profiles from having the same id, and finds a
// profile by its id without reading them all
export const ID_INDEX = "id_one_each";

// User profile Schema
const profileSchema = new mongoose.Schema({
  // The Google account's id ("sub"), or a kid's app-made id
  // (config/kidAccounts.ts). Profiles are found by it and login tokens carry
  // it, so a profile can't be saved without one.
  id: {
    type: String,
    required: true,
    index: { name: ID_INDEX, unique: true },
  },
  // A grown-up who signs up has none: only their Google account id and
  // email are kept (controllers/auth.ts). Everyone else has one.
  firstName: {
    type: String,
    required: function (this: { role?: string }) {
      return this.role !== "grownUp";
    },
  },
  lastName: {
    type: String,
  },
  grade: {
    type: String,
  },
  // Kids who sign in with a class code have none
  email: {
    type: String,
    index: {
      name: EMAIL_INDEX,
      unique: true,
      partialFilterExpression: { email: { $type: "string" } },
    },
  },
  // A kid's class (models/class.ts), and the three secret words they sign in
  // with. The secret is stored readable on purpose, not hashed: the class's
  // owner looks it up when a kid forgets it. It opens only a notebook with
  // a picked name, no real name or email. Never read unless asked for
  // (select: false), so it can't ride along in another answer.
  classId: { type: mongoose.Schema.Types.ObjectId, ref: "Class", index: true },
  secret: { type: String, select: false },
  // Wrong secret words in a row, and when the next try may come
  // (controllers/kidLogin.ts). Kept here, not in a server's memory.
  wrongTries: { type: Number, default: 0 },
  tryAgainAt: { type: Date },
  // The same, for tries from a device that knows the kid: a count of its
  // own, so wrong tries from anywhere else never hold the kid's own device up
  knownWrongTries: { type: Number, default: 0 },
  knownTryAgainAt: { type: Date },
  // The devices that know this kid (config/session.ts): for each, a
  // scrambled copy of the key in that device's cookie, the date it lasts
  // until, and who set it up. Emptying the list ends every device at once.
  devices: [
    {
      _id: false,
      keyHash: { type: String, required: true },
      until: { type: Date, required: true },
      by: { type: String, enum: ["grownUp", "kid"], required: true },
    },
  ],
  // A kid's saves today, and which Pacific day "today" is
  // (models/writingBudget.ts). Kept here, not in a server's memory.
  savesDay: { type: String },
  savesToday: { type: Number, default: 0 },
  // Whether the kid has ever signed in. Until then their grown-up can
  // "Pick another name" (controllers/classes.ts).
  signedIn: { type: Boolean, default: false },
  // "Keep this notebook private": a device that knows the kid still asks
  // for their secret words
  keepPrivate: { type: Boolean, default: false },
  // Profiles saved before roles existed get theirs from prepareProfiles
  role: {
    type: String,
    enum: ROLES,
    default: "googleStudent",
  },
  dateJoined: {
    type: Date,
    default: Date.now,
  },
  ownSentences: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Sentence",
    },
  ],
  isAdmin: {
    type: Boolean,
    default: false,
  },
  // The refreshers the student has seen, so each opens by itself only once
  // (PUT /Login/refreshers/:technique). Kept here, not in the browser:
  // students share school devices.
  seenRefreshers: [{ type: String, enum: TECHNIQUES }],
  // The set of Tells the student starts at (PUT /Login/set). None until they,
  // or their grown-up, choose one.
  startSet: { type: String, enum: SETS },
  // How many times "Forget me on this computer" took a device off this
  // kid's list (none yet: no field). A kid's session carries the count it
  // started with, and can only make a device known while the count is
  // still that (controllers/kidLogin.ts).
  // Only ever a number or missing, never null.
  forgets: { type: Number },
  // Removing a kid (controllers/removeKid.ts): when their grown-up's
  // "Remove" is due, 7 days after the press, and when a run of the timed
  // step took the removal up. Once taken up it only goes forward.
  removeAt: { type: Date, index: { sparse: true } },
  removingSince: { type: Date },
  // The yes a grown-up said when they signed up (controllers/auth.ts): when,
  // and which version of the words they saw (contract/api.ts). Made with the
  // profile and never changed. None on a profile from before it was saved.
  saidYes: {
    at: { type: Date },
    words: { type: String, enum: YES_WORDS },
  },
  // "Delete my account" (controllers/deleteAccount.ts), for a grown-up:
  // when it is due, 7 days after the press, and when a run of the timed
  // step took it up. Once taken up it only goes forward.
  deleteAt: { type: Date, index: { sparse: true } },
  deletingSince: { type: Date },
  // The same press for a student who signs in with Google
  // (controllers/deleteStudent.ts) uses both, and while it is carried out:
  // the ids of their deleted sentences, and when the first clean-up was done
  deleteNotes: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
  deleteCleanedAt: { type: Date },
  // Written into every login token. Logging out adds 1, so every token
  // issued before that (including stolen copies) stops matching.
  tokenVersion: {
    type: Number,
    default: 0,
  },
});

const Profile = mongoose.model("Profile", profileSchema);

// A profile's fields, as TypeScript reads them from the schema above
export type ProfileFields = mongoose.InferSchemaType<typeof profileSchema>;

// Run once each time a server starts, after it connects (index.ts). Safe to
// run again and again, and by several servers at once.
export const prepareProfiles = async () => {
  // Profiles from before roles: teachers are grown-ups, everyone else is a
  // student who signs in with Google. Only fills in a missing role. First,
  // so roles never wait on an index.
  await Profile.updateMany({ role: { $exists: false }, isAdmin: true }, { $set: { role: "grownUp" } });
  await Profile.updateMany({ role: { $exists: false } }, { $set: { role: "googleStudent" } });

  // Swap the old email index for the new one. The new one first, so emails
  // stay checked the whole time; a database too old to hold both at once
  // refuses that, so it's built again once the old one is gone.
  await Profile.createIndexes().catch(() => {});
  // (Another server may drop it first: then there's nothing left to drop)
  await Profile.collection.dropIndex(OLD_EMAIL_INDEX).catch(() => {});
  // Builds what is still missing, the id index too. If one can't be built
  // (two profiles with one id), the others still are, and this throws: the
  // server logs it and goes on (index.ts).
  await Profile.createIndexes();
};

export default Profile;
