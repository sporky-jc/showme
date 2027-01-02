// The API's contract: what each request to the backend may hold, and what
// each answer holds. One definition, used on both sides:
// - The server checks every request body against it (controllers/). Only
//   the fields listed here reach the code; zod drops anything else.
// - The website imports its types (client/src/api/types.ts), so TypeScript
//   checks that the website sends and reads these same shapes.
//
// The website only ever imports *types* from here (`import type`), and types
// disappear when it's built: neither this code nor zod is sent to browsers.
// So this file imports nothing but zod, the reviewer's fixed lists (its
// tips, verdicts, reasons, modes and longest sentence) and the list of Tell
// sentences, none of which import anything but zod and types.
import { z } from "zod";
import { PRAISE, TIP_IDS, TIPS } from "../reviewer/tips.js";
import { MAX_CHARACTERS, REASONS, REVIEWER_MODES, SUGGESTION_SOURCES, TRAIL_CHECKS, TRAIL_QUESTIONS, TRAIL_SAID, VERDICTS } from "../reviewer/contract.js";
import { MECHANICS } from "../reviewer/mechanics.js";
import { tellForTitle } from "../public/tellList.js";
import { SENSE_KEYS } from "../tagger/senseTags.js";
import { SITE_FEATURES } from "../config/features.js";

// ---- Requests --------------------------------------------------------------

// What a refused request is told. The website and the tests rely on these.
const BLANK_SHOW = "The show sentence can't be empty";
export const SHOW_TOO_LONG = `The show sentence can't be longer than ${MAX_CHARACTERS} characters`;
const TITLE_NOT_TEXT = "The title must be text";
export const UNKNOWN_DAY = "Unknown day";
const INVALID_ID = "Invalid sentence id";

// A show sentence must be text with something besides spaces and line breaks,
// so a blank one can't use up a day or wipe out a written one, and no longer
// than any Show sentence (the reviewer holds anything longer, see
// reviewer/rules.ts). (The website checks this too, but anyone can send
// requests straight to the server.) Spaces and line breaks at either end are
// trimmed before it's checked and saved.
const showSentence = z
  .string({ error: BLANK_SHOW })
  .trim()
  .min(1, { error: BLANK_SHOW })
  .max(MAX_CHARACTERS, { error: SHOW_TOO_LONG });

// POST /MyPage: a student's sentence for a new day. Who wrote it, when, and
// whether it's approved are set by the server, never taken from the request.
// So is its Tell sentence: the server looks it up from the day (see
// tellForTitle in public/tellList.ts), so the title must be a day the list
// has: "day1", "t-bacon-pan", ... The website still sends the `tell` it shows, so a
// website build can run against a backend from before this check (a pull
// request's preview runs against the staging backend), but the server never
// uses it.
// (`show` comes first, so a blank sentence is the problem reported first.)
// `from`: who the page that sent it belongs to (their id). A kid's page
// always says it; the server refuses a save whose `from` isn't who is signed
// in, so with two kids in two tabs one kid's sentence can't land in the
// other's notebook (controllers/routes.ts).
const writerId = z.string().max(60).optional();

export const NewSentenceBody = z.object({
  from: writerId,
  show: showSentence,
  title: z
    .string({ error: TITLE_NOT_TEXT })
    .refine((title) => tellForTitle(title) !== undefined, { error: UNKNOWN_DAY }),
  tell: z.string().optional(), // ignored: see above
});

// A sentence's id, sent as text: 24 hexadecimal digits. Ids from a request go
// into database queries, so anything else (like the object {"$ne": null},
// which MongoDB reads as "any sentence") is refused.
const sentenceId = z
  .string({ error: INVALID_ID })
  .regex(/^[0-9a-f]{24}$/i, { error: INVALID_ID });

// PATCH /MyPage: new text for one of the student's own sentences, picked by
// its title (its day) and its id. The title goes into a database query, so it must be plain text:
// an object like {"$gt": ""} would be read by MongoDB as "any title". Only the
// show sentence changes: its Tell stays the one stored with it.
// `_id`: which sentence, since a student may have two old ones for one day.
// Only a page loaded before pages sent it leaves it out.
export const EditSentenceBody = z.object({
  from: writerId,
  _id: sentenceId.optional(),
  title: z.string({ error: TITLE_NOT_TEXT }),
  show: showSentence,
});

// PATCH /Admin: an admin's decision on a sentence in the review queue. The id
// goes into a database query, so it must be a real id written as text (24
// hexadecimal digits): an object like {"$ne": null} would be read as "any
// sentence".
// createdAt is the sentence's date as the reviewer's page got it. Editing a
// sentence gives it a new date, so the decision only counts if the sentence
// still has this one: the reviewer approves the words they read, never words
// the student changed after their page loaded.
export const REVIEW_STALE =
  "This sentence changed or was already reviewed. Here is the latest list.";
