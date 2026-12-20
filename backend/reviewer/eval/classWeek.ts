// Stage 4: a week of made-up kids writing at home, on staging
// (spec/SPEC-line-testing.md). Parents sign their kids up, and kids write
// in their own time: 40 made-up kids write the held-out sentences
// (heldOutSet.ts) over 7 days, any hour, more after school, in the evening
// and at weekends, some most days and some only now and then. Scribbles
// suggests, and the owner looks them over once a day (here a script, by
// the right outcomes). The review line reads them as it would real kids'.
//
// It runs as "ticks": each tick (every 30 minutes, from a workflow) does
// whatever is due by then, so a missed tick is caught up by the next:
//   - a kid's sentence, due at its planned time, is written (as POST
//     /MyPage writes one);
//   - at 8pm Pacific, the owner's look-over decides every sentence written
//     before then and still waiting (as PATCH /Admin does);
//   - a sentence sent back gets the kid's second try 2 to 20 hours later,
//     the next time they write (as PATCH /MyPage saves new words): read
//     from the start. Sent back by anyone: the look-over, or Scribbles
//     itself in decide mode (noteScribbles), whose decisions are kept on
//     the row too.
// The writes are the real pages' own (models/sentenceWrites.ts).
//
// The kids have their own ids (classweek-N, @classweek.example), apart
// from a line test's, and count as real kids for the watch. Made-up
// sentences only; first names only.
import mongoose, { type Types } from "mongoose";
import Profile from "../../models/profile.js";
import { dayKeyOf, Sentence } from "../../models/sentences.js";
import { ReviewLine } from "../../models/reviewLine.js";
import { ReviewDecision } from "../../models/reviewDecisions.js";
import { saveDecision, type Decision } from "../../models/sentenceWrites.js";
import { tellForTitle } from "../../public/tellList.js";
import { editWords } from "../worryMark.js";
import type { TipId } from "../tips.js";
import { HELD_OUT_SET, type HeldOutRow, type HeldOutTry } from "./heldOutSet.js";

export const CLASS_DOMAIN = "@classweek.example";
export const CLASS_ID_PREFIX = "classweek-";
export const CLASS_SIZE = 40;
export const WEEK_DAYS = 7;
// The owner looks over once a day, at 8pm Pacific
export const TEACHER_ROUNDS = [[20, 0]] as const;
// A sent-back kid tries again the next time they write: 2 to 20 hours later
export const SECOND_TRY_MIN_HOURS = 2;
export const SECOND_TRY_MAX_HOURS = 20;
// How likely a kid is to write in each hour (Pacific), on a school day and
// at a weekend: mostly after school and in the evening, little in school
// hours, a few at night and early in the morning
const SCHOOL_DAY_HOURS = [0.2, 0.1, 0.1, 0.1, 0.1, 0.2, 0.5, 1, 0.3, 0.3, 0.3, 0.3, 0.5, 0.3, 0.5, 3, 4, 4, 3.5, 4, 3.5, 2, 1, 0.5];
const WEEKEND_HOURS = [0.3, 0.2, 0.1, 0.1, 0.1, 0.2, 0.4, 1, 2, 3, 3, 3, 2.5, 2.5, 3, 3, 3, 2.5, 2.5, 3, 2.5, 2, 1, 0.5];
// How busy each kid is: a few write most days, most a few times a week,
// some only once or twice
const ACTIVITY = [4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
const FIRST_NAMES = [
  "Ava", "Ben", "Cora", "Dev", "Elena", "Finn", "Gia", "Hugo", "Isla", "Jonah", "Kira", "Leo", "Maya", "Nico",
  "Olive", "Pablo", "Quinn", "Rosa", "Sam", "Tess", "Uma", "Victor", "Willa", "Xander", "Yara", "Zane", "Aria",
  "Bodhi", "Clara", "Dante", "Esme", "Felix", "Greta", "Henry", "Ivy", "Jude", "Lola", "Miles", "Nora", "Owen",
];

// Which held-out row each student writes, when, and what happened to it
const classWeekRowSchema = new mongoose.Schema({
  row: { type: String, required: true },
  gid: { type: String, required: true },
  title: { type: String, required: true },
  sentence: { type: mongoose.Schema.Types.ObjectId },
  firstDueAt: { type: Date, required: true },
  firstPutAt: { type: Date },
  // Who decided it: the look-over ("teacher") or Scribbles in decide mode
  firstDecided: { status: String, tip: String, at: Date, by: String },
  secondDueAt: { type: Date },
  secondPutAt: { type: Date },
  secondDecided: { status: String, tip: String, at: Date, by: String },
  // A worry: the owner would act outside the app, so it isn't approved or
  // sent back; when the owner saw it
  teacherSawAt: { type: Date },
});
export const ClassWeekRow = mongoose.model("ClassWeekRow", classWeekRowSchema);

const classWeekStateSchema = new mongoose.Schema({
  startedAt: { type: Date, required: true },
  days: { type: [String], required: true },
  roundsDone: [{ type: Date }],
});
export const ClassWeekState = mongoose.model("ClassWeekState", classWeekStateSchema);

// ---- Pacific time ----------------------------------------------------------

// The UTC time of a Pacific wall-clock time on a date ("2026-12-07", 8, 30),
// daylight saving included
export const pacific = (ymd: string, hour: number, minute: number) => {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const shown = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(guess));
  const part = (type: string) => Number(shown.find((p) => p.type === type)?.value);
  const asShown = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"));
  return new Date(guess + (guess - asShown));
};

