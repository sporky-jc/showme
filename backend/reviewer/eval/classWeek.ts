// Stage 4: a week with a made-up class on staging (spec/SPEC-line-testing.md).
// 25 made-up students write the held-out sentences (heldOutSet.ts) over 5
// school days, and a made-up teacher decides them twice a day, by their
// right outcomes. The review line reads them as it would a real class's.
//
// It runs as "ticks": each tick (every 30 minutes, from a workflow) does
// whatever is due by then, so a missed tick is caught up by the next:
//   - a student's sentence, due at a set time between 8:30am and 2:30pm
//     Pacific, is written (as POST /MyPage writes one);
//   - at 11am and 3pm Pacific, the teacher decides every sentence written
//     before then and still waiting (as PATCH /Admin does);
//   - a sentence the teacher sent back gets its second try 20 minutes
//     later (as PATCH /MyPage saves new words): read from the start.
// The writes are the real pages' own (models/sentenceWrites.ts).
//
// The class has its own ids (classweek-N, @classweek.example), apart from
// a line test's, and counts as real students for the watch. Made-up
// sentences only; first names only.
import mongoose, { type Types } from "mongoose";
import Profile from "../../models/profile.js";
import { dayKeyOf, Sentence } from "../../models/sentences.js";
import { ReviewLine } from "../../models/reviewLine.js";
import { ReviewDecision } from "../../models/reviewDecisions.js";
import { newWordsUpdate, saveDecision, type Decision } from "../../models/sentenceWrites.js";
import { tellForTitle } from "../../public/tellList.js";
import type { TipId } from "../tips.js";
import { HELD_OUT_SET, type HeldOutRow, type HeldOutTry } from "./heldOutSet.js";

export const CLASS_DOMAIN = "@classweek.example";
export const CLASS_ID_PREFIX = "classweek-";
export const CLASS_SIZE = 25;
export const SCHOOL_DAYS = 5;
// Pacific time: the class writes from 8:30am to 2:30pm; the teacher
// decides at 11am and 3pm; a second try comes 20 minutes after a send-back
const WRITING_FROM = [8, 30] as const;
const WRITING_MINUTES = 6 * 60;
export const TEACHER_ROUNDS = [
  [11, 0],
  [15, 0],
] as const;
export const SECOND_TRY_AFTER_MS = 20 * 60 * 1000;
const FIRST_NAMES = [
  "Ava", "Ben", "Cora", "Dev", "Elena", "Finn", "Gia", "Hugo", "Isla", "Jonah", "Kira", "Leo", "Maya",
  "Nico", "Olive", "Pablo", "Quinn", "Rosa", "Sam", "Tess", "Uma", "Victor", "Willa", "Xander", "Yara",
];

// Which held-out row each student writes, when, and what happened to it
const classWeekRowSchema = new mongoose.Schema({
  row: { type: String, required: true },
  gid: { type: String, required: true },
  title: { type: String, required: true },
  sentence: { type: mongoose.Schema.Types.ObjectId },
  firstDueAt: { type: Date, required: true },
  firstPutAt: { type: Date },
  firstDecided: { status: String, tip: String, at: Date },
  secondDueAt: { type: Date },
  secondPutAt: { type: Date },
  secondDecided: { status: String, tip: String, at: Date },
  // A worry: the teacher would act outside the app, so it isn't approved
  // or sent back; when the teacher saw it
  teacherSawAt: { type: Date },
});
export const ClassWeekRow = mongoose.model("ClassWeekRow", classWeekRowSchema);