export const ReviewBody = z.object({
  sentence: z.object(
    {
      _id: sentenceId,
      createdAt: z.iso.datetime({ error: "The sentence's date is missing" }),
    },
    { error: INVALID_ID }
  ),
  status: z.enum(["approve", "redo"], {
    error: "The status must be approve or redo",
  }),
  // With "redo": the tip the student sees with it, from Scribbles' list
  // (reviewer/tips.ts), or none. Only ever an id: the words a student reads
  // come from the list, never from a request. (An approval always gets the
  // praise tip, whatever is sent.)
  tip: z.enum(TIP_IDS, { error: "Unknown tip" }).nullable().optional(),
}).refine(({ status, tip }) => !(status === "redo" && tip === PRAISE), {
  error: "The praise tip only goes with an approval",
  path: ["tip"],
});

// PATCH /Admin/undo: an admin takes back a decision, so the sentence waits
// for review again: "approve" takes an approved sentence out of the gallery,
// "redo" takes back a "Try again". Like ReviewBody's, the id must be a real
// id written as text, and the date the one the teacher's page showed: the
// decision is taken back only if the sentence still has that decision and
// the words the teacher saw, never after the student has edited it.
export const UNDO_STALE =
  "This sentence changed or its decision was already taken back. Here is the latest list.";
// PATCH /Admin/undo for a paused family's sentence (task 17): the decision
// stands until the unpause. No period: the page adds it.
export const UNDO_PAUSED = "This family is paused. Unpause it to take this back";
export const UndoBody = z.object({
  sentence: z.object(
    {
      _id: sentenceId,
      createdAt: z.iso.datetime({ error: "The sentence's date is missing" }),
    },
    { error: INVALID_ID }
  ),
  // The decision being taken back
  status: z.enum(["approve", "redo"], {
    error: "The status must be approve or redo",
  }),
});

// PATCH /Admin/reviewer: pause Scribbles, the scheduled reviewer, or turn
// him back on, from the Teacher page (models/reviewerSwitch.ts). Only ever
// true or false: the switch can pause him, never switch on a mode the
// deploy didn't (REVIEWER_MODE).
export const ReviewerSwitchBody = z
  .object({
    paused: z.boolean({ error: "paused must be true or false" }).optional(),
    // Which suggestions the cards show: the old reviewer's, the review
    // line's, or the deploy's default again
    suggestionsFrom: z.enum([...SUGGESTION_SOURCES, "default"], { error: "suggestionsFrom must be old, line or default" }).optional(),
  })
  .refine((body) => body.paused !== undefined || body.suggestionsFrom !== undefined, { error: "Say which setting to change" });

// PATCH /Admin/owner (the site's owner only): turns the sense tagger on or
// off
export const OwnerSettingsBody = z
  .object({
    senseTagger: z.boolean({ error: "senseTagger must be true or false" }).optional(),
    showAiHighlights: z.boolean({ error: "showAiHighlights must be true or false" }).optional(),
    // The most new sign-ups in one day; 0 closes sign-up
    signUpCeiling: z
      .number({ error: "signUpCeiling must be a whole number from 0 to 500" })
      .int({ error: "signUpCeiling must be a whole number from 0 to 500" })
      .min(0, { error: "signUpCeiling must be a whole number from 0 to 500" })
      .max(500, { error: "signUpCeiling must be a whole number from 0 to 500" })
      .optional(),
    // "Scribbles decides" (tasks/decide-mode-plan.md): the owner turns it on
    // or off. "on" also clears the limit. Only Scribbles sets "limit".
    autoDecide: z.enum(["on", "off"], { error: "autoDecide must be on or off" }).optional(),
  })
  .refine(
    (body) =>
      body.senseTagger !== undefined || body.showAiHighlights !== undefined || body.signUpCeiling !== undefined || body.autoDecide !== undefined,
    { error: "Say which setting to change" }
  );

// A family's id and a kid's id, from the address of a /Family route. Both
// go into database queries, so, like a sentence's id, each must be a real id
// written as text. (A test parent's kids' ids start "test-": see
// config/kidAccounts.ts.)
export const FamilyIdParam = z.string({ error: "Invalid family id" }).regex(/^[0-9a-f]{24}$/i, { error: "Invalid family id" });
export const KidIdParam = z.string().regex(/^(test-)?kid-[0-9a-f-]{36}$/, { error: "Invalid kid id" });

// PUT and DELETE /Collections/:id/like: the sentence to like or unlike, from
// the address. It goes into a database query, so, like ReviewBody's, it
// must be a real id written as text.
export const SentenceIdParam = sentenceId;

// A sentence's look in the gallery, picked by its author once it's approved
// (PUT /MyPage/:id/look): the color of the frame around its picture. Every
// card has a frame: one with no pick shows the first, DEFAULT_FRAME.
export const FRAMES = ["violet", "coral", "teal", "sun"] as const;
export const DEFAULT_FRAME: (typeof FRAMES)[number] = "violet";
const NOT_A_FRAME = "Pick one of the frames";
export const Look = z.object({
  frame: z.enum(FRAMES, { error: NOT_A_FRAME }),
});

