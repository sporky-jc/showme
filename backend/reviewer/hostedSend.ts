// What may be sent to the hosted model, in one place for the hosted step
// (hosted.ts) and the line (line.ts, factsFor), so neither imports the
// other.
import { HIDDEN, hasContactDetails, hasNameDetails, hasZipOrDate, hideContactDetails } from "./rules.js";

// Failed tries on one version before it's left to wait out its time (a
// worry then reaches a teacher; a writing tie Scribbles decides goes to one
// at once)
export const HOSTED_TRIES = 2;

// What would be sent of a Show: contact details and names hidden first,
// and "held" if our own check still finds one (then nothing is sent). Ages
// and phrases ("my name is [hidden]", "on discord") are sent: they're how
// a worry is seen.
export const prepareShow = (show: string): { show: string; marks: number } | "held" => {
  const hidden = hideContactDetails(show);
  if (hasContactDetails(hidden) || hasZipOrDate(hidden) || hasNameDetails(hidden)) return "held";
  return { show: hidden, marks: hidden.split(HIDDEN).length - 1 };
};
