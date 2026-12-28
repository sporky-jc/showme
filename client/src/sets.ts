import type { TellSentence, TellSet } from "./api/types";

// The three sets of Tells, from the easiest to the hardest, in kids' words.
// Kids see no grades, and no "beginner": only a grown-up's page says those.
export const SETS: Record<TellSet, { name: string; about: string }> = {
  beginner: { name: "Starter", about: "Your senses, similes and sound words." },
  intermediate: { name: "Stretch", about: "Hyperbole, personification and alliteration." },
  advanced: { name: "Leap", about: "Metaphors, allusions and hidden feelings." },
};
export const SET_ORDER: readonly TellSet[] = ["beginner", "intermediate", "advanced"];

// The Tells of one set, in the list's order
export const tellsIn = (tells: readonly TellSentence[], set: TellSet) => tells.filter((tell) => tell.level === set);