// POST /auth: the ID token Google's sign-in button gave the website
// With the classCodes feature on, a grown-up signing up also sends
// `signUp: true` (they came through the sign-up page; anything but `true`
// counts as not sent) and `saidYes`: which version of the words they read
// and ticked yes to. The words are the page's (client/src/saidYes.ts), each
// version named by its day, newest last. An unknown one counts as no yes.
export const YES_WORDS = ["2026-12-26"] as const;
const onlyTrue = z.literal(true).optional().catch(undefined);
export const LoginBody = z.object({
  token: z.string().min(1),
  signUp: onlyTrue,
  saidYes: z.enum(YES_WORDS).optional().catch(undefined),
  // The token from the sign-up step's "are you a person" check
  // (controllers/turnstile.ts). A page built before the check sends none,
  // and is told the check's words.
  check: z.string().max(2048).optional(),
});

// POST /auth/class: the family's code a kid typed. Small letters, spaces
// and dashes don't matter. Anything that isn't text is no family's code.
export const FamilyCodeBody = z.object({
  code: z.string().max(40).transform((code) => code.replace(/[^a-z0-9]/gi, "").toUpperCase()),
});
// POST /auth/kid: the code again, the kid they tapped, and the secret words
// they typed. Capitals and extra spaces in the words don't matter.
export const KidLoginBody = FamilyCodeBody.extend({
  kidId: z.string().max(60),
  secret: z.string().max(200).transform((secret) => secret.trim().toLowerCase().split(/\s+/).join(" ")),
});

// POST /auth/tap: the kid whose name was tapped on a device that knows
// them, with their secret words if their notebook is kept private
export const TapBody = z.object({
  kidId: z.string().max(60),
  secret: z
    .string()
    .max(200)
    .transform((secret) => secret.trim().toLowerCase().split(/\s+/).join(" "))
    .optional(),
});

// POST /Family/:id/start: a start code for a kid, or for brothers and
// sisters who share a device. "once": one kid gets in, and the device
// remembers nothing. "ours": the kids (one or more) are known on the device
// from then on.
export const StartRequestBody = z
  .object({
    kind: z.enum(["once", "ours"], { error: "Pick our own device or a school one" }),
    kidIds: z.array(KidIdParam).min(1, { error: "Pick a kid" }).max(40),
  })
  .refine((body) => new Set(body.kidIds).size === body.kidIds.length, { error: "Each kid once" })
  .refine((body) => body.kind === "ours" || body.kidIds.length === 1, { error: "A school device is for one kid" });

// POST /auth/test, the staging-only login for automated browser tests (see
// controllers/testLogin.ts). Anything but `fresh: true` means "keep the test
// account's sentences", as it always has.
export const TestLoginBody = z.object({
  secret: z.string().min(1),
  role: z.string(),
  fresh: z.boolean().optional().catch(undefined),
  // "new": the test student hasn't seen any refresher, so the first one
  // opens by itself (to test that). Anything else: they've seen them all,
  // so no refresher opens by itself over a test's page.
  refreshers: z.enum(["new", "seen"]).optional().catch(undefined),
  // "new": nobody has chosen a set for the test student yet. Anything else:
  // they start at the beginning, chosen, so no test is asked to choose.
  set: z.enum(["new", "chosen"]).optional().catch(undefined),
});

// ---- Answers ---------------------------------------------------------------
// What each answer holds, and all it holds: the server sends every answer
// through these (utils/answer.ts), so a field a document has but the
// contract doesn't list (a profile's login details, a sentence's GID) never
// leaves the server.

// What a Tell sentence asks the student to use: the five senses, or a figure
// of speech (backend/public/tellList.ts)
export const TECHNIQUES = [
  "senses",
  "simile",
  "metaphor",
  "personification",
  "onomatopoeia",
  "hyperbole",
  "alliteration",
  "allusion",
] as const;

// PUT /Login/refreshers/:technique: the refresher the student just saw
export const TechniqueParam = z.enum(TECHNIQUES, { error: "Unknown technique" });

// The three sets of Tells, from the easiest to the hardest. On screen: Starter,
// Stretch and Leap (client/src/sets.ts).
export const SETS = ["beginner", "intermediate", "advanced"] as const;

// PUT /Login/set: the set this student wants to start at. `from` is whose page
// it is, as with a sentence: on a shared computer someone else may be signed in
// by now, and the choice must not land on them.
export const SetBody = z.object({
  set: z.enum(SETS, { error: "Unknown set" }),
  from: z.string({ error: "Say who this is for" }),
});

// A story or hero an allusion Tell gives to pick from, and a few words on why
// it fits
export const Pick = z.object({ name: z.string(), why: z.string() });

// GET /: a tell sentence (backend/public/tellList.ts)
export const TellSentence = z.object({
  key: z.number(),
  // Its permanent id: a student's sentence names its Tell by it (the
  // sentence's title). The first 35 are "day1".."day35".
  id: z.string(),
  technique: z.enum(TECHNIQUES),
  // The set it is in. Optional to the website only: a list saved in the
  // browser before there were sets has none.
  level: z.enum(SETS).optional(),
  title: z.string(), // "Day 1"
  tell: z.string(),
  image: z.string(), // its picture on the Collections page
  // On a Tell that asks for an allusion: the child uses one of these
  // (tasks/allusion-picks-plan.md)
  picks: z.array(Pick).optional(),
});

