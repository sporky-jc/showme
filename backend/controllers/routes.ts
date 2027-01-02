import type { Request, Response } from "express";
import { z } from "zod";
import {
  EditSentenceBody,
  Look,
  SentenceIdParam,
  TechniqueParam,
  GallerySentences,
  NewSentenceBody,
  OwnSentence,
  RecentDecisions,
  DecisionsQuery,
  type DecisionsQuery as DecisionsQueryType,
  REVIEW_STALE,
  ReviewBody,
  ReviewCounts,
  ReviewQueue,
  ReviewTips,
  TellSentences,
  UNDO_PAUSED,
  UNDO_STALE,
  UndoAnswer,
  UndoBody,
  GallerySentence,
  Looks,
  QueueSentence,
  RecentDecision,
  ToLookAt,
  SEEN_STALE,
  SeenBody,
  SetBody,
  UNKNOWN_DAY,
  User,
  UserInfo,
} from "../contract/api.js";
import { ReviewSuggestion } from "../models/reviewSuggestions.js";
import { readSuggestionSource } from "../models/reviewerSwitch.js";
import { lineSuggestionsFor } from "../reviewer/lineSuggestions.js";
import { ReviewDecision } from "../models/reviewDecisions.js";
import { forgetReviewOf, saveDecision } from "../models/sentenceWrites.js";
import { logger } from "firebase-functions/logger";
import { gallerySentences, newestFirst } from "../models/gallery.js";
import { PRAISE, TIP_IDS, TIPS, type TipId } from "../reviewer/tips.js";
import type { Reason, Verdict } from "../reviewer/contract.js";
import { withinSendBacks } from "../reviewer/sendBacks.js";
import { editWords, markedSuggestion, marksFor, readableWords } from "../reviewer/worryMark.js";
import { hasPersonalDetails, nameDetailsIn } from "../reviewer/rules.js";
import { Types } from "mongoose";
import { dayKeyOf, Sentence } from "../models/sentences.js";
import Profile from "../models/profile.js";
import { notFromRemovedKid, REMOVED_KID_ID } from "../models/removedKid.js";
import { pausedWriters, writerIsPaused } from "../models/decisionGuards.js";
import { hashShow } from "../models/reviewLine.js";
import { familyTag } from "../utils/kidWords.js";
import { familiesMayPause } from "../utils/whoMayPause.js";
import tellList, { tellForTitle } from "../public/tellList.js";
import { readSession } from "../middlewares/auth.js";
import { forSelf } from "./auth.js";
import { SESSION_COOKIE, sessionCookieOptions } from "../config/session.js";
import { answer } from "../utils/answer.js";
import { mendedRows, rowsThatFit } from "../utils/rowsThatFit.js";
import { BUDGET_SPENT, spendSave } from "../models/writingBudget.js";
import { failed, firstProblem, messageOf } from "../utils/errors.js";
import { storyNameTip } from "../utils/storyNames.js";
import { pickTip } from "../reviewer/picks.js";
import { noticedTip } from "../reviewer/noticedTips.js";
import { isTestAccount, TEST_SENTENCES } from "./testLogin.js";

// The privacy tip, for a name Scribbles found (reviewer/decide.ts,
// nameDetails), says which words it means, so a child who wrote no real
// name can see why (the owner's choice, Dec 18). The words are the child's
// own, from their own sentence; nothing is saved.
const withNamedTip = (sentence: OwnSentence) => {
  // The stories this Tell gives to pick from (reviewer/picks.ts)
  if (sentence.tip?.id === "allusion") {
    const picks = pickTip(sentence.tell, sentence.show);
    return picks ? { ...sentence, tip: { id: sentence.tip.id, text: picks } } : sentence;
  }
  if (sentence.tip?.id !== "privateDetails") return sentence;
  // A well-known character ("Sherlock Holmes"): the short name to use
  const story = storyNameTip(sentence.tell, sentence.show);
  if (story) return { ...sentence, tip: { id: sentence.tip.id, text: story } };
  // (Not when the rules found other personal details: a phone number's
  // tip stays as it is)
  if (hasPersonalDetails(sentence.show)) return sentence;
  const name = nameDetailsIn(sentence.show)[0];
  return name ? { ...sentence, tip: { id: sentence.tip.id, text: `Is "${name.words}" a real person? Leave out last names.` } } : sentence;
};

// A student's sentence as their page reads it. Who chose the tip picks its
// words (reviewer/noticedTips.ts: only Scribbles' own tips change), and is
// never sent.
const OwnSentenceToRead = OwnSentence.extend({ decidedBy: z.string().nullish(), stuck: z.string().nullish() }).transform(({ decidedBy, stuck, ...own }) => {
  const sentence: OwnSentence = own.toRedo && stuck ? { ...own, moreHelp: true } : own;
  const words =
    sentence.toRedo && sentence.tip && decidedBy === "scribbles" ? noticedTip(sentence.tell, sentence.show, sentence.tip.id) : undefined;
  return words ? { ...sentence, tip: { id: sentence.tip!.id, text: words } } : withNamedTip(sentence);
});

// Route for getting the Tell Sentences. The list lives in the code
// (public/tellList.ts), so it's sent straight from memory with no database
// round trips.
export const getTellSentences = (req: Request, res: Response) => {
  answer(res, 200, TellSentences, tellList);
};

// The student's own sentences, in the order they were first written (an _id
// starts with the time it was made): the site numbers them by it. Not by
// createdAt, which an edit moves.
// (Not for another student's page: middlewares/pageOf.ts)
export const getUserSentences = async (req: Request, res: Response) => {
  try {
    const userSentences = await Sentence.find({ GID: req.userId }).select("+stuck").sort({ _id: 1 });

    answer(res, 200, z.array(OwnSentenceToRead), userSentences);
  } catch (error) {
    failed(res, error);
  }
};

