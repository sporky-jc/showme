// The checks behind `npm run check:contract` (scripts/check-contract.ts
// connects to a database, then runs these). In a file of their own so a
// test can run them against its throwaway database: importing this file
// runs nothing.
//
// They only read. They print counts and the names of fields that don't
// fit, never anything stored in them (no names, emails or sentences).
import type { z } from "zod";
import {
  GallerySentence,
  Sentence as SentenceAnswer,
  SentenceWithAuthor,
  User,
} from "../contract/api.js";
import { gallerySentences } from "../models/gallery.js";
import Profile from "../models/profile.js";
import { Sentence } from "../models/sentences.js";

// Checks each document as the server would send it (the same JSON round
// trip as utils/answer.ts) and prints what doesn't fit, with how often
const check = async (
  label: string,
  documents: AsyncIterable<unknown> | Iterable<unknown>,
  schema: z.ZodType,
  say: (line: string) => void
) => {
  let fit = 0;
  const problems = new Map<string, number>();
  for await (const document of documents) {
    const result = schema.safeParse(JSON.parse(JSON.stringify(document)));
    if (result.success) {
      fit++;
      continue;
    }
    for (const issue of result.error.issues) {
      const where = `${issue.path.join(".") || "(whole document)"}: ${issue.code}`;
      problems.set(where, (problems.get(where) ?? 0) + 1);
    }
  }
  const misfits = [...problems.values()].reduce((sum, n) => sum + n, 0);
  const found = misfits === 1 ? "1 problem" : `${misfits} problems`;
  say(`${label}: ${fit} fit${misfits ? `, ${found}` : ""}`);
  for (const [where, count] of problems) say(`  ${where} (${count}x)`);
  return misfits === 0;
};

// Whether everything in the connected database fits the contract. `say`
// gets each line of the report.
export const checkContract = async (say: (line: string) => void = console.log) => {
  // Every profile is sent as a User (GET /Login, POST /auth); its name is
  // also sent as an Author, which is part of a User
  const profilesFit = await check("Profiles", Profile.find().cursor(), User, say);
  // Every sentence is sent to its student as a Sentence (GET /MyPage)
  const sentencesFit = await check("Sentences", Sentence.find().cursor(), SentenceAnswer, say);
  // Approved ones (Collections) and ones awaiting review (Admin) are also
  // sent with their author's name, as controllers/routes.ts fills it in. A
  // sentence whose author's profile is gone wouldn't fit.
  const withAuthorsFit = await check(
    "Sentences shown with their author",
    Sentence.find({ $or: [{ approved: true }, { toRedo: false }] })
      .populate("author", "firstName lastName -_id")
      .cursor(),
    SentenceWithAuthor,
    say
  );
  // The gallery (GET /Collections) is read its own way: without the
  // schema's fill-ins, and with saved sense highlights (models/gallery.ts).
  // So it is checked as that route reads it, and with the highlights read
  // whatever the owner's switch says: one that doesn't fit would fail the
  // gallery for everyone the day the switch is turned on.
  const galleryFits = await check("The gallery, as it is sent", await gallerySentences(true), GallerySentence, say);
  // Not a question of fitting the contract, but worth knowing: before #64 a
  // profile saved without an id got the placeholder "test". No Google account
  // has that id, so nobody can sign in as one; it would only be leftover data.
  const placeholders = await Profile.countDocuments({ id: "test" });
  say(`Profiles with the old placeholder id "test": ${placeholders}`);
  // Also not about the contract: nothing stops two profiles from holding
  // one id yet. A unique index on `id` can only be built once this is 0.
  // A count only: an id is a Google account's own id, or a kid's. (Profiles
  // with no id at all count as sharing one.)
  const shared = await Profile.aggregate([
    { $group: { _id: "$id", profiles: { $sum: 1 } } },
    { $match: { profiles: { $gt: 1 } } },
    { $count: "ids" },
  ]).allowDiskUse(true);
  say(`Ids held by more than one profile: ${shared[0]?.ids ?? 0}`);
  const allFit = profilesFit && sentencesFit && withAuthorsFit && galleryFits;
  say(allFit ? "Everything fits the contract." : "Some documents don't fit: requests that send them would fail.");
  return allFit;
};
