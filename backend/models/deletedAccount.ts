import { createHash } from "node:crypto";
import mongoose from "mongoose";

// A deleted grown-up account can't sign up again for 30 days. Only a
// scrambled copy of its Google account id is kept for that, and the
// database drops it by itself when the 30 days are up.
export const DELETED_DAYS = 30;

const deletedAccountSchema = new mongoose.Schema({
  idHash: { type: String, required: true, unique: true },
  at: { type: Date, default: Date.now, expires: DELETED_DAYS * 24 * 60 * 60 },
});

export const hashOfAccount = (googleId: string) => createHash("sha256").update(googleId).digest("hex");

const DeletedAccount = mongoose.model("DeletedAccount", deletedAccountSchema);

export default DeletedAccount;