// Sentences matching `filter`, newest first, with each author's name filled
// in. Used by the review queue (/Admin, admins only) and Collections (anyone,
// no login needed). Both pages show only the author's name, so only the name
// is sent (and to Collections only the last name's first letter: its
// contract, GalleryAuthor, cuts the rest off before it's sent): the rest of a profile holds the student's email, their Google
// account id and their login details. A sentence's own GID is that same
// Google account id, so it's left out too, as is who liked it (likes are
// only for signed-in users, through their own routes).
const sentencesWithAuthorNames = async (filter: {
  approved: boolean;
  toRedo?: boolean;
  GID?: RegExp | { $not: RegExp };
  author?: { $nin: Types.ObjectId[] };
}) =>
  newestFirst(
    await Sentence.find(filter, "-GID -likedBy").populate(
      "author",
      "firstName lastName -_id"
    )
  );

// MongoDB's answer when a unique index already holds the value
const isDuplicateKey = (error: unknown) =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;

// What a save, or a page asking for its student's list, is told when the page
// belongs to someone other than who is signed in (/MyPage)
export const WRONG_WRITER = "Someone else is signed in here now.";
// Whether a save may go ahead: it says who it is from, and that is who is
// signed in. A kid's save must say it; anyone else's may.
const fromSignedIn = (from: string | undefined, user: { id: string; role?: string | null }) =>
  from === undefined ? user.role !== "kid" : from === user.id;

// What a second sentence for the same day is told (POST /MyPage)
export const DAY_ALREADY_WRITTEN =
  "You already wrote a sentence for this day. Edit that one instead.";

// What an edit is told when its day has two sentences and it doesn't say which
export const WHICH_SENTENCE = "You have two sentences for this day. Reload the page, then try again.";

export const createNewUserSentence = async (req: Request, res: Response) => {
  try {
    // Only the sentence text comes from the browser. Who wrote it comes from
    // the verified token (req.userId), never from the request body, which
    // anyone can edit. (Express 5 leaves req.body undefined when a request
    // has no body.)
    const body = NewSentenceBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    const { show, title } = body.data;
    // The day's Tell, from the list: never one from the request, which could
    // say anything (and would be shown in the gallery and sent to the AI
    // reviewer). The contract has checked the day is on the list.
    const tell = tellForTitle(title);
    if (tell === undefined) {
      return res.status(400).json({ message: UNKNOWN_DAY });
    }

    const user = await Profile.findOne({ id: req.userId });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    if (!fromSignedIn(body.data.from, user)) {
      return res.status(403).json({ message: WRONG_WRITER, wrongWriter: true });
    }

    // One sentence per student per day: a second one for the same day is
    // refused, so a student changes a day's sentence by editing it (PATCH).
    // The website only ever asks for a Tell it hasn't written, and
    // never sends a sentence twice. This finds older sentences too, which
    // have no dayKey (see models/sentences.ts).
    // ($eq: the title is already a checked day, and this says so to the query)
    if (await Sentence.exists({ GID: user.id, title: { $eq: title } })) {
      return res.status(409).json({ message: DAY_ALREADY_WRITTEN });
    }

    // A kid's daily writing budget (models/writingBudget.ts)
    if (!(await spendSave(user))) {
      return res.status(429).json({ message: BUDGET_SPENT });
    }

    // When User creates a new show sentence. Two requests for the same day
    // arriving together could both pass the check above; the unique dayKey
    // lets only one be saved, and the other is refused the same way.
    const newSentence = new Sentence({
      title,
      tell,
      show,
      author: user._id,
      GID: user.id,
      dayKey: dayKeyOf(user.id, title),
    });
    try {
      await newSentence.save();
    } catch (error) {
      if (isDuplicateKey(error)) {
        return res.status(409).json({ message: DAY_ALREADY_WRITTEN });
      }
      throw error;
    }
    user.ownSentences.push(newSentence._id);
    await user.save();
    answer(res, 201, OwnSentence.transform(withNamedTip), newSentence);
  } catch (error) {
    // 500, not 409: the page reads 409 as "already sent for this day"
    failed(res, error);
  }
};

export const editUserSentence = async (req: Request, res: Response) => {
  try {
    // The title must be plain text and the sentence not blank (see the
    // contract): an object title would pick out a sentence the request
    // never named.
    const body = EditSentenceBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    const { _id, title, show } = body.data;
    // A sentence for a day on the list gets that day's Tell back, mending
    // any Tell a request supplied before the server looked it up itself.
    // (An older sentence whose title isn't a day keeps the Tell it has.)
    const tell = tellForTitle(title);
    // An edit counts towards a kid's daily writing budget too
    // (models/writingBudget.ts). Only an edit of a sentence that is there.
    const writer = await Profile.findOne({ id: req.userId }, "id role classId");
    if (!writer || !fromSignedIn(body.data.from, writer)) {
      return res.status(403).json({ message: WRONG_WRITER, wrongWriter: true });
    }
    // Always the student's own: the id alone never picks a sentence
    const found = await Sentence.countDocuments({
      GID: writer.id,
      title: { $eq: title },
      ...(_id === undefined ? {} : { _id: { $eq: _id } }),
    });
    // A page from before the id was sent: with two old sentences for the day,
    // a guess could write over the wrong one's words, so neither changes. (404:
    // that page says it couldn't find the sentence, and keeps the words.)
    if (found > 1) return res.status(404).json({ message: WHICH_SENTENCE });
    if (
      writer.role === "kid" &&
      found > 0 &&
      !(await spendSave(writer))
    ) {
      return res.status(429).json({ message: BUDGET_SPENT });
    }
    // Replace it in one write: reading it, changing it and saving it would
    // leave a gap in which a reviewer's approval could land and then stay on
    // the new words (Mongoose saves only the fields it sees change). What it
    // sets: models/sentenceWrites.ts; and words that worried are kept for
    // the teacher (reviewer/worryMark.ts).
    const updateSentence = await editWords({ GID: writer.id, title, ...(_id === undefined ? {} : { _id }) }, show, tell);

    if (!updateSentence) {
      return res.status(404).json({ message: "Sentence not found" });
    }

    answer(res, 201, OwnSentence.transform(withNamedTip), updateSentence);
  } catch (error) {
    failed(res, error);
  }
};