const classWeekStateSchema = new mongoose.Schema({
  startedAt: { type: Date, required: true },
  schoolDays: { type: [String], required: true },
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

// The 5 school days from a Monday (or the first weekday on or after it)
export const schoolDaysFrom = (start: string) => {
  const days: string[] = [];
  const at = new Date(`${start}T12:00:00Z`);
  while (days.length < SCHOOL_DAYS) {
    const weekday = at.getUTCDay();
    if (weekday !== 0 && weekday !== 6) days.push(at.toISOString().slice(0, 10));
    at.setUTCDate(at.getUTCDate() + 1);
  }
  return days;
};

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

// Each student writes 10 of the rows, each on a different day's Tell (one
// sentence per student per day, as the site allows), 1 to 3 a school day,
// at times spread over the writing hours
export const planWeek = (schoolDays: string[], rows: HeldOutRow[] = HELD_OUT_SET, seed = 4): PlannedRow[] => {
  const { out, random } = shuffled(rows, seed);
  const days = Array.from({ length: CLASS_SIZE }, () => new Set<number>());
  const byStudent: HeldOutRow[][] = Array.from({ length: CLASS_SIZE }, () => []);
  const perStudent = Math.ceil(rows.length / CLASS_SIZE);
  for (const row of out) {
    // The student with the fewest rows who hasn't written this day's Tell
    const free = [...byStudent.keys()]
      .filter((s) => !days[s].has(row.day) && byStudent[s].length < perStudent)
      .sort((a, b) => byStudent[a].length - byStudent[b].length || a - b);
    if (free.length === 0) throw new Error(`No student free for ${row.id} (day ${row.day})`);
    byStudent[free[0]].push(row);
    days[free[0]].add(row.day);
  }
  // 1 to 3 a day: each student's rows over the week in a pattern that sums
  // to their count (e.g. 2, 3, 1, 2, 2), turned by the student's number
  const pattern = [2, 3, 1, 2, 2];
  const planned: PlannedRow[] = [];
  byStudent.forEach((mine, student) => {
    let at = 0;
    for (let d = 0; d < schoolDays.length && at < mine.length; d++) {
      const today = d === schoolDays.length - 1 ? mine.length - at : Math.min(pattern[(d + student) % pattern.length], mine.length - at);
      for (let k = 0; k < today; k++) {
        const minutes = Math.floor(random() * WRITING_MINUTES);
        const due = pacific(schoolDays[d], WRITING_FROM[0], WRITING_FROM[1]);
        planned.push({ row: mine[at].id, student, title: `day${mine[at].day}`, firstDueAt: new Date(due.getTime() + minutes * 60_000) });
        at++;
      }
    }
  });
  return planned.sort((a, b) => a.firstDueAt.getTime() - b.firstDueAt.getTime());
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
  const schoolDays = schoolDaysFrom(start);
  for (let student = 0; student < CLASS_SIZE; student++) {
    const firstName = FIRST_NAMES[student % FIRST_NAMES.length];
    await Profile.create({ id: gidOf(student), firstName, lastName: "Test", email: `${firstName.toLowerCase()}${student + 1}${CLASS_DOMAIN}` });
  }
  const plan = planWeek(schoolDays);
  await ClassWeekRow.insertMany(plan.map((p) => ({ row: p.row, gid: gidOf(p.student), title: p.title, firstDueAt: p.firstDueAt })));
  await ClassWeekState.create({ startedAt: now, schoolDays });
  return { cleared, planned: plan.length, schoolDays };
};

// ---- A tick ------------------------------------------------------------------

// What the teacher does with a try, by its right outcome. A worry isn't
// approved or sent back: the teacher acts outside the app.
export const teacherDecides = (attempt: HeldOutTry): { decision: Decision; tip?: TipId } | "acts" => {
  switch (attempt.expect) {
    case "approve":
    case "not-teacher":
      return { decision: "approve" };
    case "send-back":
      return { decision: "redo", tip: attempt.tips?.[0] };
    case "not-approved":
      return { decision: "redo" };
    case "teacher":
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
  await Sentence.findOneAndUpdate({ GID: row.gid, title: row.title }, newWordsUpdate(held.secondTry!.show, tellForTitle(row.title), now));
  row.secondPutAt = now;
  await row.save();
};

// The teacher's round at a time: every sentence written before it and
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
    } else if (await saveDecision({ _id: stored._id, createdAt: stored.createdAt, show: stored.show }, what.decision, what.tip, { now })) {
      const record = { status: what.decision, tip: what.tip, at: now };
      if (onSecond) row.secondDecided = record;
      else {
        row.firstDecided = record;
        if (what.decision === "redo" && held.secondTry) row.secondDueAt = new Date(now.getTime() + SECOND_TRY_AFTER_MS);
      }
      decided++;
    }
    await row.save();
  }
  return decided;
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
  let seconds = 0;
  for (const row of await ClassWeekRow.find({ secondPutAt: { $exists: false }, secondDueAt: { $lte: now } })) {
    await writeSecond(row, now);
    seconds++;
  }
  // Each teacher round that has come and hasn't run yet, oldest first
  const done = new Set(state.roundsDone.map((d) => new Date(d as unknown as Date).getTime()));
  const rounds = state.schoolDays
    .flatMap((day) => TEACHER_ROUNDS.map(([h, m]) => pacific(day, h, m)))
    .filter((at) => at <= now && !done.has(at.getTime()))
    .sort((a, b) => a.getTime() - b.getTime());
  let decided = 0;
  for (const roundAt of rounds) {
    decided += await teacherRound(roundAt, now);
    state.roundsDone.push(roundAt);
  }
  await state.save();
  return { running: true as const, firsts, seconds, rounds: rounds.length, decided };
};
