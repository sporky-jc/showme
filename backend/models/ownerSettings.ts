import mongoose from "mongoose";

// The site owner's settings (Owner settings on the Teacher page, only the
// owner sees them: middlewares/owner.ts). One document, read where each
// setting is used, so a change takes effect with no deploy. Stage A6 of
// tasks/sense-words-plan.md. Two feature flags, both off until the owner
// turns them on:
//
// - senseTagger: whether the sense tagger (tagger/queue.ts) runs, at each
//   10-minute scheduled run. It also needs the Cloudflare keys, set by the
//   deploy; without them it stays off whatever this says. It only saves
//   tags: nobody sees them while showAiHighlights is off.
// - showAiHighlights: whether the Gallery sends kids the saved tags (GET
//   /Collections, controllers/routes.ts), from the next page load. Off, kids
//   see the word list's highlights only, as before the tagger.
//
// So the tagger can be measured on real sentences in the background, and
// released, or taken back, with one switch.
//
// No document yet, or one that can't be read, means everything off.
const SETTINGS_ID = "owner";

const ownerSettingsSchema = new mongoose.Schema({
  _id: { type: String, default: SETTINGS_ID },
  senseTagger: { type: Boolean, default: false, required: true },
  showAiHighlights: { type: Boolean, default: false },
  // When each was last turned on or off, for the panel
  senseTaggerChangedAt: { type: Date },
  showAiHighlightsChangedAt: { type: Date },
  // The most new grown-ups who may sign up in one Pacific day
  // (models/signUpDay.ts). Never set: SIGN_UP_CEILING. 0 closes sign-up.
  signUpCeiling: { type: Number },
  // "Scribbles decides" (tasks/decide-mode-plan.md, PR 3 adds the panel):
  // whether Scribbles applies its own plain decisions where the deploy's
  // REVIEWER_MODE is "decide" (reviewer/apply.ts). "off" until the owner
  // turns it on; "limit" when Scribbles stopped itself after too many
  // decisions in an hour (only the owner clears it). Its time is written in
  // the same write as every change, so only versions the line settled after
  // it are applied.
  autoDecide: { type: String, enum: ["off", "on", "limit"] },
  autoDecideChangedAt: { type: Date },
});

export const OwnerSettings = mongoose.model("OwnerSettings", ownerSettingsSchema);

export type AutoDecide = { state: "off" | "on" | "limit"; changedAt?: Date };

// The "Scribbles decides" switch as stored. Nothing stored, or anything but
// "on" and "limit", is off. A read that fails throws: the caller counts that
// as off (reviewer/apply.ts).
export const readAutoDecide = async (): Promise<AutoDecide> => {
  const stored = await OwnerSettings.findById(SETTINGS_ID, { autoDecide: 1, autoDecideChangedAt: 1 }).lean<{ autoDecide?: string; autoDecideChangedAt?: Date }>();
  const state = stored?.autoDecide === "on" || stored?.autoDecide === "limit" ? stored.autoDecide : "off";
  return { state, ...(stored?.autoDecideChangedAt ? { changedAt: stored.autoDecideChangedAt } : {}) };
};

// Scribbles stops itself (the hourly limit): "on" becomes "limit", with its
// time, in one write. An "off" the owner chose stays off. Says whether it
// changed anything.
export const stopAutoDecideAtLimit = async (now: Date) => {
  const { modifiedCount } = await OwnerSettings.updateOne(
    { _id: SETTINGS_ID, autoDecide: "on" },
    { $set: { autoDecide: "limit", autoDecideChangedAt: now } }
  );
  return modifiedCount === 1;
};

export const OWNER_FLAGS = ["senseTagger", "showAiHighlights"] as const;
export type OwnerFlag = (typeof OWNER_FLAGS)[number];

// The daily ceiling on new sign-ups: what it is until the owner changes it,
// and the most it can be set to
export const SIGN_UP_CEILING = 50;
export const SIGN_UP_CEILING_MOST = 500;

export type StoredOwnerSettings = Record<OwnerFlag, boolean> &
  Partial<Record<`${OwnerFlag}ChangedAt`, Date>> & { signUpCeiling: number };

type StoredDocument = Partial<Record<OwnerFlag, unknown> & Record<`${OwnerFlag}ChangedAt`, Date>> & {
  signUpCeiling?: unknown;
};

const isCeiling = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= SIGN_UP_CEILING_MOST;

export const readOwnerSettings = async (): Promise<StoredOwnerSettings> => {
  const stored = await OwnerSettings.findById(SETTINGS_ID).lean<StoredDocument>();
  const settings = {} as StoredOwnerSettings;
  for (const flag of OWNER_FLAGS) {
    // Only a stored true is on
    settings[flag] = stored?.[flag] === true;
    const changedAt = stored?.[`${flag}ChangedAt`];
    if (changedAt) settings[`${flag}ChangedAt`] = changedAt;
  }
  // Only a stored whole number in range counts
  settings.signUpCeiling = isCeiling(stored?.signUpCeiling) ? stored.signUpCeiling : SIGN_UP_CEILING;
  return settings;
};

// Turns the given flags on or off, noting when, sets the sign-up ceiling if
// one is given, and leaves the others as they are
export const saveOwnerSettings = async (
  changes: Partial<Record<OwnerFlag, boolean>> & { signUpCeiling?: number; autoDecide?: "on" | "off" }
) => {
  const now = new Date();
  const set: Record<string, boolean | Date | number | string> = {};
  if (isCeiling(changes.signUpCeiling)) set.signUpCeiling = changes.signUpCeiling;
  // "Scribbles decides", with its time in the same write: only versions the
  // line settles after it are applied (reviewer/apply.ts)
  if (changes.autoDecide === "on" || changes.autoDecide === "off") {
    set.autoDecide = changes.autoDecide;
    set.autoDecideChangedAt = now;
  }
  for (const flag of OWNER_FLAGS) {
    const on = changes[flag];
    if (typeof on !== "boolean") continue;
    set[flag] = on;
    set[`${flag}ChangedAt`] = now;
  }
  if (Object.keys(set).length > 0) await OwnerSettings.updateOne({ _id: SETTINGS_ID }, { $set: set }, { upsert: true });
  return readOwnerSettings();
};

// Whether kids see the AI highlights. Off when the settings can't be read:
// a database hiccup hides the AI highlights rather than the Gallery.
export const aiHighlightsShown = async () => {
  try {
    return (await readOwnerSettings()).showAiHighlights;
  } catch {
    return false;
  }
};

// The weekly measure's switch ("Measure the sense tagger", Stage A7 of
// tasks/sense-words-plan.md, scripts/switch-off-ai-highlights.ts): turns AI
// highlights for kids off when the measure fails, and nothing else. It
// can't turn anything on; turning them back on is always the owner's press.
// Says whether they were on, for the run's summary.
export const switchOffAiHighlights = async (): Promise<{ wasOn: boolean }> => {
  const { modifiedCount } = await OwnerSettings.updateOne(
    { _id: SETTINGS_ID, showAiHighlights: true },
    { $set: { showAiHighlights: false, showAiHighlightsChangedAt: new Date() } }
  );
  return { wasOn: modifiedCount === 1 };
};