// PUT /MyPage/:id/look: the student picks the frame their approved sentence
// has in the gallery (see Look in the contract). Only their own, and only
// once it's approved: before that it isn't in the gallery. Can be repeated:
// the newest pick replaces the last.
export const setSentenceLook = async (req: Request, res: Response) => {
  try {
    // The id goes into a database query, so it must be a real id
    const id = SentenceIdParam.safeParse(req.params.id);
    if (!id.success) {
      return res.status(400).json({ message: firstProblem(id.error) });
    }
    const body = Look.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }

    // approved: true is part of the filter, so an edit landing first (no
    // longer approved) isn't given it
    const updated = await Sentence.findOneAndUpdate(
      { _id: id.data, GID: req.userId, approved: true },
      { $set: { look: body.data } },
      { returnDocument: "after" }
    );
    if (!updated) {
      return res.status(404).json({ message: "Sentence not found" });
    }

    answer(res, 200, OwnSentence.transform(withNamedTip), updated);
  } catch (error) {
    failed(res, error);
  }
};

// PUT /Login/refreshers/:technique: the signed-in student has seen this
// refresher, so it won't open by itself again. Repeating it changes nothing.
// Answers with the student, as GET /Login does.
// (Not from another student's page: middlewares/pageOf.ts)
export const markRefresherSeen = async (req: Request, res: Response) => {
  // Only a known technique goes into the profile (see the contract)
  const technique = TechniqueParam.safeParse(req.params.technique);
  if (!technique.success) {
    return res.status(400).json({ message: firstProblem(technique.error) });
  }
  try {
    // $addToSet adds it only if it isn't there yet, in one step
    const user = await Profile.findOneAndUpdate(
      { id: req.userId },
      { $addToSet: { seenRefreshers: technique.data } },
      { returnDocument: "after" }
    );
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    answer(res, 200, User, forSelf(user));
  } catch (error) {
    failed(res, error);
  }
};

// PUT /Login/set: the set of Tells the signed-in student starts at. It only
// moves where they start: nothing they wrote changes. Answers with the
// student, as GET /Login does.
export const chooseSet = async (req: Request, res: Response) => {
  const body = SetBody.safeParse(req.body ?? {});
  if (!body.success) {
    return res.status(400).json({ message: firstProblem(body.error) });
  }
  if (body.data.from !== req.userId) {
    return res.status(403).json({ message: WRONG_WRITER, wrongWriter: true });
  }
  try {
    const user = await Profile.findOneAndUpdate(
      { id: req.userId },
      { $set: { startSet: body.data.set } },
      { returnDocument: "after" }
    );
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    answer(res, 200, User, forSelf(user));
  } catch (error) {
    failed(res, error);
  }
};

export const logoutUser = async (req: Request, res: Response) => {
  // Tell the browser to delete its cookie whenever the request brings one:
  // even if the token in it has expired, and even if cancelling it below
  // fails. The options must match the ones it was set with. A request with
  // no session cookie has nothing to delete, and that is what a form on
  // another website sends in today's browsers (they keep the cookie back,
  // sameSite: "lax"), so such a form can't sign a visitor out. (A very old
  // browser that ignores sameSite would still send it.)
  if (req.cookies?.[SESSION_COOKIE]) res.clearCookie(SESSION_COOKIE, sessionCookieOptions);
  try {
    // If the request carries the user's current login, bump their token
    // version so that token, and every copy of it, stops working. Only the
    // current one: a copy an earlier logout already cancelled (its version
    // is behind) must not log the user out again wherever they have signed
    // in since. (A profile from before versions existed has none stored,
    // and its tokens say 0.)
    const session = readSession(req);
    if (session) {
      const version = session.v ?? 0;
      await Profile.updateOne(
        // Never a kid's: kids share devices, and one kid leaving one device
        // mustn't sign them out of the others (only their grown-up can do
        // that). For a kid, this only clears the cookie above.
        { id: session.id, role: { $ne: "kid" }, tokenVersion: version === 0 ? { $in: [0, null] } : version },
        { $inc: { tokenVersion: 1 } }
      );
    }

    res.status(200).json({ message: "Logged out" });
  } catch (error) {
    failed(res, error);
  }
};

// Route for register/Retrieve/signout user
export const getUserInfo = async (req: Request, res: Response) => {
  // Register/Retrieve user
  try {
    // Only the profile: the student's sentences come from GET /MyPage
    const user = await Profile.findOne({ id: req.userId });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    // How old this login is, by the server's clock, so a student's page
    // knows whether they only just signed in (the browser's clock may be off)
    // (none for a token signed "in the future", by a clock that was off:
    // then the page asks)
    const age = req.loginIat === undefined ? -1 : Math.floor(Date.now() / 1000) - req.loginIat;
    const loginAge = age >= 0 ? age : undefined;
    answer(res, 200, UserInfo, { ...forSelf(user), loginAge });
  } catch (error) {
    failed(res, error);
  }
};

// The sentences awaiting review that this admin sees. The test admin
// (signed in through the staging test login, see testLogin.ts) gets only
// test accounts' sentences: if the test login's secret ever leaked, whoever
// used it still couldn't touch a real person's sentence. A real teacher gets
// everyone's but the test accounts', so the automated tests' leftovers on
// staging never crowd their queue (production has no test accounts).
//
// Nobody gets a paused family's sentences (task 17): they wait, untouched,
// off the page and out of its counts until the family is unpaused.
const reviewQueue = async (adminId: string | undefined) => {
  const paused = await pausedWriters();
  return {
    approved: false,
    toRedo: false,
    GID: isTestAccount(adminId) ? TEST_SENTENCES : { $not: TEST_SENTENCES },
    ...(paused.length > 0 ? { author: { $nin: paused } } : {}),
  };
};

