import { logger } from "firebase-functions/logger";
import { Types } from "mongoose";
import type { z } from "zod";
import { REASONS } from "../reviewer/contract.js";

// A list is sent whole or not at all (utils/answer.ts), so one broken record
// used to answer 500 for everyone's: an empty Teacher page, worries and all,
// or no Gallery. These look at each row by itself first.

type Row = Record<string, unknown>;

// As JSON sends it: ids and dates become text, which the contract describes
const plain = (row: unknown): Row => JSON.parse(JSON.stringify(row));
const isText = (value: unknown): value is string => typeof value === "string";

// Told to whoever reads the logs, until the record is put right: which
// sentence, and the names of the fields. Never what they hold. Once from each
// running copy of the server, as anyone can load the Gallery any number of times.
const told = new Set<string>();
export const tellOnce = (said: string, about: { sentence: string; fields?: string }) => {
  const key = JSON.stringify([said, about]);
  if (told.has(key)) return;
  told.add(key);
  logger.error(said, about);
};
const report = (said: string, row: Row, error: z.ZodError) =>
  tellOnce(said, {
    sentence: isText(row._id) ? row._id : "no id",
    fields: [...new Set(error.issues.map((issue) => issue.path.join(".")))].join(", "),
  });

// The Gallery's rows that fit. One that doesn't is left out, unless only its
// sense highlights don't: it's shown without them.
export const rowsThatFit = (schema: z.ZodType, rows: unknown[]) =>
  rows.map(plain).flatMap((row) => {
    const { error } = schema.safeParse(row);
    if (!error) return [row];
    if (error.issues.every((issue) => issue.path[0] === "senseTags")) {
      report("A sentence was shown without its highlights: they don't fit the contract", row, error);
      const { senseTags: _broken, ...rest } = row;
      return [rest];
    }
    report("A sentence was left out: its record doesn't fit the contract", row, error);
    return [];
  });

// Scribbles' note, when it doesn't fit. One that says the sentence worries
// becomes a plain Check in, with the reasons that do fit: the card must
// still come first. One the review line would decide and still tell the
// teacher about, as a worry, keeps that. Any other is dropped: the teacher
// reads it without one.
const mendedNote = (note: unknown, hasEarlierWords: boolean) => {
  const { reasons, teacher } = (note ?? {}) as { reasons?: unknown; teacher?: unknown };
  const said = Array.isArray(reasons) ? reasons : [reasons];
  if (!said.includes("worrying") && teacher !== "worry") return undefined;
  return {
    verdict: "unsure",
    tip: null,
    // ("words-changed" makes the note speak of the earlier words)
    reasons: REASONS.filter((reason) => said.includes(reason) && (reason !== "words-changed" || hasEarlierWords)),
    ...(teacher === "worry" ? { teacher } : {}),
  };
};

const savedAt = (id: unknown) => (isText(id) && Types.ObjectId.isValid(id) ? new Types.ObjectId(id).getTimestamp().toISOString() : undefined);

const mended = (row: Row, error: z.ZodError): Row => {
  const broken = new Set(error.issues.map((issue) => issue.path[0]));
  const fixed = { ...row };
  const author = row.author as { firstName?: unknown; lastName?: unknown } | null | undefined;
  for (const field of broken) {
    if (field === "author") {
      fixed.author = {
        firstName: isText(author?.firstName) ? author.firstName : "No name",
        ...(isText(author?.lastName) ? { lastName: author.lastName } : {}),
      };
    } else if (field === "title" || field === "tell" || field === "show") fixed[field] = "";
    else if (field === "approved" || field === "toRedo") fixed[field] = Boolean(row[field]);
    else if (field === "createdAt") fixed.createdAt = savedAt(row._id);
    // An extra the row can do without (the note is put back below)
    else if (field !== "_id") delete fixed[field as string];
  }
  if (broken.has("suggestion")) {
    const note = mendedNote(row.suggestion, Array.isArray(fixed.earlierShows));
    if (note) fixed.suggestion = note;
  }
  return fixed;
};

// A Teacher page list's rows (the queue, recent decisions, "Have a look"),
// each one that doesn't fit mended so the teacher still sees it: a worry must
// never drop off a list without a word. Only one that can't be mended (it has
// no id to decide it by) is left out.
export const mendedRows = (schema: z.ZodType, rows: unknown[]) =>
  rows.map(plain).flatMap((row) => {
    const { error } = schema.safeParse(row);
    if (!error) return [row];
    const fixed = mended(row, error);
    const still = schema.safeParse(fixed).error;
    report(still ? "A sentence was left out: its record doesn't fit the contract" : "A sentence was mended to show it: its record doesn't fit the contract", row, still ?? error);
    return still ? [] : [fixed];
  });
