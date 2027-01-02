// Feature flags: things that are still being tried out. Each one is off
// unless this backend's FEATURES setting names it, so production stays
// simple and staging can try them.
//
// FEATURES is a list of names with commas between them, written into .env by
// each deploy workflow (.github/scripts/reviewer-env.sh): staging's lists the
// features to try, production's is empty. The website asks GET /features
// once when it opens and shows only what is on (client/src/features.ts).
//
// To add a flag: add its name here, then use it on the website (and here, if
// the server does something for it). To try it, add its name to staging's
// FEATURES in .github/workflows/test-and-deploy-staging.yml.
//
// The AI reviewer has its own setting, REVIEWER_MODE (reviewer/settings.ts).
export const FEATURES = [
  // Sense words lit up in the gallery and on a picture's frame, with the
  // row of sense dots and the "find by sense" buttons
  "senseHighlights",
  // The sense buttons and Scribbles' sense tips on the Write page, and his
  // sense tip on the home page
  "senseCoach",
  // Parents sign up their kids, and kids get in with a code, a picked name
  // and secret words instead of with Google (spec/SPEC-family-sign-up.md).
  // Everything in that spec is off unless this is on.
  "classCodes",
  // The local helpers read a sentence held only for words that may be
  // innocent, and can clear it (tasks/second-look-plan.md). Off: every one of
  // those is a teacher's, and no AI reads it. Needs no button on the website.
  "secondLook",
] as const;

export type Feature = (typeof FEATURES)[number];

// What GET /features tells the website: not "secondLook", which is the
// server's own
export const SITE_FEATURES = FEATURES.filter((name): name is Exclude<Feature, "secondLook"> => name !== "secondLook");
export type Features = Record<Feature, boolean>;

// Which features are on here. A name FEATURES doesn't list is ignored.
export const features = (env: NodeJS.ProcessEnv = process.env): Features => {
  const on = new Set((env.FEATURES ?? "").split(",").map((name) => name.trim()));
  return Object.fromEntries(FEATURES.map((name) => [name, on.has(name)])) as Features;
};