// Each waiting sentence written by a family's kid gets its family's tag
// ("Family QX7M"), so a teacher can tell one family's sentences from
// another's. Teachers only, and only on the queue. With it, for a teacher
// who may pause that family (utils/whoMayPause.ts), the mark that says so
// and the picked names of the family's kids, for the page's "are you sure?".
const familyTagsFor = async <T extends { _id: unknown }>(queue: T[], adminId: string | undefined) => {
  if (queue.length === 0) return new Map<string, { familyTag: string; mayPause?: true; familyKids?: string[] }>();
  const authors = await Sentence.find({ _id: { $in: queue.map((sentence) => sentence._id) } }, { author: 1 }).lean<
    { _id: Types.ObjectId; author?: Types.ObjectId }[]
  >();
  const kids = await Profile.find(
    { _id: { $in: authors.map((sentence) => sentence.author) }, role: "kid", classId: { $exists: true } },
    { classId: 1 }
  ).lean();
  const familyOf = new Map(kids.map((kid) => [String(kid._id), kid.classId]));
  const mine = await familiesMayPause(adminId, [...familyOf.values()]);
  const kidsOf = new Map<string, string[]>();
  if (mine.size > 0) {
    const all = await Profile.find({ classId: { $in: [...mine] }, role: "kid" }, { classId: 1, firstName: 1 })
      .sort({ dateJoined: 1, _id: 1 })
      .lean();
    for (const kid of all) kidsOf.set(String(kid.classId), [...(kidsOf.get(String(kid.classId)) ?? []), kid.firstName ?? ""]);
  }
  return new Map(
    authors.flatMap((sentence) => {
      const family = familyOf.get(String(sentence.author));
      if (!family) return [];
      const mark = {
        familyTag: familyTag(family),
        ...(mine.has(String(family)) ? { mayPause: true as const, familyKids: kidsOf.get(String(family)) ?? [] } : {}),
      };
      return [[String(sentence._id), mark] as const];
    })
  );
};

// Whether a stored date is the one the page showed. One that's missing or
// can't be read never was: the page got a stand-in (utils/rowsThatFit.ts),
// so only the sentence's state is checked. Editing it gives it a real one.
// (A write matches it as stored; null there finds a missing one too.)
const sameDateAs = (stored: Date | string | null | undefined, shown: string) => {
  const at = new Date(stored ?? NaN).getTime();
  return Number.isNaN(at) || at === new Date(shown).getTime();
};

// How many times each of these sentences was sent back (redoCount,
// models/sentences.ts): read only for a waiting "Try again", and only used
// here, never sent
const sentBackCounts = async (ids: (Types.ObjectId | string)[]) =>
  new Map(
    ids.length === 0
      ? []
      : (
          await Sentence.find({ _id: { $in: ids } }, { redoCount: 1 }).lean<{ _id: Types.ObjectId; redoCount?: number }[]>()
        ).map((s) => [String(s._id), s.redoCount ?? 0])
  );

// The review queue for this admin, each sentence with Scribbles' suggestion
// for its current words (saved by the scheduled reviewer, reviewer/queue.ts),
// when there is one. A suggestion for words the student has since changed
// isn't shown: it's about the old words. One broken record never hides the
// rest (utils/rowsThatFit.ts).
export const reviewQueueFor = async (adminId: string | undefined) => mendedRows(QueueSentence, await queueAsStored(adminId));

const queueAsStored = async (adminId: string | undefined): Promise<object[]> => {
  const queue = await sentencesWithAuthorNames(await reviewQueue(adminId));
  const tags = await familyTagsFor(queue, adminId);
  // The review line's suggestions instead, when the Teacher page's switch
  // or the deploy's default says so (models/reviewerSwitch.ts)
  if ((await readSuggestionSource()).now === "line") {
    const fromLine = await lineSuggestionsFor(queue);
    // A line's "Try again" after two send-backs is for a person too
    const sentBack = await sentBackCounts([...fromLine].filter(([, s]) => s.verdict === "redo").map(([id]) => id));
    const marks = await marksFor(queue.map((sentence) => sentence._id));
    return queue.map((sentence) => {
      const suggestion = fromLine.get(String(sentence._id));
      return {
        ...sentence.toObject(),
        suggestion: suggestion && withPickTip(sentence, withinSendBacks(suggestion, sentBack.get(String(sentence._id)) ?? 0)),
        ...tags.get(String(sentence._id)),
        ...marked(marks.get(String(sentence._id)), sentence.show, suggestion),
      };
    });
  }
  const suggestions = await ReviewSuggestion.find(
    { sentence: { $in: queue.map((sentence) => sentence._id) } },
    // Not who decided, when, or what each provider answered (`attempts`, the
    // audit trail): those are for the logs, never a browser
    "-_id -decidedBy -createdAt -attempts"
  ).lean<SavedSuggestion[]>();
  const forWords = new Map(suggestions.map((s) => [`${String(s.sentence)} ${s.show}`, s]));
  // A "Try again" suggested before the sentence's latest send-back (the
  // student sent the same words again, so it wasn't reviewed again) is
  // shown as it would be suggested now: after two send-backs, for the
  // teacher to decide (withinSendBacks, reviewer/sendBacks.ts). Each
  // sentence's count is read only if a "Try again" is waiting, and only
  // used here: it's never sent (redoCount, models/sentences.ts).
  const sentBack = await sentBackCounts(suggestions.filter((s) => s.verdict === "redo").map((s) => s.sentence));
  const marks = await marksFor(queue.map((sentence) => sentence._id));
  return queue.map((sentence) => {
    const suggestion = forWords.get(`${String(sentence._id)} ${sentence.show}`);
    return {
      ...sentence.toObject(),
      suggestion: suggestion && withPickTip(sentence, withinSendBacks(suggestion, sentBack.get(String(sentence._id)) ?? 0)),
      ...tags.get(String(sentence._id)),
      ...marked(marks.get(String(sentence._id)), sentence.show, suggestion),
    };
  });
};