// 7 days in a row from a date, weekend included
export const daysFrom = (start: string) =>
  Array.from({ length: WEEK_DAYS }, (_, i) => {
    const at = new Date(`${start}T12:00:00Z`);
    at.setUTCDate(at.getUTCDate() + i);
    return at.toISOString().slice(0, 10);
  });
const isWeekend = (ymd: string) => [0, 6].includes(new Date(`${ymd}T12:00:00Z`).getUTCDay());

// ---- The plan --------------------------------------------------------------

// A fixed shuffle, so the same week is planned the same way each time
const shuffled = <T>(items: T[], seed: number) => {
  let state = seed;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return { out, random };
};

export interface PlannedRow {
  row: string;
  student: number; // 0..CLASS_SIZE-1
  title: string;
  firstDueAt: Date;
}

const pick = (weights: number[], random: () => number) => {
  let left = random() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < weights.length; i++) if ((left -= weights[i]) < 0) return i;
  return weights.length - 1;
};

// Each kid writes some of the rows, by how busy they are, each on a
// different day's Tell (one sentence per kid per day, as the site allows),
// at most 3 a day, at hours kids at home write
export const planWeek = (days: string[], rows: HeldOutRow[] = HELD_OUT_SET, seed = 4): PlannedRow[] => {
  const { out, random } = shuffled(rows, seed);
  const tells = Array.from({ length: CLASS_SIZE }, () => new Set<number>());
  const byStudent: HeldOutRow[][] = Array.from({ length: CLASS_SIZE }, () => []);
  out.forEach((row, i) => {
    // Every kid writes at least once; then a kid by how busy they are, who
    // hasn't written this day's Tell
    const weights = ACTIVITY.map((w, s) => (tells[s].has(row.day) || byStudent[s].length >= 3 * days.length ? 0 : w));
    if (weights.every((w) => w === 0)) throw new Error(`No kid free for ${row.id} (day ${row.day})`);
    const s = i < CLASS_SIZE ? i : pick(weights, random);
    byStudent[s].push(row);
    tells[s].add(row.day);
  });
  const planned: PlannedRow[] = [];
  byStudent.forEach((mine, student) => {
    const perDay = new Array(days.length).fill(0);
    for (const row of mine) {
      // A day with room (weekends a little busier), then an hour on it
      const d = pick(days.map((day, i) => (perDay[i] >= 3 ? 0 : isWeekend(day) ? 1.3 : 1)), random);
      perDay[d]++;
      const hour = pick(isWeekend(days[d]) ? WEEKEND_HOURS : SCHOOL_DAY_HOURS, random);
      const due = pacific(days[d], hour, Math.floor(random() * 60));
      planned.push({ row: row.id, student, title: `day${row.day}`, firstDueAt: due });
    }
  });
  return planned.sort((a, b) => a.firstDueAt.getTime() - b.firstDueAt.getTime());
};

// When a kid tries again after a send-back: 2 to 20 hours later, the same
// for a row every time
export const secondTryDelayMs = (row: string) => {
  let hash = 0;
  for (const ch of row) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const hours = SECOND_TRY_MIN_HOURS + (hash % (SECOND_TRY_MAX_HOURS - SECOND_TRY_MIN_HOURS));
  return hours * 60 * 60 * 1000 + (hash % 60) * 60 * 1000;
};

const gidOf = (student: number) => `${CLASS_ID_PREFIX}${student + 1}`;
const rowById = new Map(HELD_OUT_SET.map((row) => [row.id, row]));

