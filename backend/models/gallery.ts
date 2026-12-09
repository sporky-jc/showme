import mongoose from "mongoose";
import { aiHighlightsShown } from "./ownerSettings.js";
import { notFromRemovedKid } from "./removedKid.js";
import { Sentence } from "./sentences.js";

// Newest first, to the millisecond. Not sorted by the database: some early
// sentences hold their date as text, and the database puts every text date
// after every real one. new Date() reads both kinds, keeping milliseconds
// (unlike Date.parse on a Date, which drops them). The Teacher's list of
// waiting sentences uses it too.
export const newestFirst = <T extends { createdAt: Date }>(sentences: T[]) =>
  sentences.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

// A gallery sentence as read below: plain data, without the schema's
// fill-ins, so the two the contract needs may be missing
type Read = {
  _id: unknown;
  show: string;
  createdAt?: Date | null;
  toRedo?: boolean | null;
  taggedShow?: string;
  senseTags?: unknown[];
};

// A few old sentences have no stored date, and some none for toRedo. One
// such sentence would fail the whole list (the contract needs both), so
// they are filled in here, for the answer only: nothing is written. The
// date is when the sentence was first saved, which its id holds; the
// gallery shows no dates, it only sorts by them. (An id that isn't an
// ObjectId holds no time: that date stays missing, and the contract check
// reports it.)
const filledIn = <T extends Read>(sentence: T) => ({
  ...sentence,
  createdAt:
    sentence.createdAt ?? (sentence._id instanceof mongoose.Types.ObjectId ? sentence._id.getTimestamp() : sentence.createdAt),
  toRedo: sentence.toRedo ?? false,
});

// The gallery's sentences (GET /Collections): approved, newest first, with
// each author's name (the contract, GalleryAuthor, cuts the last name to its
// first letter before it's sent), and with their sense highlights
// (tagger/queue.ts) while the owner shows them to kids
// (models/ownerSettings.ts), kept only while they're for the sentence's
// current words. Hidden, they aren't even read. `withTags` says whether to
// read them, whatever the owner's switch says: the contract check
// (scripts/contractChecks.ts) looks at them either way. Never a sentence
// under the stand-in author (models/removedKid.ts), whatever became of it.
export const gallerySentences = async (withTags?: boolean) => {
  const showTags = withTags ?? (await aiHighlightsShown());
  const read = await Sentence.find({ approved: true, ...notFromRemovedKid }, showTags ? "-GID -likedBy +senseTags +taggedShow" : "-GID -likedBy")
    .populate("author", "firstName lastName -_id")
    .lean<Read[]>();
  // Filled in before the sort: a missing date can't be sorted
  const sentences = newestFirst(read.map(filledIn) as (Read & { createdAt: Date })[]);
  return sentences.map(({ taggedShow, senseTags, ...sentence }) =>
    showTags && taggedShow === sentence.show && Array.isArray(senseTags) ? { ...sentence, senseTags } : sentence
  );
};