// A sentence whose earlier words worried (a worry mark): its card shows
// those words, and Scribbles' note is Check in, whatever he made of the new
// ones (reviewer/worryMark.ts). A "have a look" mark shows them too, and his
// note is about the new words.
const marked = (mark: { kind: string; words: string[] } | undefined, show: string, suggestion: object | undefined) => {
  // (A broken worry mark may have no words left to show: it's still a worry)
  if (!mark || (mark.kind !== "worry" && !mark.words.length)) return {};
  // (Words it has now are no earlier ones, but a worry mark on those alone still holds it)
  const earlier = mark.words.filter((words) => words !== show);
  const earlierShows = earlier.length ? { earlierShows: mark.kind === "worry" ? mark.words : earlier } : {};
  return mark.kind === "worry" ? { ...earlierShows, suggestion: markedSuggestion(suggestion, earlier.length > 0) } : earlierShows;
};

// The "allusion" tip in the words the student will see (withNamedTip)
const withPickTip = <T extends { tip?: TipId | null }>(sentence: Waiting, suggestion: T) => {
  const text = suggestion.tip === "allusion" ? pickTip(sentence.tell, sentence.show) : undefined;
  return text ? { ...suggestion, tip: { id: "allusion" as const, text } } : suggestion;
};

// A suggestion as the Teacher page reads it (the fields it's sent)
type SavedSuggestion = { sentence: Types.ObjectId; show: string; verdict: Verdict; tip: TipId | null; reasons: Reason[] };

// How many sentences wait in this admin's queue, and how many of them
// Scribbles held as worrying ("Check in" on the Teacher page, the first
// cards there), for the badge on the site's Teacher link. The same queue as
// the Teacher page (reviewQueue, so the same test-account rule), and the
// same rule for which suggestion counts: only one for a sentence's current
// words. Only each waiting sentence's id and words are read, with no
// authors, so it's much lighter than loading the queue: the waiting
// sentences come through the index on approved and toRedo
// (models/sentences.ts), and their suggestions through the one on sentence
// and show (models/reviewSuggestions.ts).
const reviewCountsFor = async (adminId: string | undefined) => waitingCounts(await reviewQueue(adminId));

// The same two counts for any set of waiting sentences (the paused
// families' list counts each family's hidden ones, controllers/pauseFamily.ts)
export const waitingCounts = async (filter: object) => {
  const queue = await Sentence.find(filter, { _id: 1, tell: 1, show: 1 }).lean<Waiting[]>();
  if (queue.length === 0) return { checkIn: 0, waiting: 0 };
  const fromLine = (await readSuggestionSource()).now === "line";
  return { checkIn: (await worryingAmong(queue, fromLine)).size, waiting: queue.length };
};

type Waiting = { _id: Types.ObjectId; tell: string; show: string };

// Which of these waiting sentences are held as worrying for the words they
// hold now, going by the review line's records or by the saved suggestions.
// (Removing a kid asks both: controllers/removeKid.ts.)
export const worryingAmong = async (queue: Waiting[], fromLine: boolean) => {
  if (queue.length === 0) return new Set<string>();
  // A sentence whose earlier words worried counts too, whatever its new
  // words are (reviewer/worryMark.ts)
  const marks = await marksFor(queue.map((s) => s._id), ["worry"]);
  const withMarks = (ids: string[]) => new Set([...marks.keys(), ...ids]);
  if (fromLine) {
    const suggestions = await lineSuggestionsFor(queue);
    return withMarks([...suggestions].filter(([, s]) => s.reasons.includes("worrying")).map(([id]) => id));
  }
  const worrying = await ReviewSuggestion.find(
    { sentence: { $in: queue.map((s) => s._id) }, reasons: { $eq: "worrying" } },
    { _id: 0, sentence: 1, show: 1 }
  ).lean<{ sentence: Types.ObjectId; show: string }[]>();
  // A suggestion about words the student has since changed doesn't count
  const current = new Set(queue.map((s) => `${String(s._id)} ${s.show}`));
  return withMarks(worrying.filter((s) => current.has(`${String(s.sentence)} ${s.show}`)).map((s) => String(s.sentence)));
};

// Route for the badge on the Teacher link (admins only)
export const getReviewCounts = async (req: Request, res: Response) => {
  try {
    answer(res, 200, ReviewCounts, await reviewCountsFor(req.userId));
  } catch (error) {
    failed(res, error);
  }
};

// Route for the tips a teacher can send back with "Try again": every tip
// but the praise, which only goes with an approval
export const getReviewTips = (req: Request, res: Response) => {
  answer(
    res,
    200,
    ReviewTips,
    TIP_IDS.filter((id) => id !== PRAISE).map((id) => ({ id, text: TIPS[id] }))
  );
};

// Route for fetching all sentences awaiting approval
export const getPendingApprovalSentences = async (
  req: Request,
  res: Response
) => {
  try {
    // fetch all sentences that are not approved, newest (last edited) first
    answer(res, 200, ReviewQueue, await reviewQueueFor(req.userId));
  } catch (error) {
    failed(res, error);
  }
};