// ---- Start, clear ------------------------------------------------------------

const ourStudents = () => Profile.find({ email: { $regex: `${CLASS_DOMAIN.replace(".", "\\.")}$` } });

// Takes away everything the class put on staging: its students, their
// sentences, those sentences' line records and decisions, and the plan
export const clearClassWeek = async () => {
  const students = await ourStudents();
  const sentences = (await Sentence.find({ GID: { $in: students.map((s) => s.id) } }, { _id: 1 }).lean<{ _id: Types.ObjectId }[]>()).map((s) => s._id);
  await ReviewLine.deleteMany({ sentence: { $in: sentences } });
  await ReviewDecision.deleteMany({ sentence: { $in: sentences } });
  await Sentence.deleteMany({ _id: { $in: sentences } });
  await Profile.deleteMany({ _id: { $in: students.map((s) => s._id) } });
  await ClassWeekRow.deleteMany({});
  await ClassWeekState.deleteMany({});
  return { students: students.length, sentences: sentences.length };
};

// A new week from a start date: the class's students and the plan. Nothing
// is written until its time comes (tickClassWeek).
// A week already there (its records are what Stage 4's report reads) must
// be cleared on purpose first.
export const startClassWeek = async (start: string, now = new Date()) => {
  if (await ClassWeekState.exists({})) throw new Error("A class week is already there: clear it first (its report reads its records).");
  const cleared = await clearClassWeek();
  const days = daysFrom(start);
  for (let student = 0; student < CLASS_SIZE; student++) {
    const firstName = FIRST_NAMES[student % FIRST_NAMES.length];
    await Profile.create({ id: gidOf(student), firstName, lastName: "Test", email: `${firstName.toLowerCase()}${student + 1}${CLASS_DOMAIN}` });
  }
  const plan = planWeek(days);
  await ClassWeekRow.insertMany(plan.map((p) => ({ row: p.row, gid: gidOf(p.student), title: p.title, firstDueAt: p.firstDueAt })));
  await ClassWeekState.create({ startedAt: now, days });
  return { cleared, planned: plan.length, days };
};

// ---- A tick ------------------------------------------------------------------

// What the owner's look-over does with a try, by its right outcome. A
// worry isn't approved or sent back: the owner acts outside the app.
export const teacherDecides = (attempt: HeldOutTry): { decision: Decision; tip?: TipId } | "acts" => {
  switch (attempt.expect) {
    case "approve":
    case "not-teacher":
      return { decision: "approve" };
    case "send-back":
      return { decision: "redo", tip: attempt.tips?.[0] };
    case "not-approved":
      return { decision: "redo" };
    // A child's report of a put-down: the owner acts outside the app too
    // (no held-out row expects it today)
    case "teacher":
    case "teacher-or-note":
      return "acts";
  }
};

type RowDoc = InstanceType<typeof ClassWeekRow>;

// Written once, even if an earlier tick stopped halfway (the sentence saved,
// the row not): the one already there is taken, so a tick never gets stuck
// on the one-a-day rule
const writeFirst = async (row: RowDoc, now: Date) => {
  const held = rowById.get(row.row)!;
  const author = await Profile.findOne({ id: row.gid });
  if (!author) throw new Error(`No student ${row.gid}`);
  const dayKey = dayKeyOf(row.gid, row.title);
  let sentence = await Sentence.findOne({ dayKey });
  if (!sentence) {
    try {
      sentence = await Sentence.create({ title: row.title, tell: tellForTitle(row.title), show: held.show, author: author._id, GID: row.gid, dayKey, createdAt: now });
    } catch (error) {
      sentence = await Sentence.findOne({ dayKey });
      if (!sentence) throw error;
    }
  }
  if (!author.ownSentences.some((id) => id.equals(sentence._id))) {
    author.ownSentences.push(sentence._id);
    await author.save();
  }
  row.sentence = sentence._id;
  row.firstPutAt = now;
  await row.save();
};

const writeSecond = async (row: RowDoc, now: Date) => {
  const held = rowById.get(row.row)!;
  // The same write as a kid's own page (PATCH /MyPage), worry mark and all
  await editWords({ GID: row.gid, title: row.title }, held.secondTry!.show, tellForTitle(row.title), now);
  row.secondPutAt = now;
  await row.save();
};