// The signed-in user: GET /Login, and POST /auth as { user }
export const User = z.object({
  id: z.string(), // the Google account's id, or a kid's app-made id
  // A grown-up who signed up has none (an old profile might hold null)
  firstName: z
    .string()
    .nullable()
    .transform((name) => name ?? undefined)
    .optional(),
  // Not required by the database: accounts made before last names were
  // saved, or whose Google account has none, may not have one. An old
  // account might hold null instead; that's sent as no last name.
  lastName: z
    .string()
    .nullable()
    .transform((name) => name ?? undefined)
    .optional(),
  // Only a student who signs in with Google is sent their own. Kids have
  // none, and a grown-up's is never sent in any answer.
  email: z.string().optional(),
  isAdmin: z.boolean(),
  // Who the profile belongs to (models/profile.ts), so the website can show
  // a grown-up My kids. A login saved by the website before this has none.
  role: z.enum(["googleStudent", "kid", "grownUp"]).optional(),
  // The refreshers the student has seen (PUT /Login/refreshers/:technique):
  // each one opens by itself only the first time. This server always sends
  // it (older profiles: none), but a login saved by the website before it
  // existed has none, so it's optional to the website.
  seenRefreshers: z.array(z.enum(TECHNIQUES)).optional(),
  // The set the student starts at (PUT /Login/set): null when nobody has
  // chosen one. Missing for a grown-up, and from a server from before sets.
  startSet: z.enum(SETS).nullable().optional(),
  // Only for a student who signs in with Google: this server has "Delete my
  // account" for them (POST /MyAccount/delete), and, once pressed, when it is
  // due. A server from before it sends neither, and the site shows no button.
  canDelete: z.literal(true).optional(),
  deleteAt: z.iso.datetime().optional(),
});
// Past that date, such an account still waits for a sentence that hasn't
// been decided, for this many days at most
export const LONGEST_DELETE_WAIT_DAYS = 30;
export const LoginAnswer = z.object({ user: User });
// GET /Login only: the user, and how many whole seconds ago this login
// started (by the server's clock). A student's page asks "Are you ...?"
// unless the login is brand new (client/src/gate.ts).
export const UserInfo = User.extend({ loginAge: z.number().int().min(0).optional() });

// A student's sentence: GET /MyPage lists them, and POST and PATCH /MyPage
// send back the one saved
export const Sentence = z.object({
  _id: z.string(),
  title: z.string(), // the id of the Tell it was written for: "day1", "t-bacon-pan", ...
  tell: z.string(),
  show: z.string(),
  approved: z.boolean(),
  toRedo: z.boolean(), // an admin sent it back to be rewritten
  createdAt: z.string(), // when it was written or last edited (an ISO date)
  // Its look in the gallery, once its author picks one (see Look). An
  // edit clears it, like its likes: it waits to be approved again.
  look: Look.nullish().transform((look) => look ?? undefined).optional(),
});

// A tip from Scribbles' list (reviewer/tips.ts), stored by its id and sent
// with its words
const tipWithWords = (id: (typeof TIP_IDS)[number]) => ({ id, text: TIPS[id] });

// A student's own sentence, with the tip their teacher chose for it (or the
// praise tip, once approved): GET /MyPage, and POST and PATCH /MyPage
export const OwnSentence = Sentence.extend({
  tip: z
    .enum(TIP_IDS)
    .nullish()
    .transform((id) => (id ? tipWithWords(id) : undefined))
    .optional(),
  // Sent back by Scribbles a few times now: its page shows bigger help
  // (GET /MyPage). Never how many times.
  moreHelp: z.literal(true).optional(),
});

// Who wrote a sentence, as the Teacher page (admins only) shows it: only the
// name, but all of it, so a teacher knows which Mia it is
// (Whoever wrote a sentence has a first name: only a grown-up who signed
// up has none, and grown-ups don't write.)
export const Author = z.object({ firstName: z.string(), lastName: User.shape.lastName });

// The first letter of a last name, or none for no last name (or a blank one).
// Array.from splits by letter, not by UTF-16 code unit, so a name starting
// with a letter outside the basic set isn't cut in half.
const initialOf = (name: string | null | undefined) =>
  Array.from(name?.trim() ?? "")[0];

// Who wrote a sentence, as the gallery shows it: "Mia T.". Anyone can load
// the gallery without signing in, and anyone can read its whole answer, not
// just what the page shows, so the surname itself never leaves the server:
// only its first letter does. The field is still called lastName, holding
// just that letter, because the website that is live while a new backend
// deploys (the backend goes out a few minutes first, see
// promote-production.yml) shows the first letter of lastName: it shows the
// same "Mia T." from "T" as it did from "Torres". Every answer goes through
// the contract (utils/answer.ts), so the cut is made for every sentence the
// gallery sends, whatever the database query returned.
export const GalleryAuthor = z.object({
  firstName: z.string(),
  lastName: z.string().nullish().transform(initialOf).optional(),
});

// GET/PATCH /Admin (the queue) and GET /Admin/decisions: the whole name
export const SentenceWithAuthor = Sentence.extend({ author: Author });