// Route for approving or rejecting sentences
export const updatePendingApprovalSentences = async (
  req: Request,
  res: Response
) => {
  try {
    // The admin middleware on this route has already checked isAdmin.
    // The id must be a real id written as text, and the decision approve or
    // redo (see the contract): an object id would pick out a sentence nobody
    // chose.
    const body = ReviewBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    const { status, sentence, tip } = body.data;

    // The test admin may only review test accounts' sentences (see reviewQueue)
    const which = {
      _id: sentence._id,
      ...(isTestAccount(req.userId) ? { GID: TEST_SENTENCES } : {}),
    };

    // The sentence as it is stored, without Mongoose's conversions: some early
    // sentences hold their date as text (see newestFirst), and a few have none
    const stored = await Sentence.findOne(which, {
      approved: 1,
      toRedo: 1,
      createdAt: 1,
      show: 1,
      author: 1,
      GID: 1,
    }).lean<{ approved?: boolean; toRedo?: boolean; createdAt?: Date | string | null; show: string; author?: Types.ObjectId; GID?: string }>();
    if (!stored) {
      return res.status(404).json({ message: "Sentence not found" });
    }

    // The decision counts only if the sentence is still waiting and still has
    // the date the reviewer's page showed (see ReviewBody): otherwise a stale
    // page could undo another decision, or approve words the reviewer never
    // read. A sentence with no stored date gets a new one each time it's read,
    // so its page can't send it back: only its state is checked (editing it
    // gives it a real date, so an edit still makes the page stale).
    const sameDate = sameDateAs(stored.createdAt, sentence.createdAt);
    if (stored.approved || stored.toRedo || !sameDate) {
      return res.status(409).json({ message: REVIEW_STALE });
    }

    // A card loaded before its family was paused decides nothing: the page
    // gets its list again, without the family. The last read before the write.
    if (await writerIsPaused(stored.author)) {
      return res.status(409).json({ message: REVIEW_STALE });
    }

    // A removed kid's sentence, kept under the stand-in author until a
    // teacher has looked (models/removedKid.ts): either decision deletes it
    // and the reviewer's records of it. First one write, matching what was
    // just read (its author too), marks it decided: from then on no page
    // shows it (the queue lists only waiting sentences; the gallery, likes,
    // recent decisions and undo all leave the stand-in out). Then its
    // records go, then the sentence. If that stops halfway, the timed step
    // that removes kids finishes it: it deletes every stand-in sentence
    // that is no longer waiting.
    if (stored.GID === REMOVED_KID_ID) {
      const _id = new Types.ObjectId(sentence._id);
      const { matchedCount } = await Sentence.collection.updateOne(
        {
          _id,
          GID: REMOVED_KID_ID,
          ...(stored.author ? { author: stored.author } : {}),
          approved: false,
          toRedo: false,
          createdAt: stored.createdAt ?? null,
          show: stored.show,
        },
        { $set: { toRedo: true, decidedAt: new Date() } }
      );
      if (matchedCount === 0) {
        return res.status(409).json({ message: REVIEW_STALE });
      }
      await forgetReviewOf(_id);
      await Sentence.deleteOne({ _id, GID: REMOVED_KID_ID });
      return answer(res, 201, ReviewQueue, await reviewQueueFor(req.userId));
    }

    // One write, matching the stored date and words exactly as read, then
    // the decision's record for the shadow report (models/sentenceWrites.ts).
    // The author is matched too: a sentence that moved to the stand-in
    // author since it was read isn't decided this way.
    const saved = await saveDecision({ _id: sentence._id, createdAt: stored.createdAt, show: stored.show }, status, tip, "teacher", {
      only: { ...(isTestAccount(req.userId) ? { GID: TEST_SENTENCES } : {}), ...(stored.author ? { author: stored.author } : {}) },
      onRecordError: (error) => logger.warn(`Could not record a teacher's decision: ${messageOf(error)}`, { sentence: sentence._id }),
    });
    if (!saved) {
      // It changed between the check and the update
      return res.status(409).json({ message: REVIEW_STALE });
    }

    // send back the updated queue, newest first
    answer(res, 201, ReviewQueue, await reviewQueueFor(req.userId));
  } catch (error) {
    // 500, not 409: the page reads 409 as "changed or already reviewed"
    failed(res, error);
  }
};

// fetch approved sentences from database
export const fetchApprovedSentences = async (req: Request, res: Response) => {
  try {
    // find all approved sentences, newest first
    const approvedSentences = await gallerySentences();

    // GallerySentences, not the Teacher page's SentencesWithAuthor: anyone
    // can read this answer, so each author goes out as a first name and a
    // last initial only (see GalleryAuthor)
    // (one broken record is left out, never the whole gallery)
    answer(res, 200, GallerySentences, rowsThatFit(GallerySentence, approvedSentences));
  } catch (error) {
    failed(res, error);
  }
};

// How many decisions the Teacher page lists to take back at a time: a few
// days of a class's sentences. "Show older" asks for the next ones.
export const RECENT_DECISIONS = 50;

// The sentences teachers approved or sent back most recently, newest
// decision first, each with its author's whole name (admins only, like the
// queue). The same test-account rule as the queue (see reviewQueue): the
// test admin sees only test accounts' decisions, a real teacher everyone's
// but theirs. Sentences decided before decisions were dated have no
// decidedAt; the database puts those after every dated one. Never a
// sentence under the stand-in author (models/removedKid.ts): it has no
// decision to take back.
// With `by: "scribbles"`, only Scribbles' own decisions (decide mode,
// tasks/decide-mode-plan.md, PR 5), newest first, with their own 50. With
// `before`, only those after it in the list ("Show older"), paged on the
// date and the id together, so two decided in the same moment at a page's
// edge are both reached; the undated ones come after the last dated one.
const recentDecisionsFor = async (adminId: string | undefined, { by, before }: DecisionsQueryType = {}) => {
  const [beforeAt, beforeId] = before ? before.split("_") : [];
  // (null finds the undated ones: those with no decidedAt at all)
  const earlier = !before
    ? {}
    : beforeAt === "undated"
      ? { decidedAt: null, _id: { $lt: new Types.ObjectId(beforeId) } }
      : {
          $or: [
            { decidedAt: { $lt: new Date(beforeAt) } },
            { decidedAt: new Date(beforeAt), _id: { $lt: new Types.ObjectId(beforeId) } },
            { decidedAt: null },
          ],
        };
  const rows = await Sentence.find(
    {
      $and: [
        { $or: [{ approved: true }, { toRedo: true }] },
        { GID: isTestAccount(adminId) ? TEST_SENTENCES : { $not: TEST_SENTENCES, ...notFromRemovedKid.GID } },
        by === "scribbles" ? { decidedBy: "scribbles" } : {},
        earlier,
      ],
    },
    "-GID -likedBy"
  )
    .sort({ decidedAt: -1, _id: -1 })
    .limit(RECENT_DECISIONS)
    .populate("author", "firstName lastName -_id");
  return mendedRows(RecentDecision, rows);
};