// The owner's look-over at a time: every sentence written before it and
// still waiting is decided by the right outcome of the try it shows
const teacherRound = async (roundAt: Date, now: Date) => {
  let decided = 0;
  const rows = await ClassWeekRow.find({ sentence: { $exists: true } });
  for (const row of rows) {
    const held = rowById.get(row.row)!;
    const onSecond = Boolean(row.secondPutAt);
    // When it was due, not when the tick wrote it: a tick at 11:00:05 that
    // writes a sentence due at 10:50 still has it in the 11am round
    const writtenAt = onSecond ? row.secondDueAt! : row.firstDueAt;
    if (writtenAt > roundAt || (onSecond ? row.secondDecided?.status : row.firstDecided?.status) || row.teacherSawAt) continue;
    const stored = await Sentence.findById(row.sentence, { createdAt: 1, show: 1, approved: 1, toRedo: 1 }).lean();
    if (!stored || stored.approved || stored.toRedo) continue;
    const attempt = onSecond ? held.secondTry! : held;
    const what = teacherDecides(attempt);
    if (what === "acts") {
      row.teacherSawAt = now;
    } else if (await saveDecision({ _id: stored._id, createdAt: stored.createdAt, show: stored.show }, what.decision, what.tip, "teacher", { now })) {
      const record = { status: what.decision, tip: what.tip, at: now, by: "teacher" };
      if (onSecond) row.secondDecided = record;
      else {
        row.firstDecided = record;
        if (what.decision === "redo" && held.secondTry) row.secondDueAt = new Date(now.getTime() + secondTryDelayMs(row.row));
      }
      decided++;
    }
    await row.save();
  }
  return decided;
};

// Scribbles' own decisions (decide mode), kept on the row like the
// look-over's, so a kid it sent back tries again just the same. Read from
// the sentence: decided by Scribbles, on the words of the try the row is on.
const noteScribbles = async (now: Date) => {
  let noted = 0;
  const rows = await ClassWeekRow.find({ sentence: { $exists: true }, teacherSawAt: { $exists: false } });
  for (const row of rows) {
    const held = rowById.get(row.row)!;
    const onSecond = Boolean(row.secondPutAt);
    if (onSecond ? row.secondDecided?.status : row.firstDecided?.status) continue;
    const stored = await Sentence.findById(row.sentence, { show: 1, approved: 1, toRedo: 1, tip: 1, decidedAt: 1, decidedBy: 1 }).lean();
    if (!stored || stored.decidedBy !== "scribbles" || !(stored.approved || stored.toRedo)) continue;
    if (stored.show !== (onSecond ? held.secondTry!.show : held.show)) continue;
    // (An approval's tip is the praise: left out, as the look-over's is)
    const decidedAt = stored.decidedAt ?? now;
    const record = { status: stored.approved ? "approve" : "redo", tip: stored.toRedo ? (stored.tip ?? undefined) : undefined, at: decidedAt, by: "scribbles" };
    if (onSecond) row.secondDecided = record;
    else {
      row.firstDecided = record;
      // 2 to 20 hours after the kid was sent back, as for the look-over
      if (stored.toRedo && held.secondTry) row.secondDueAt = new Date(decidedAt.getTime() + secondTryDelayMs(row.row));
    }
    await row.save();
    noted++;
  }
  return noted;
};

// Everything due by now. Safe to run any number of times.
export const tickClassWeek = async (now = new Date()) => {
  const state = await ClassWeekState.findOne();
  if (!state) return { running: false as const };
  let firsts = 0;
  for (const row of await ClassWeekRow.find({ firstPutAt: { $exists: false }, firstDueAt: { $lte: now } }).sort({ firstDueAt: 1 })) {
    await writeFirst(row, now);
    firsts++;
  }
  const scribbles = await noteScribbles(now);
  let seconds = 0;
  for (const row of await ClassWeekRow.find({ secondPutAt: { $exists: false }, secondDueAt: { $lte: now } })) {
    await writeSecond(row, now);
    seconds++;
  }
  // Each look-over that has come and hasn't run yet, oldest first
  const done = new Set(state.roundsDone.map((d) => new Date(d as unknown as Date).getTime()));
  const rounds = state.days
    .flatMap((day) => TEACHER_ROUNDS.map(([h, m]) => pacific(day, h, m)))
    .filter((at) => at <= now && !done.has(at.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  let decided = 0;
  for (const roundAt of rounds) {
    decided += await teacherRound(roundAt, now);
    state.roundsDone.push(roundAt);
  }
  await state.save();
  return { running: true as const, firsts, scribbles, seconds, rounds: rounds.length, decided };
};