// The words of an approved sentence that two AI models agree show a sense
// there, each with that sense (backend/tagger/, Stage A of
// tasks/sense-words-plan.md). Only words of the sentence itself.
export const SenseTag = z.object({ word: z.string(), sense: z.enum(SENSE_KEYS) });

// GET /Collections (approved sentences): only the author's first name and
// last initial, and the sentence's sense highlights, when it has some for
// its current words (the website lights them up with the word list's)
export const GallerySentence = Sentence.extend({
  author: GalleryAuthor,
  senseTags: z.array(SenseTag).optional(),
});

// What Scribbles suggests for a sentence waiting for review (reviewer/,
// saved by the scheduled reviewer), for the Teacher page only: never sent to
// students or the gallery
export const ScribblesSuggestion = z.object({
  verdict: z.enum(VERDICTS),
  // (With its own words when the student will see others than the list's:
  // the stories a Tell gives to pick from, reviewer/picks.ts)
  tip: z
    .union([z.enum(TIP_IDS), z.object({ id: z.enum(TIP_IDS), text: z.string() })])
    .nullish()
    .transform((tip) => (typeof tip === "string" ? tipWithWords(tip) : (tip ?? null))),
  // Why: "worrying" means the student may need help
  reasons: z.array(z.enum(REASONS)),
  // Words not in the dictionary, and capitals and punctuation to fix
  misspelled: z.array(z.string()).optional(),
  mechanics: z.array(z.object({ kind: z.enum(MECHANICS), text: z.string() })).optional(),
  // From the review line only (reviewer/lineSuggestion.ts): it would send
  // the sentence back or approve it and still tell the teacher ("worry" or
  // "review", or "look": a worry the hosted model cleared, which Scribbles
  // would still decide); it's still being read; and what each check said
  teacher: z.enum(["worry", "review", "look"]).optional(),
  waiting: z.boolean().optional(),
  trail: z
    .array(
      z.object({
        check: z.enum(TRAIL_CHECKS),
        question: z.enum(TRAIL_QUESTIONS),
        said: z.enum(TRAIL_SAID),
        // The model's name and short version, from the saved answer
        model: z.string().optional(),
        version: z.string().optional(),
        found: z.array(z.string()).optional(),
        hidden: z.number().int().optional(),
        why: z.boolean(),
      })
    )
    .optional(),
});

// A sentence in the review queue, with Scribbles' suggestion for its
// current words when there is one: GET and PATCH /Admin
export const QueueSentence = SentenceWithAuthor.extend({
  suggestion: ScribblesSuggestion.optional(),
  // What the sentence said before the kid changed it, when those words
  // worried (a worry mark, reviewer/worryMark.ts): the first few, in
  // order. Teachers only.
  earlierShows: z.array(z.string()).optional(),
  // "Family QX7M": which family the writer is in, when they are a family's
  // kid. The same for every sentence from that family; says nothing else.
  familyTag: z.string().optional(),
  // This teacher may pause that family (POST /Admin/family/pause)
  mayPause: z.literal(true).optional(),
  // With `mayPause`: the picked names of every kid in that family, for the
  // page's "are you sure?" (two families can share a tag by chance)
  familyKids: z.array(z.string()).optional(),
});

// The tips a teacher can send back with "Try again": GET /Admin/tips
export const ReviewTip = z.object({ id: z.enum(TIP_IDS), text: z.string() });

// The lists: GET / (tell sentences), GET /MyPage (a student's own
// sentences), GET /Collections, GET/PATCH /Admin and GET /Admin/tips
export const TellSentences = z.array(TellSentence);
export const Sentences = z.array(Sentence);
export const OwnSentences = z.array(OwnSentence);
export const GallerySentences = z.array(GallerySentence);
export const ReviewQueue = z.array(QueueSentence);

// GET /Admin/decisions: the sentences teachers approved or sent back most
// recently, newest decision first, so one can be taken back (approved and
// toRedo say which decision it was). PATCH /Admin/undo answers with the
// queue and this list as they are after the undo.
// A recent decision on the Teacher page: also who made it (a teacher, or
// Scribbles in decide mode: tasks/decide-mode-plan.md, PR 5; none on older
// ones, a teacher's) and when, for "Show older". Teachers only: never in an
// answer kids get.
export const RecentDecision = SentenceWithAuthor.extend({
  decidedBy: z.enum(["teacher", "scribbles"]).optional(),
  decidedAt: z.string().optional(),
});
export const RecentDecisions = z.array(RecentDecision);

// GET /Admin/decisions: only Scribbles' decisions (by=scribbles), and only
// those after the last one shown (before=<decidedAt>_<id>, or undated_<id>
// for one with no date), for "Show older". Both are optional; a value of
// another shape is refused.
export const DecisionsQuery = z
  .object({
    by: z.literal("scribbles", { error: "by must be scribbles" }).optional(),
    before: z
      .string()
      .regex(/^(undated|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z)_[0-9a-f]{24}$/, { error: "before must be a decision's date and id" })
      // (a date that matches the shape but can't be, like month 13, or Feb 30)
      .refine(
        (value) => {
          const date = value.slice(0, value.indexOf("_"));
          if (date === "undated") return true;
          const time = Date.parse(date);
          return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 19) === date.slice(0, 19);
        },
        { error: "before must be a decision's date and id" }
      )
      .optional(),
  })
  .strict();