// Route for the Teacher page's recent decisions
export const getRecentDecisions = async (req: Request, res: Response) => {
  try {
    const query = DecisionsQuery.safeParse(req.query ?? {});
    if (!query.success) {
      return res.status(400).json({ message: firstProblem(query.error) });
    }
    answer(res, 200, RecentDecisions, await recentDecisionsFor(req.userId, query.data));
  } catch (error) {
    failed(res, error);
  }
};

// "Have a look" (tasks/claude-decide-gaps-plan.md, PR 4): the sentences
// Scribbles decided after the big helper cleared a helper's worry, or the
// helpers a worrying word (reviewer/secondLook.ts): a "look"
// mark, set by reviewer/apply.ts, newest decision first, each with its
// author's whole name. The same rules as the recent decisions and the
// queue: the test admin sees only test accounts' sentences, a real teacher
// everyone's but theirs; never the stand-in's; never a paused family's.
// The mark's words are sent only when the kid has changed the sentence
// since (earlierShows), so the teacher reads what worried, never just the
// new words, with worriedNow (a yes or no, never words) when the words
// shown now worried too; the mark itself is never sent.
const looksFor = async (adminId: string | undefined) => {
  const paused = await pausedWriters();
  const theirs = (which: object) => ({
    $and: [
      which,
      { GID: isTestAccount(adminId) ? TEST_SENTENCES : { $not: TEST_SENTENCES, ...notFromRemovedKid.GID } },
      paused.length > 0 ? { author: { $nin: paused } } : {},
    ],
  });
  const listed = (which: object) => Sentence.find(theirs(which), "-GID -likedBy +teacherMark")
    .sort({ decidedAt: -1, _id: -1 })
    .limit(RECENT_DECISIONS)
    .populate("author", "firstName lastName -_id");
  const unseen = { "teacherMark.kind": "look", $or: [{ approved: true }, { toRedo: true }] };
  const rows = await listed(unseen);
  // The last one shown says how many more worries wait behind it
  const more = rows.length < RECENT_DECISIONS ? 0 : Math.max(0, (await Sentence.countDocuments(theirs(unseen))) - rows.length);
  // Then the stuck ones, with a limit of their own so they never push a
  // worry off the list. One with a look mark too is the worry card above.
  const stuck = await listed({ stuck: "new", toRedo: true, "teacherMark.kind": { $ne: "look" } });
  // (whole documents, not lean ones, so an early sentence with no stored
  // date gets one, as everywhere else it's read)
  const worried = rows.map((doc) => {
    const { teacherMark, ...row } = doc.toObject() as { show: string; teacherMark?: { words?: unknown } } & Record<string, unknown>;
    const words = readableWords(teacherMark?.words);
    const earlierShows = [...new Set(words)].filter((said) => said !== row.show);
    // ... and whether the words shown now worried too (decided with a
    // look as well), so the card doesn't read as if only the old words did
    // (tasks/claude-look-note-plan.md)
    if (earlierShows.length === 0) return row;
    return words.includes(row.show) ? { ...row, earlierShows, worriedNow: true } : { ...row, earlierShows };
  });
  // (Mended first, so a row that can't be shown doesn't take the count along)
  const shown = mendedRows(ToLookAt, worried);
  return [
    ...shown.map((row, i) => (more > 0 && i === shown.length - 1 ? { ...row, more } : row)),
    ...mendedRows(ToLookAt, stuck.map((doc) => {
      const { teacherMark: _none, ...row } = doc.toObject() as { teacherMark?: unknown } & Record<string, unknown>;
      return { ...row, stuck: true as const };
    })),
  ];
};

export const getLooks = async (req: Request, res: Response) => {
  try {
    answer(res, 200, Looks, await looksFor(req.userId));
  } catch (error) {
    failed(res, error);
  }
};

// "Seen": a teacher has looked at one of those sentences, so its look mark
// goes. Only a look mark (a worry mark is cleared by the teacher's decision
// in Check in), only on the words the page showed (the same date), only for
// a sentence this admin may decide (as PATCH /Admin), and never a paused
// family's. The decision itself stays as it is.
export const markSeen = async (req: Request, res: Response) => {
  try {
    const body = SeenBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    const id = new Types.ObjectId(body.data.sentence._id);
    const testOnly = isTestAccount(req.userId) ? { GID: TEST_SENTENCES } : {};
    const stored = await Sentence.findOne({ _id: { $eq: id }, ...testOnly }, { createdAt: 1, author: 1, GID: 1 }).lean<{
      createdAt?: Date | string | null;
      author?: Types.ObjectId;
      GID?: string;
    }>();
    if (!stored || stored.GID === REMOVED_KID_ID) {
      return res.status(404).json({ message: "Sentence not found" });
    }
    const sameDate = sameDateAs(stored.createdAt, body.data.sentence.createdAt);
    if (!sameDate || (await writerIsPaused(stored.author))) {
      return res.status(409).json({ message: SEEN_STALE });
    }
    const { matchedCount } = await Sentence.collection.updateOne(
      {
        _id: { $eq: id },
        ...testOnly,
        $or: [
          { "teacherMark.kind": "look", approved: true },
          { "teacherMark.kind": "look", toRedo: true },
          { stuck: "new", toRedo: true, "teacherMark.kind": { $ne: "worry" } },
        ],
        createdAt: stored.createdAt ?? null,
      },
      // (A stuck one stays "seen", so the child keeps the bigger help)
      [{ $set: { stuck: { $cond: [{ $eq: ["$stuck", "new"] }, "seen", "$stuck"] } } }, { $unset: "teacherMark" }]
    );
    if (matchedCount === 0) {
      return res.status(409).json({ message: SEEN_STALE });
    }
    answer(res, 201, Looks, await looksFor(req.userId));
  } catch (error) {
    failed(res, error);
  }
};

