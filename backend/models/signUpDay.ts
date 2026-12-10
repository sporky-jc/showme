import mongoose from "mongoose";
import { pacificDay } from "./writingBudget.js";

// How many new grown-ups signed up each Pacific day (spec/SPEC-family-sign-up.md:
// the daily ceiling on new families). One small document a day, the day as
// its id ("2026-12-09"). It holds counts only: no ids and no emails. The
// count is in the database so every server sees the same number.
//
// The ceiling itself is the owner's setting (models/ownerSettings.ts).
const KEPT_DAYS = 60;

const signUpDaySchema = new mongoose.Schema({
  _id: { type: String },
  signUps: { type: Number, default: 0 },
  // When the log line for the day's first refusal was written
  toldAt: { type: Date },
  // Old days are deleted by themselves
  at: { type: Date, default: Date.now, expires: KEPT_DAYS * 24 * 60 * 60 },
});

const SignUpDay = mongoose.model("SignUpDay", signUpDaySchema);
export default SignUpDay;

// What a grown-up reads on the sign-up step when the day is full
export const SIGN_UP_FULL = "Sign-up is full for today. Please come back tomorrow.";

const isDuplicate = (error: unknown) => (error as { code?: number }).code === 11000;

// Takes one of today's places. Answers the day it was taken from, or null
// when the day is full. Two steps: make sure the day's record is there, then
// one write that checks and counts together, so sign-ups that arrive at the
// same moment can't go past the ceiling (and a ceiling of 0 lets nobody in).
export const takePlace = async (ceiling: number, now = new Date()): Promise<string | null> => {
  const day = pacificDay(now);
  try {
    await SignUpDay.updateOne({ _id: day }, { $setOnInsert: { signUps: 0, at: now } }, { upsert: true });
  } catch (error) {
    // Two requests made the day's record at once: it is there
    if (!isDuplicate(error)) throw error;
  }
  const { modifiedCount } = await SignUpDay.updateOne({ _id: day, signUps: { $lt: ceiling } }, { $inc: { signUps: 1 } });
  return modifiedCount === 1 ? day : null;
};

// Gives a place back to the day it was taken from, when the account wasn't
// made after all. Never below nothing.
export const givePlaceBack = async (day: string) => {
  await SignUpDay.updateOne({ _id: day, signUps: { $gt: 0 } }, { $inc: { signUps: -1 } });
};

export const signUpsToday = async (now = new Date()) =>
  (await SignUpDay.findById(pacificDay(now)).lean<{ signUps?: number }>())?.signUps ?? 0;

// True once a day: for the first sign-up refused that day, so one log line
// says the ceiling was reached (controllers/auth.ts)
export const firstRefusalToday = async (now = new Date()) =>
  (await SignUpDay.updateOne({ _id: pacificDay(now), toldAt: { $exists: false } }, { $set: { toldAt: now } }))
    .modifiedCount === 1;