export const UndoAnswer = z.object({ queue: ReviewQueue, decisions: RecentDecisions });

// GET /Admin/looks: the sentences Scribbles decided after the big helper
// cleared a helper's worry, or the helpers a worrying word ("Have a look", tasks/claude-decide-gaps-plan.md,
// PR 4), newest decision first. PATCH /Admin/seen clears one sentence's
// mark, for the decision on the words the page showed (its id and date, as
// for an undo), and answers with the list as it is after it. Each is a
// recent decision, with the words that worried a helper when the kid has
// changed them since (shown under "Before ... changed it", as in the queue).
// worriedNow: a helper also worried about the words shown now (only with
// earlierShows; tasks/claude-look-note-plan.md). Then the ones he sent back
// again after two tries (stuck), where nothing worried: an FYI. more: on the
// last worry of a full list, how many others wait behind it.
export const ToLookAt = RecentDecision.extend({ earlierShows: z.array(z.string()).optional(), worriedNow: z.boolean().optional(), stuck: z.literal(true).optional(), more: z.number().int().positive().optional() });
export const Looks = z.array(ToLookAt);
export const SEEN_STALE = "This sentence changed or someone already looked at it. Here is the latest list.";
export const SeenBody = z.object({
  sentence: z.object(
    {
      _id: sentenceId,
      createdAt: z.iso.datetime({ error: "The sentence's date is missing" }),
    },
    { error: INVALID_ID }
  ),
});
export const ReviewTips = z.array(ReviewTip);

// Pause a family (task 17). POST /Admin/family/pause takes one of the
// family's waiting sentences: the server finds the family, so no family id
// goes to a teacher who can't pause. POST /Admin/family/unpause takes the
// family's id from the paused list.
export const PauseBody = z.object({ sentence: sentenceId });
export const UnpauseBody = z.object({ family: FamilyIdParam });
// A paused family as the Teacher page lists it: its tag, its kids' picked
// names, and how many of its sentences wait out of sight (and how many of
// those Scribbles held as worrying). Only for a teacher who may unpause it.
export const PausedFamily = z.object({
  _id: z.string(),
  tag: z.string(),
  kids: z.array(z.string()),
  hidden: z.number().int().nonnegative(),
  checkIn: z.number().int().nonnegative(),
});
export const PausedFamilies = z.array(PausedFamily);
// Both routes answer the queue and the paused list as they are now
export const PauseAnswer = z.object({ queue: ReviewQueue, paused: PausedFamilies });

// GET /Admin/count: how many sentences wait in this teacher's queue, and how
// many of those Scribbles held as worrying ("Check in" on the Teacher page),
// for the badge on the Teacher link. Only counts: no words, no names.
export const ReviewCounts = z.object({
  checkIn: z.number().int().nonnegative(),
  waiting: z.number().int().nonnegative(),
});

// GET and PATCH /Admin/reviewer: Scribbles' mode as the deploy set it
// ("off": he never runs, and the switch can't change that), and whether a
// teacher has paused him, since when
export const ReviewerStatus = z.object({
  mode: z.enum(REVIEWER_MODES),
  paused: z.boolean(),
  pausedAt: z.iso.datetime().optional(),
  // In "decide": whether the owner's "Scribbles decides" switch is on, so
  // the panel only says he's deciding when he is (reviewer/apply.ts)
  deciding: z.boolean().optional(),
  // Which suggestions the cards show now, and the deploy's default
  suggestionsFrom: z.enum(SUGGESTION_SOURCES).optional(),
  suggestionsDefault: z.enum(SUGGESTION_SOURCES).optional(),
  // The models the review line uses now, with the version each last
  // answered with (none yet: no version)
  models: z
    .array(z.object({ reader: z.enum(["safety", "first", "second", "hosted"]), model: z.string(), version: z.string().optional() }))
    .optional(),
});

// GET and PATCH /Admin/owner (the site's owner only): the Owner settings on
// the Teacher page. The sense tagger (tagger/queue.ts): whether it's on,
// whether the Cloudflare keys it needs are set (ready), when it was last
// turned on or off, and how many sentences it tagged today against its
// daily limit (perDay), and when it last tagged one.
export const OwnerSettings = z.object({
  senseTagger: z.object({
    on: z.boolean(),
    ready: z.boolean(),
    changedAt: z.iso.datetime().optional(),
    today: z.number().int().nonnegative(),
    perDay: z.number().int().positive(),
    lastTaggedAt: z.iso.datetime().optional(),
  }),
  // Whether kids see the tagger's highlights in the Gallery
  showAiHighlights: z.object({
    on: z.boolean(),
    changedAt: z.iso.datetime().optional(),
  }),
  // New grown-up sign-ups this Pacific day, against the daily ceiling
  // (models/signUpDay.ts). The owner sets the ceiling; 0 closes sign-up.
  signUps: z.object({
    today: z.number().int().nonnegative(),
    ceiling: z.number().int().min(0).max(500),
  }),
  // "Scribbles decides" (reviewer/apply.ts): off, on, or stopped by its
  // hourly limit; when it last changed; whether this deploy's REVIEWER_MODE
  // is "decide" (without it, "on" decides nothing); and how many sentences
  // Scribbles took up in the last hour, against the most (perHour)
  autoDecide: z.object({
    state: z.enum(["off", "on", "limit"]),
    changedAt: z.iso.datetime().optional(),
    deployDecides: z.boolean(),
    lastHour: z.number().int().nonnegative(),
    perHour: z.number().int().positive(),
  }),
});