// Route for taking back a decision: an approved sentence comes out of the
// gallery, or one sent back with "Try again" stops asking the student to,
// and either way it waits in the Teacher page's queue again, with its words,
// date and likes as they were. Admins only, like the review itself. Who took
// it back, and when, is in the request's log line (its userId, see
// middlewares/requestLog.ts), as it is for the decision itself.
export const undoDecision = async (req: Request, res: Response) => {
  try {
    // The admin middleware on this route has already checked isAdmin. As
    // with a decision, the id must be a real id written as text (see the
    // contract), and $eq says so to the query as well.
    const body = UndoBody.safeParse(req.body ?? {});
    if (!body.success) {
      return res.status(400).json({ message: firstProblem(body.error) });
    }
    const { status, sentence } = body.data;
    const id = new Types.ObjectId(sentence._id);
    // The test admin may only touch test accounts' sentences (see reviewQueue)
    const testOnly = isTestAccount(req.userId) ? { GID: TEST_SENTENCES } : {};

    // As stored, without Mongoose's conversions (see
    // updatePendingApprovalSentences: some early dates are text)
    const stored = await Sentence.findOne(
      { _id: { $eq: id }, ...testOnly },
      { approved: 1, toRedo: 1, createdAt: 1, show: 1, author: 1, GID: 1 }
    ).lean<{ approved?: boolean; toRedo?: boolean; createdAt?: Date | string | null; show: string; author?: Types.ObjectId; GID?: string }>();
    if (!stored) {
      return res.status(404).json({ message: "Sentence not found" });
    }
    // Nothing under the stand-in author is taken back (models/removedKid.ts)
    if (stored.GID === REMOVED_KID_ID) {
      return res.status(409).json({ message: UNDO_STALE });
    }

    // Only the decision the teacher's page showed, on the words it showed: a
    // sentence the student has edited since is already waiting (and may say
    // something new), and one already taken back has nothing to undo
    const decided =
      status === "approve" ? stored.approved === true : stored.toRedo === true && !stored.approved;
    const sameDate = sameDateAs(stored.createdAt, sentence.createdAt);
    if (!decided || !sameDate) {
      return res.status(409).json({ message: UNDO_STALE });
    }

    // A paused family's decision stands until the family is unpaused: taken
    // back, its sentence would wait where no teacher sees it
    if (await writerIsPaused(stored.author)) {
      return res.status(409).json({ message: UNDO_PAUSED, paused: true });
    }

    // One write, matching what was just checked, so nothing can change the
    // sentence in between. Its tip goes too: it came with the decision.
    const { matchedCount } = await Sentence.collection.updateOne(
      {
        _id: { $eq: id },
        ...testOnly,
        ...(status === "approve" ? { approved: true } : { approved: false, toRedo: true }),
        createdAt: stored.createdAt ?? null,
        // The words read above are the words whose decision is taken back
        // (marked below)
        show: { $eq: stored.show },
      },
      // (and its sense highlights: they're for approved sentences)
      // The words taken back are marked in this same write (undoneHashes,
      // models/sentences.ts), so Scribbles never decides them again by
      // itself: the mark can't be lost while the undo stands
      {
        $set: { approved: false, toRedo: false },
        $unset: { tip: "", decidedAt: "", decidedBy: "", stuck: "", senseTags: "", taggedShow: "" },
        $addToSet: { undoneHashes: hashShow(stored.show ?? "") },
        // A teacher's decision kept the mark it cleared: it's back, as it
        // was (seenMark, models/sentences.ts)
        $rename: { seenMark: "teacherMark" },
      }
    );
    if (matchedCount === 0) {
      return res.status(409).json({ message: UNDO_STALE });
    }

    // A send-back taken back doesn't count towards the sentence's limit
    // (redoCount, models/sentences.ts): the teacher changed their mind. Never
    // below 0, for a sentence sent back before the count was kept.
    if (status === "redo") {
      await Sentence.collection.updateOne({ _id: { $eq: id }, redoCount: { $gt: 0 } }, { $inc: { redoCount: -1 } });
    }

    // The shadow report (models/reviewDecisions.ts) mustn't count a decision
    // the teacher took back: the latest one recorded for these words, if it
    // was recorded, is marked undone. The undo has already happened, so a
    // failure here is only logged, as when a decision is recorded.
    try {
      await ReviewDecision.findOneAndUpdate(
        {
          sentence: { $eq: id },
          show: { $eq: stored.show },
          status: { $eq: status },
          undoneAt: { $exists: false },
        },
        { $set: { undoneAt: new Date() } },
        { sort: { decidedAt: -1 } }
      );
    } catch (error) {
      logger.warn(`Could not mark a teacher's decision undone: ${messageOf(error)}`, { sentence: sentence._id });
    }

    // Both lists as they are now: the sentence is back in the queue, and no
    // longer among the decisions
    answer(res, 201, UndoAnswer, {
      queue: await reviewQueueFor(req.userId),
      decisions: await recentDecisionsFor(req.userId),
    });
  } catch (error) {
    // 500, not 409: the page reads 409 as "changed or already taken back"
    failed(res, error);
  }
};
