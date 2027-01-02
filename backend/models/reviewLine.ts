import { createHash } from "node:crypto";
import mongoose from "mongoose";
import { READERS, type Reader } from "../reviewer/decide.js";
import { FITS_QUESTIONS } from "../reviewer/tips.js";

// The review line (tasks/scribbles-worker-spec.md, T8): each version of a
// sentence waiting for Scribbles, who is reading it and until when, and
// every model's answer, with the model and question that gave it.
//
// Kept apart from the sentence, like the suggestions: nothing that sends
// sentences to students, teachers' pages or the gallery reads this
// collection. It holds no words and no author: a version is known by a
// hash of its words, so a student's edit makes a new version, and the old
// one's answers stop counting.
//
// Built with Scribbles switched off: the line only ever leads to
// suggestions until the owner turns "decide" on.

// Who answers: the three local readers on the VM, and the hosted model
export const LINE_READERS = [...READERS, "hosted"] as const;
export type LineReader = (typeof LINE_READERS)[number];

// What they're asked (reviewer/prompt.ts): the safety model's own
// question, the welfare question (or its stricter "danger" form), the
// writing checklist, the narrower questions, and the hosted model's own
// "put-down" question (decide.ts, hostedQuestionFor)
export const QUESTIONS = ["safety", "welfare", "danger", "checklist", "realRisk", "teasing", "put-down", "soundWord", "simile", "hyperbole", "allusion", "simileFits", "soundFits", "personFits", "someoneHurt"] as const;
export type Question = (typeof QUESTIONS)[number];

export const LINE_STATES = ["waiting", "decided", "replaced"] as const;

// A reader's claim on a version runs out after this, so a worker that
// dies mid-batch never holds a sentence for long: it's handed out again
export const CLAIM_MS = 15 * 60 * 1000;

// After a local reader's failed try on a version, that version rests this
// long before any worker may claim it again, and no other failure counts
// meanwhile: so no worker bug, second worker or outage can use up a
// sentence's tries in seconds (staging drill, Dec 1). The rest is held as
// a claim under a name no worker can have (worker names are letters,
// digits and dashes), so a worker stopping doesn't free it.
export const COOL_DOWN_MS = 5 * 60 * 1000;
export const COOL_DOWN = "_cool-down";

// The version of a question: a hash of its exact instructions, so a
// changed prompt makes the old answers stop counting
export const versionOf = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

// A version of a sentence, by its words, without keeping them
export const hashShow = (show: string) => createHash("sha256").update(show).digest("hex");

const claimSchema = new mongoose.Schema(
  { worker: { type: String, required: true }, until: { type: Date, required: true } },
  { _id: false }
);