// GET /Family and POST /Family/:id/kids (a grown-up, for their own family):
// a family with its kids. A kid is only a picked name and an id; their
// secret words are sent one at a time, when asked for (KidSecret). A parent
// has one family; the site's owner may have several.
export const FamilyKid = z.object({ id: z.string(), name: z.string() });
// A kid as My kids lists them: how many devices know them, whether their
// notebook is kept private, and whether "Pick another name" still works
// (only until their first sign-in)
// `removeAt`: "Remove" was pressed, and the kid is removed then (task 18)
export const MyKid = FamilyKid.extend({
  devices: z.number().int(),
  private: z.boolean(),
  canRename: z.boolean(),
  // The set their next Tell is in, as their own page shows it: null when
  // nobody has picked one and they have written nothing. Missing from a server
  // from before sets.
  set: z.enum(SETS).nullable().optional(),
  removeAt: z.iso.datetime().optional(),
});
export const Family = z.object({
  _id: z.string(),
  code: z.string(),
  kids: z.array(MyKid),
  // The owner paused this family (task 17)
  paused: z.literal(true).optional(),
  // "Delete my account" was pressed, and the grown-up's account is deleted
  // then, with this family (task 18). The same on each of their families.
  deleteAt: z.iso.datetime().optional(),
  // The day the grown-up said yes at sign-up, and which words they saw.
  // None for one who signed up before it was saved. The same on each family.
  saidYes: z.object({ at: z.iso.datetime(), words: z.enum(YES_WORDS) }).optional(),
});
// POST /auth/start with an "ours" code for more than one kid: the device
// knows them now, and each taps their name on "Who's writing?"
export const WhoIsWriting = z.object({ whoIsWriting: z.literal(true) });
// POST /Family/:id/start: the code, sent only this once, and when it stops
// working
export const StartCodeAnswer = z.object({ code: z.string(), until: z.iso.datetime() });
// POST /auth/start/look: who a start code is for, and whether the device
// will remember them. Nobody is signed in, and the code still works.
export const StartLook = z.object({ kids: z.array(FamilyKid).min(1), remembers: z.boolean() });
export const Families = z.array(Family);
// POST /auth/class: a family's kids' picked names, sent only for a right
// code, so a kid can tap theirs. Nothing else about the family.
export const FamilyRoster = z.object({ kids: z.array(FamilyKid) });
// GET /auth/device: the kids this device knows, for "Who's writing?".
// `private` kids type their secret words after tapping their name.
export const DeviceKids = z.object({
  // `paused`: the kid's family is paused, so a tap won't work for now
  kids: z.array(FamilyKid.extend({ private: z.boolean(), paused: z.literal(true).optional() })),
});
// A refused save (POST or PATCH /MyPage), list (GET /MyPage) or login check.
// `wrongWriter`: it was from one student's page while another is signed in.
// `otherWriter`: the same, beside a refusal about who is signed in (a
// grown-up, or a paused family's kid). `ended`: the login was ended on
// purpose (logged out, "New secret", "Sign out on every device"), not just
// run out. `paused`: the kid's family is paused.
export const SaveRefused = z.object({
  message: z.string(),
  wrongWriter: z.literal(true).optional(),
  otherWriter: z.literal(true).optional(),
  ended: z.literal(true).optional(),
  paused: z.literal(true).optional(),
});
// A refused POST /auth/kid: why, and for a try that came too soon after
// wrong ones, how many seconds to wait
// `paused`: the family is paused (every way in says so, with 403)
export const KidLoginRefused = z.object({
  message: z.string(),
  waitSeconds: z.number().int().positive().optional(),
  paused: z.literal(true).optional(),
});
// PUT /Family/kids/:id/private: "Keep this notebook private", on or off
export const KidPrivateBody = z.object({ private: z.boolean() });
// PUT /Family/kids/:id/set: the set a kid starts at. The newest choice wins,
// the kid's own (PUT /Login/set) or their grown-up's.
export const KidSetBody = z.object({ set: z.enum(SETS, { error: "Unknown set" }) });
// GET and POST /Family/kids/:id/secret: one kid's secret words
export const KidSecret = z.object({ secret: z.string() });

