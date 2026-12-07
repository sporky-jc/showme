import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { jwtSecret } from "../config/session.js";
import { NUMBER_MINUTES, NUMBER_TRIES } from "../models/class.js";

// A number from the grown-up (spec/SPEC-family-sign-up.md): 6 digits a kid
// types to get in with no secret words. Only a scrambled copy is kept. Six
// digits are few enough to try them all against a plain hash, so the copy
// is made with the server's secret, and the family's id is mixed in, so the
// same number for two families is stored differently.

export const newNumber = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

export const numberHash = (familyId: unknown, digits: string) =>
  createHmac("sha256", jwtSecret()).update(`${String(familyId)}:${digits}`).digest("hex");

export const sameHash = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export const numberUntil = () => new Date(Date.now() + NUMBER_MINUTES * 60 * 1000);

// What My kids may know of a family's number: whether one works now, until
// when, and whether the last one died from wrong tries. Never the number.
export const numberState = (family: {
  number?: { until: Date; tries?: number | null } | null;
  numberDied?: boolean | null;
}) => {
  const live = !!family.number && family.number.until.getTime() > Date.now() && (family.number.tries ?? 0) < NUMBER_TRIES;
  return live ? { live, until: family.number!.until, died: false } : { live: false, died: family.numberDied === true };
};