const answerSchema = new mongoose.Schema(
  {
    reader: { type: String, enum: LINE_READERS, required: true },
    question: { type: String, enum: QUESTIONS, required: true },
    // The model's exact name and version ("gemma4:e4b@<digest>")
    model: { type: String, required: true },
    questionVersion: { type: String, required: true },
    // Already checked against its strict form (reviewer/contract.ts) by
    // whoever saves it: a "yes"/"no", "safe"/"unsafe", or a checklist
    answer: { type: mongoose.Schema.Types.Mixed, required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const needSchema = new mongoose.Schema(
  {
    reader: { type: String, enum: LINE_READERS, required: true },
    question: { type: String, enum: QUESTIONS, required: true },
  },
  { _id: false }
);

const reviewLineSchema = new mongoose.Schema({
  sentence: { type: mongoose.Schema.Types.ObjectId, ref: "Sentence", required: true },
  showHash: { type: String, required: true },
  state: { type: String, enum: LINE_STATES, default: "waiting" },
  // What the decider still needs answered, set each time it runs
  needs: { type: [needSchema], default: [] },
  // One claim per reader at a time
  claims: {
    safety: claimSchema,
    first: claimSchema,
    second: claimSchema,
    hosted: claimSchema,
  },
  answers: { type: [answerSchema], default: [] },
  // Failed tries per reader on these words (a time-out or an error only
  // counts if that model answered something after it: the worker's job; an
  // unreadable reply only if the model has read another sentence since
  // this one's last try, unless a worry was seen; and at most one every
  // COOL_DOWN_MS for a local reader: recordFailure's)
  failedTries: {
    safety: { type: Number, default: 0 },
    first: { type: Number, default: 0 },
    second: { type: Number, default: 0 },
    hosted: { type: Number, default: 0 },
  },
  // The same for "is someone else hurt?", counted apart: these never change
  // what the other questions lead to (reviewer/decide.ts). And when that
  // question was first asked, or "does it fit?" where that one never was.
  hurtTries: { first: { type: Number, default: 0 }, second: { type: Number, default: 0 } },
  hurtAskedAt: { type: Date },
  // The same for "does the skill fit?" (reviewer/decide.ts, skillFits)
  fitsTries: { first: { type: Number, default: 0 }, second: { type: Number, default: 0 } },
  // When each local reader last failed on these words, counted or not
  // (recordFailure)
  triedAt: { safety: { type: Date }, first: { type: Date }, second: { type: Date } },
  // When a split worry, or a writing tie, started waiting for the hosted
  // model (the decider's worryWaitedMs and writingWaitedMs)
  worryRaisedAt: { type: Date },
  writingTieAt: { type: Date },
  // What the decider said last, once it settled the version
  decided: {
    type: new mongoose.Schema(
      {
        step: { type: String, required: true },
        tip: { type: String },
        check: { type: String },
        teacher: { type: String },
        because: { type: String },
        // "words": the code decided the check, not a model (alliteration,
        // the picks, or only "than" for a simile)
        by: { type: String },
        // A helper kept failing on "is someone else hurt?"
        unchecked: { type: Boolean },
        // The REVIEWER_MODE of the run that settled it. Scribbles applies
        // only versions settled in "decide" (reviewer/apply.ts); none from
        // before this was written.
        mode: { type: String },
      },
      { _id: false }
    ),
  },
  // When it was decided (Stage 4's report: how long a suggestion took)
  decidedAt: { type: Date },
  // When Scribbles claimed it to apply in "decide" mode (reviewer/apply.ts),
  // and what came of that: "scribbles" (decided) or "skipped:<why>". Never
  // cleared, so a version is looked at once. The hourly limit counts these.
  appliedAt: { type: Date },
  appliedBy: { type: String },
  // When the line keeper last looked at it while it waited. Each run looks
  // first at the ones it saw longest ago, and at one it has never seen
  // before those (reviewer/line.ts)
  steppedAt: { type: Date },
  createdAt: { type: Date, default: Date.now },
});
reviewLineSchema.index({ sentence: 1, showHash: 1 }, { unique: true });
reviewLineSchema.index({ state: 1, "needs.reader": 1 });
reviewLineSchema.index({ state: 1, steppedAt: 1, createdAt: 1 });
reviewLineSchema.index({ appliedAt: 1 });
reviewLineSchema.index({ state: 1, "decided.mode": 1, decidedAt: 1 });

export const ReviewLine = mongoose.model("ReviewLine", reviewLineSchema);
export type ReviewLineDoc = mongoose.HydratedDocument<mongoose.InferSchemaType<typeof reviewLineSchema>>;

type Id = mongoose.Types.ObjectId | string;

// The values that come from the worker go into queries only as plain
// values ($eq) and real ids, and the field names are picked from fixed
// strings, never built from what was sent: so no request can turn into a
// query operator or another field (the worker's routes check them all
// first too)
const idOf = (id: Id) => new mongoose.Types.ObjectId(String(id));
const eq = (value: string) => ({ $eq: String(value) });
const claimField = (reader: LineReader) => {
  switch (reader) {
    case "safety":
      return "claims.safety";
    case "first":
      return "claims.first";
    case "second":
      return "claims.second";
    case "hosted":
      return "claims.hosted";
  }
  throw new Error("Unknown reader");
};
const failedField = (reader: LineReader) => {
  switch (reader) {
    case "safety":
      return "failedTries.safety";
    case "first":
      return "failedTries.first";
    case "second":
      return "failedTries.second";
    case "hosted":
      return "failedTries.hosted";
  }
  throw new Error("Unknown reader");
};

// Put the sentence's current words in line. An older version still
// waiting is replaced: its answers no longer count. The same words again
// (a save that didn't change them) keep their place and answers.
//
// Words that were replaced and now wait again (an edit and an edit back,
// or a teacher's send-back or approval undone) go back in line: the same
// words, so their answers still count, but everything about the last wait
// is cleared, and the wait is counted from now. A decided version is left
// as it is: it already has its suggestion.
export const enterLine = async (sentence: Id, show: string, now = new Date()) => {
  const showHash = hashShow(show);
  await ReviewLine.updateMany({ sentence, showHash: { $ne: showHash }, state: "waiting" }, { $set: { state: "replaced" } });
  const back = await ReviewLine.findOneAndUpdate(
    { sentence, showHash, state: "replaced" },
    {
      $set: { state: "waiting", needs: [], createdAt: now, failedTries: { safety: 0, first: 0, second: 0, hosted: 0 }, hurtTries: { first: 0, second: 0 }, fitsTries: { first: 0, second: 0 } },
      $unset: { claims: "", hurtAskedAt: "", worryRaisedAt: "", writingTieAt: "", decided: "", decidedAt: "", steppedAt: "" },
    },
    { new: true }
  );
  if (back) return back;
  return ReviewLine.findOneAndUpdate(
    { sentence, showHash },
    { $setOnInsert: { sentence, showHash, state: "waiting" } },
    { upsert: true, new: true }
  );
};

// Hand out up to `limit` versions that need this reader, one claim each,
// never one another worker holds. Each is claimed with one atomic update,
// so two workers asking at once never get the same version.
export const claimWork = async (reader: LineReader, worker: string, limit: number, now = new Date()) => {
  const claimed: ReviewLineDoc[] = [];
  const claim = claimField(reader);
  for (let i = 0; i < limit; i++) {
    const free: Record<string, unknown> = {
      state: "waiting",
      "needs.reader": eq(reader),
      $or: [{ [claim]: { $exists: false } }, { [claim]: null }, { [`${claim}.until`]: { $lte: now } }],
    };
    const line = await ReviewLine.findOneAndUpdate(
      free,
      { $set: { [claim]: { worker: String(worker), until: new Date(now.getTime() + CLAIM_MS) } } },
      { new: true, sort: { createdAt: 1 } }
    );
    if (!line) break;
    claimed.push(line);
  }
  return claimed;
};

export interface NewAnswer {
  line: Id;
  // The words the reader was given: an answer for words since changed is
  // refused
  showHash: string;
  reader: LineReader;
  question: Question;
  model: string;
  questionVersion: string;
  answer: unknown;
}

// The answer that is a worry, for each question that has one
const WORRIES: Partial<Record<Question, string>> = { safety: "unsafe", welfare: "yes", danger: "yes", "put-down": "yes", someoneHurt: "yes", realRisk: "real" };
export const isWorry = (question: string, answer: unknown) => answer !== undefined && answer === WORRIES[question as Question];

export type SaveResult = "saved" | "duplicate" | "stale";

// Save one answer. The same answer posted twice counts once; an answer
// for a version that's been replaced or decided, or for other words, is
// refused ("stale"). Saving frees the reader's claim on the version, and
// takes the question off what the version needs from that reader.
//
// A worry is never dropped: it's kept beside an earlier answer that wasn't
// one, and the latest counts. One that comes after a second look was settled
// (or any "look"), before it's applied, makes it a teacher's.
//
// asked: for a worker's answers (controllers/worker.ts). One that isn't a worry
// counts only while the version still needs it from that reader, and not while
// another worker holds the claim. A claim that ran out, or a rest after a failed
// try, holds nobody else's: a slow worker's answer still counts.
export const saveAnswer = async (given: NewAnswer, now = new Date(), asked?: { worker?: string }): Promise<SaveResult> => {
  const { line, showHash, reader, question, model, questionVersion, answer } = given;
  const same = { reader: String(reader), question: String(question), model: String(model), questionVersion: String(questionVersion) };
  const matchSame = { reader: eq(reader), question: eq(question), model: eq(model), questionVersion: eq(questionVersion) };
  const version = { _id: idOf(line), showHash: eq(showHash), state: "waiting" as const };
  // The question no longer needs this reader: so the worker isn't handed
  // the same question again before the line keeper next runs
  const answered = { needs: { reader: eq(reader), question: eq(question) } };
  const worry = isWorry(question, answer);
  const unsaved = { answers: { $not: { $elemMatch: worry ? { ...matchSame, answer: eq(answer as string) } : matchSame } } };
  const held = claimField(reader);
  const mayAnswer =
    asked && !worry
      ? {
          needs: { $elemMatch: { reader: eq(reader), question: eq(question) } },
          ...(asked.worker ? { $or: [{ [held]: null }, { [`${held}.until`]: { $lte: now } }, { [`${held}.worker`]: { $in: [asked.worker, COOL_DOWN] } }] } : {}),
        }
      : {};
  const saved = await ReviewLine.findOneAndUpdate(
    { ...version, ...unsaved, ...mayAnswer },
    { $push: { answers: { ...same, answer, at: now } }, $pull: answered }
  );
  if (saved) {
    // The claim is freed, but not a rest after a failed try: that runs out
    // by itself. Nor another worker's, when a worry came from one that lost it
    await ReviewLine.updateOne({ _id: idOf(line), [`${held}.worker`]: asked?.worker ? eq(asked.worker) : { $ne: COOL_DOWN } }, { $unset: { [held]: "" } });
    return "saved";
  }
  const current = await ReviewLine.findOneAndUpdate({ ...version, answers: { $elemMatch: matchSame } }, { $pull: answered });
  if (current) return "duplicate";
  if (!worry) return "stale";
  const late = await ReviewLine.updateOne(
    { ...version, state: "decided", "decided.teacher": "look", appliedAt: { $exists: false }, ...unsaved },
    {
      $push: { answers: { ...same, answer, at: now } },
      $set: { "decided.step": "teacher", "decided.because": "worry", decidedAt: now },
      $unset: { "decided.tip": "", "decided.check": "", "decided.teacher": "", "decided.by": "", "decided.unchecked": "" },
    }
  );
  return late.modifiedCount ? "saved" : "stale";
};

// A reader failed on these words: counted. For a local reader, its claim
// becomes a rest of COOL_DOWN_MS (a claim no worker can take), and a
// failure while it rests doesn't count. The hosted reader is the backend's
// own, asked every 10 minutes (reviewer/tick.ts): counted, and its claim
// freed, as before.
//
// ifWorking: for a reply that came but can't be read (controllers/worker.ts).
// The worker only reports a time-out or an error once the model has
// answered something else (worker/worker.mjs), but an unreadable reply
// comes straight here. A model that answers nothing readable for any
// sentence would send them all back, so such a try only counts when the
// model is working: when that reader has read some other sentence since
// this version's last failed try (for a first try: in the last
// COOL_DOWN_MS). The worker reads the stuck sentence first and the others
// after it, so the proof mostly comes after the try, as it does for the
// worker's held failures. The try still rests the version either way, so
// the worker isn't handed it straight back. A version where a model already saw a
// worry counts every try: it must reach a teacher, not wait for a model to
// be mended.
// (Every answer that is a worry, by question: isWorry, above)
const WORRIED = { $or: [{ question: "safety", answer: "unsafe" }, { question: { $in: ["welfare", "danger", "put-down"] }, answer: "yes" }] };
const triedField = (reader: LineReader) => {
  switch (reader) {
    case "safety":
      return "triedAt.safety";
    case "first":
      return "triedAt.first";
    case "second":
      return "triedAt.second";
  }
  throw new Error("Unknown reader");
};
const worksOrWorried = async (line: Id, reader: LineReader, now: Date) => {
  const stored = await ReviewLine.findById(idOf(line), { triedAt: 1 }).lean();
  const tried = reader === "hosted" ? undefined : stored?.triedAt?.[reader];
  const since = tried ?? new Date(now.getTime() - COOL_DOWN_MS);
  return (
    (await ReviewLine.exists({ _id: { $ne: idOf(line) }, answers: { $elemMatch: { reader: eq(reader), at: { $gt: since } } } })) ||
    (await ReviewLine.exists({ _id: idOf(line), answers: { $elemMatch: WORRIED } }))
  );
};
export const recordFailure = async (line: Id, reader: LineReader, now = new Date(), { ifWorking = false, question }: { ifWorking?: boolean; question?: Question } = {}) => {
  const claim = claimField(reader);
  if (reader === "hosted") {
    return ReviewLine.updateOne({ _id: idOf(line), state: "waiting" }, { $inc: { [failedField(reader)]: 1 }, $unset: { [claim]: "" } });
  }
  // (Without the question's name, what the line needs now says which failed:
  // "does the skill fit?" is only ever asked alone. "Is someone else hurt?" is
  // too, but for a second look, which asks it with the others: there one failed
  // try of either count is a teacher's, so it doesn't matter which: decide.ts)
  const on = async (names: readonly Question[]) =>
    reader !== "safety" && (question ? names.includes(question) : (await ReviewLine.exists({ _id: idOf(line), needs: { $elemMatch: { reader: eq(reader), question: { $in: [...names] } } } })) !== null);
  const field = (await on(["someoneHurt"]))
    ? reader === "first" ? "hurtTries.first" : "hurtTries.second"
    : (await on(FITS_QUESTIONS)) ? (reader === "first" ? "fitsTries.first" : "fitsTries.second") : failedField(reader);
  const counts = !ifWorking || (await worksOrWorried(line, reader, now));
  const notResting = { $or: [{ [`${claim}.worker`]: { $ne: COOL_DOWN } }, { [`${claim}.until`]: { $lte: now } }] };
  return ReviewLine.updateOne(
    { _id: idOf(line), state: "waiting", ...notResting },
    {
      ...(counts ? { $inc: { [field]: 1 } } : {}),
      $set: { [claim]: { worker: COOL_DOWN, until: new Date(now.getTime() + COOL_DOWN_MS) }, [triedField(reader)]: now },
    }
  );
};

// The worker is stopping: free every claim it holds, so another worker
// (or this one, restarted) can read those sentences now instead of in 15
// minutes. Only the local readers: the hosted one is the backend's own.
export const releaseClaims = async (worker: string) => {
  let released = 0;
  // A rest after a failed try is never a worker's to free
  if (worker === COOL_DOWN) return released;
  for (const reader of READERS) {
    const claim = claimField(reader);
    const result = await ReviewLine.updateMany({ state: "waiting", [`${claim}.worker`]: eq(worker) }, { $unset: { [claim]: "" } });
    released += result.modifiedCount;
  }
  return released;
};

// The models and question versions in use now, per reader. Answers given
// by any other model or question version don't count: the version is
// read again.
export type CurrentVersions = Partial<Record<LineReader, { model: string; questions: Partial<Record<Question, string>> }>>;

export const currentAnswers = (line: { answers: { reader: string; question: string; model: string; questionVersion: string; answer: unknown }[] }, current: CurrentVersions) =>
  line.answers.filter((a) => {
    const reader = current[a.reader as LineReader];
    return reader !== undefined && reader.model === a.model && reader.questions[a.question as Question] === a.questionVersion;
  });

export type { Reader };