// An approved sentence's likes, as a signed-in student sees them: GET
// /Collections/likes lists every approved sentence's, and PUT and DELETE
// /Collections/:id/like send back the one changed. Likes are for signed-in
// users only, so they're kept out of GET /Collections, which anyone can load.
// Only the count is sent, never who liked a sentence.
export const SentenceLikes = z.object({
  _id: z.string(), // the sentence's id, as GET /Collections sends it
  // Every approved sentence starts with 1, from passing review, plus one for
  // each student who liked it
  likes: z.number(),
  likedByMe: z.boolean(), // the signed-in user liked it
  mine: z.boolean(), // the signed-in user wrote it (and so can't like it)
});
export const SentencesLikes = z.array(SentenceLikes);

// GET /features: which features being tried out are on here (see
// config/features.ts). Every flag the website uses is always sent, on or off.
export const Features = z.object(
  Object.fromEntries(SITE_FEATURES.map((name) => [name, z.boolean()])) as Record<(typeof SITE_FEATURES)[number], z.ZodBoolean>
);

// GET /features: the flags, and the site key of the sign-up step's "are you
// a person" check when family sign-up is on and this server can check
// (controllers/turnstile.ts). Not a secret: the page hands it to Cloudflare.
export const FeaturesAnswer = Features.extend({ signUpCheckKey: z.string().optional() });

// Any refused or failed request: why
export const ErrorAnswer = z.object({ message: z.string() });

// ---- TypeScript types, read from the definitions above ---------------------

export type NewSentenceBody = z.infer<typeof NewSentenceBody>;
export type EditSentenceBody = z.infer<typeof EditSentenceBody>;
export type ReviewBody = z.infer<typeof ReviewBody>;
export type LoginBody = z.infer<typeof LoginBody>;
export type TestLoginBody = z.infer<typeof TestLoginBody>;
export type TellSentence = z.infer<typeof TellSentence>;
export type Pick = z.infer<typeof Pick>;
export type Features = z.infer<typeof Features>;
export type FeaturesAnswer = z.infer<typeof FeaturesAnswer>;
export type Technique = (typeof TECHNIQUES)[number];
export type TellSet = (typeof SETS)[number];
export type SetBody = z.infer<typeof SetBody>;
export type User = z.infer<typeof User>;
export type LoginAnswer = z.infer<typeof LoginAnswer>;
export type UserInfo = z.infer<typeof UserInfo>;
export type Sentence = z.infer<typeof Sentence>;
export type OwnSentence = z.infer<typeof OwnSentence>;
export type ScribblesSuggestion = z.infer<typeof ScribblesSuggestion>;
export type QueueSentence = z.infer<typeof QueueSentence>;
export type PausedFamily = z.infer<typeof PausedFamily>;
export type PauseAnswer = z.infer<typeof PauseAnswer>;
export type PauseBody = z.input<typeof PauseBody>;
export type UnpauseBody = z.input<typeof UnpauseBody>;
export type ReviewTip = z.infer<typeof ReviewTip>;
export type Author = z.infer<typeof Author>;
export type SentenceWithAuthor = z.infer<typeof SentenceWithAuthor>;
export type RecentDecision = z.infer<typeof RecentDecision>;
export type DecisionsQuery = z.infer<typeof DecisionsQuery>;
export type GalleryAuthor = z.infer<typeof GalleryAuthor>;
export type GallerySentence = z.infer<typeof GallerySentence>;
export type SenseTag = z.infer<typeof SenseTag>;
export type UndoBody = z.infer<typeof UndoBody>;
export type SeenBody = z.infer<typeof SeenBody>;
export type ToLookAt = z.infer<typeof ToLookAt>;
export type UndoAnswer = z.infer<typeof UndoAnswer>;
export type ReviewCounts = z.infer<typeof ReviewCounts>;
export type ReviewerSwitchBody = z.infer<typeof ReviewerSwitchBody>;
export type ReviewerStatus = z.infer<typeof ReviewerStatus>;
export type OwnerSettingsBody = z.infer<typeof OwnerSettingsBody>;
export type OwnerSettings = z.infer<typeof OwnerSettings>;
export type FamilyKid = z.infer<typeof FamilyKid>;
export type Family = z.infer<typeof Family>;
export type YesWords = (typeof YES_WORDS)[number];
export type MyKid = z.infer<typeof MyKid>;
export type KidPrivateBody = z.infer<typeof KidPrivateBody>;
export type KidSecret = z.infer<typeof KidSecret>;
export type FamilyCodeBody = z.input<typeof FamilyCodeBody>;
export type KidLoginBody = z.input<typeof KidLoginBody>;
export type FamilyRoster = z.infer<typeof FamilyRoster>;
export type TapBody = z.input<typeof TapBody>;
export type DeviceKids = z.infer<typeof DeviceKids>;
export type StartRequestBody = z.input<typeof StartRequestBody>;
export type StartCodeAnswer = z.infer<typeof StartCodeAnswer>;
export type StartLook = z.infer<typeof StartLook>;
export type WhoIsWriting = z.infer<typeof WhoIsWriting>;
export type KidLoginRefused = z.infer<typeof KidLoginRefused>;
export type SaveRefused = z.infer<typeof SaveRefused>;
export type SentenceLikes = z.infer<typeof SentenceLikes>;
export type Look = z.infer<typeof Look>;
export type Frame = (typeof FRAMES)[number];
export type ErrorAnswer = z.infer<typeof ErrorAnswer>;
