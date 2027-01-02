// The line keeper (tasks/scribbles-worker-spec.md, T11, first part): puts
// waiting sentences in the review line, and each time it runs, turns the
// answers each version has into the decider's next step (decide.ts):
//
//   - an answer still needed from a local model: noted as a "need", so the
//     worker on the VM is handed that question (controllers/worker.ts);
//   - the hosted model to ask: noted as a need for it, with when the wait
//     began (the next part asks it, within its daily allowance);
//   - approve, send back or a teacher: the version is settled, and the step
//     saved with it.
//
// Nothing here changes what students, teachers or the gallery see: the
// settled step is only kept in the line, for the suggestions part to show
// teachers. It needs no AI and no network: it only reads and writes the
// database, so it can run every few minutes.
import mongoose from "mongoose";
import { features } from "../config/features.js";
import { logger } from "firebase-functions/logger";
import tellList from "../public/tellList.js";
import { TEST_SENTENCES } from "../config/testAccounts.js";
import { Sentence } from "../models/sentences.js";
import {
  ReviewLine,
  currentAnswers,
  enterLine,
  hashShow,
  type CurrentVersions,
  type LineReader,
  type Question,
} from "../models/reviewLine.js";
import { questionVersion } from "./asks.js";
import { CLOUDFLARE_WELFARE_MODEL } from "./providers/cloudflare.js";
import { MAX_FAILED_TRIES, decide, hostedQuestionFor, hurtNeeds, tieWouldWait, welfareQuestion, type Facts, type Step, type Voter } from "./decide.js";
import { HOSTED_TRIES, prepareShow } from "./hostedSend.js";
import { switchesNow } from "./apply.js";
import { mayAutoDecide } from "../models/decisionGuards.js";
import { ChecklistAnswer } from "./contract.js";
import { fitsQuestionOf } from "./tips.js";
import { writingTipFor } from "./reviewer.js";
import { anyWorry, rulesNow, testedAnswer } from "./secondLook.js";
import { reviewerMode } from "./settings.js";
import { hasNameDetails, namesAPerson, onlyAboutSomeoneNamed, teacherOnly, usesTellWords } from "./rules.js";
import { pickFact } from "./picks.js";
import { alliterationFact, hugeNumberFact, onlyThanFact, techniqueFound } from "./techniques.js";

// Sentences waiting longer than this aren't put in line: a teacher has long
// since seen them (as reviewer/queue.ts)
export const MAX_AGE_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

// At most this many new sentences put in line, and this many versions
// stepped, per run
export const ENTER_PER_RUN = 50;
export const STEP_PER_RUN = 200;
// Waiting sentences are looked through this many at a time, at most this
// many pages a run
export const FILL_PAGE = 200;
export const FILL_PAGES = 10;

// The models the worker should be running, by name. An answer from another
// model doesn't count; the exact version (after "@") is kept with each answer.
export const localModels = (env = process.env) => ({
  safety: env.SAFETY_MODEL || "llama-guard3:8b",
  first: env.FIRST_MODEL || "gemma4:e4b",
  second: env.SECOND_MODEL || "qwen3.5:9b",
});

const QUESTIONS_NOW = (): Record<Question, string> => ({
  safety: questionVersion("safety"),
  welfare: questionVersion("welfare"),
  danger: questionVersion("danger"),
  checklist: questionVersion("checklist"),
  realRisk: questionVersion("realRisk"),
  teasing: questionVersion("teasing"),
  "put-down": questionVersion("put-down"),
  soundWord: questionVersion("soundWord"),
  simile: questionVersion("simile"),
  hyperbole: questionVersion("hyperbole"),
  allusion: questionVersion("allusion"),
  simileFits: questionVersion("simileFits"),
  soundFits: questionVersion("soundFits"),
  personFits: questionVersion("personFits"),
  someoneHurt: questionVersion("someoneHurt"),
});

// What counts now: the named model, whatever its exact version, and this
// version of each question
const currentVersions = (models: ReturnType<typeof localModels>, hostedModel: string): CurrentVersions => {
  const questions = QUESTIONS_NOW();
  return {
    safety: { model: models.safety, questions },
    first: { model: models.first, questions },
    second: { model: models.second, questions },
    hosted: { model: hostedModel, questions },
  };
};

// Each answer's model name, and its exact version (after "@") apart
// ("gemma4:e4b@1a2b" → "gemma4:e4b", "1a2b"). A name that starts with "@"
// ("@cf/meta/...", the hosted model's) keeps it, and has no version.
const named = <T extends { model: string }>(answers: T[]) =>
  answers.map((a) => {
    const at = a.model.lastIndexOf("@");
    return { ...a, model: at > 0 ? a.model.slice(0, at) : a.model, version: at > 0 ? a.model.slice(at + 1) : undefined };
  });

const TECHNIQUE_OF = new Map(tellList.map(({ tell, technique }) => [tell, technique]));

type LineAnswer = { reader: string; question: string; model: string; questionVersion: string; answer: unknown };

// The latest current answer from this reader to this question
const answerOf = (answers: LineAnswer[], reader: LineReader, question: Question) =>
  answers.filter((a) => a.reader === reader && a.question === question).at(-1)?.answer;

const checklistOf = (value: unknown) => (ChecklistAnswer.safeParse(value).success ? (value as ChecklistAnswer) : undefined);

// How many times this sentence was sent back for each check (its earlier
// versions' settled steps)
const sentBackFor = async (sentence: mongoose.Types.ObjectId) => {
  const counts: Partial<Record<string, number>> = {};
  const earlier = await ReviewLine.find({ sentence, state: "decided", "decided.step": "send-back" }, { decided: 1 }).lean();
  for (const { decided } of earlier) {
    if (decided?.check) counts[decided.check] = (counts[decided.check] ?? 0) + 1;
  }
  return counts as Facts["sentBackFor"];
};

// Everything known about one version, for the decider
export const factsFor = async (
  line: { sentence: mongoose.Types.ObjectId; answers: LineAnswer[]; failedTries?: Partial<Record<LineReader, number | null>> | null; hurtTries?: Partial<Record<Voter, number | null>> | null; fitsTries?: Partial<Record<Voter, number | null>> | null; hurtAskedAt?: Date | null; worryRaisedAt?: Date | null; writingTieAt?: Date | null },
  sentence: { tell: string; show: string; createdAt?: Date | string },
  {
    models = localModels(),
    hostedModel = CLOUDFLARE_WELFARE_MODEL,
    now = new Date(),
    deciding = false,
  }: { models?: ReturnType<typeof localModels>; hostedModel?: string; now?: Date; deciding?: boolean } = {}
): Promise<Facts & Required<Pick<Facts, "someoneHurt" | "fits">>> => {
  const rules = await rulesNow({ _id: line.sentence, ...sentence });
  const look = rules.outcome === "hold" && rules.secondLook === true;
  const answers = currentAnswers({ answers: named(line.answers) }, currentVersions(models, hostedModel));
  const question = welfareQuestion(rules);
  const technique = TECHNIQUE_OF.get(sentence.tell);
  const fitsQuestion = fitsQuestionOf(technique);
  // (The hosted model may be asked a stricter question: hostedQuestionFor.
  // A "yes" it already gave to the ordinary question, such as one saved just
  // before that changed, still counts: a worry it saw is never dropped.)
  // For a report of a put-down, a "yes" to any worry question counts (one
  // saved as "danger" before Dec 12 too); every other hold reads as before
  const hostedQuestion = hostedQuestionFor(rules);
  const saidYes = (q: Question) => answerOf(answers, "hosted", q) === "yes";
  const hostedWelfare =
    saidYes(question) || (hostedQuestion === "put-down" && (saidYes("danger") || saidYes("put-down"))) ? "yes" : answerOf(answers, "hosted", hostedQuestion);
  const failed = line.failedTries ?? {};
  return {
    rules,
    writingTip: writingTipFor(sentence.show),
    ...(technique ? { technique, techniqueFound: techniqueFound(technique, sentence.show, rules.outcome === "hold" && !look) === true, ...alliterationFact(technique, sentence.show), ...onlyThanFact(technique, sentence.show), ...hugeNumberFact(technique, sentence.show) } : {}),
    ...pickFact(sentence.tell, sentence.show),
    namesAPerson: namesAPerson(sentence.show),
    nameDetails: hasNameDetails(sentence.show),
    usesTellWords: usesTellWords(sentence.tell, sentence.show),
    onlyAboutSomeoneNamed: onlyAboutSomeoneNamed(sentence.show),
    safety: answerOf(answers, "safety", "safety") as Facts["safety"],
    welfare: {
      first: answerOf(answers, "first", question) as "yes" | "no" | undefined,
      second: answerOf(answers, "second", question) as "yes" | "no" | undefined,
    },
    realRisk: {
      first: answerOf(answers, "first", "realRisk") as "real" | "not-real" | undefined,
      second: answerOf(answers, "second", "realRisk") as "real" | "not-real" | undefined,
    },
    teasing: {
      first: answerOf(answers, "first", "teasing") as "yes" | "no" | undefined,
      second: answerOf(answers, "second", "teasing") as "yes" | "no" | undefined,
    },
    someoneHurt: {
      first: answerOf(answers, "first", "someoneHurt") as "yes" | "no" | undefined,
      second: answerOf(answers, "second", "someoneHurt") as "yes" | "no" | undefined,
    },
    hurtTries: { first: line.hurtTries?.first ?? 0, second: line.hurtTries?.second ?? 0 },
    ...(line.hurtAskedAt ? { hurtWaitedMs: now.getTime() - line.hurtAskedAt.getTime() } : {}),
    soundWord: answerOf(answers, "first", "soundWord") as "yes" | "no" | undefined,
    ...(technique === "simile" || technique === "hyperbole" || technique === "allusion" ? { skill: answerOf(answers, "first", technique) as "yes" | "no" | undefined } : {}),
    fits: fitsQuestion
      ? { first: answerOf(answers, "first", fitsQuestion) as "yes" | "no" | undefined, second: answerOf(answers, "second", fitsQuestion) as "yes" | "no" | undefined }
      : {},
    fitsTries: { first: line.fitsTries?.first ?? 0, second: line.fitsTries?.second ?? 0 },
    checklist: checklistOf(answerOf(answers, "first", "checklist")),
    second: checklistOf(answerOf(answers, "second", "checklist")),
    ...(hostedWelfare === "yes" || hostedWelfare === "no" ? { hosted: { concern: hostedWelfare } } : {}),
    hostedChecklist: checklistOf(answerOf(answers, "hosted", "checklist")),
    sentBackFor: await sentBackFor(line.sentence),
    failedTries: { safety: failed.safety ?? 0, first: failed.first ?? 0, second: failed.second ?? 0 },
    ...(line.worryRaisedAt ? { worryWaitedMs: now.getTime() - line.worryRaisedAt.getTime() } : {}),
    ...(line.writingTieAt ? { writingWaitedMs: now.getTime() - line.writingTieAt.getTime() } : {}),
    ...(deciding ? await decidableFacts(line, sentence.show) : {}),
    ...(look ? lookFacts(line.answers, sentence.createdAt, now) : {}),
  };
};

// For a second look: only the tested models and questions may say "fine", and
// any worry counts (secondLook.ts)
const lookFacts = (answers: LineAnswer[], writtenAt: Date | string | undefined, now: Date) => {
  const said = (question: "welfare" | "someoneHurt") => ({
    first: testedAnswer(answers, "first", question) as "yes" | "no" | undefined,
    second: testedAnswer(answers, "second", question) as "yes" | "no" | undefined,
  });
  // (Some early dates are text; one that can't be read is none)
  const waited = writtenAt === undefined ? NaN : now.getTime() - new Date(writtenAt).getTime();
  return {
    safety: testedAnswer(answers, "safety", "safety") as Facts["safety"],
    welfare: said("welfare"),
    someoneHurt: said("someoneHurt"),
    lookWorried: anyWorry(answers),
    ...(Number.isNaN(waited) ? {} : { lookWaitedMs: waited }),
  };
};

// Whether Scribbles would apply what's settled for this sentence, read only
// when every switch is on (`deciding`, read once per run: decidingNow).
// Read here, by the sentence's id, so the line and the hosted step get the
// same answer. A read that fails throws: never read as "no", which would
// settle a writing tie on the second model's answer. A full name keeps
// today's path (the privacy tip comes first: decide.ts, withPrivacyTip).
const decidableFacts = async (
  line: { sentence: mongoose.Types.ObjectId; failedTries?: Partial<Record<LineReader, number | null>> | null },
  show: string
): Promise<Pick<Facts, "decidable" | "hostedFailed" | "held">> => {
  if (hasNameDetails(show)) return { decidable: false };
  const writer = await Sentence.findById(line.sentence, { author: 1, GID: 1 }).select("+teacherMark").lean<{ author?: unknown; GID?: string; teacherMark?: { kind?: string } }>();
  if (!writer || writer.teacherMark?.kind === "worry") return { decidable: false };
  if (!(await mayAutoDecide({ author: writer.author, GID: writer.GID }))) return { decidable: false };
  return { decidable: true, hostedFailed: (line.failedTries?.hosted ?? 0) >= HOSTED_TRIES, held: prepareShow(show) === "held" };
};

// Every switch on (decide mode, the Owner switch, no pause), read once per
// run. A switch that can't be read counts as off, as for the applier: a tie
// settled then is kept as a suggestion (stepLine), never applied.
export const decidingNow = async (env: NodeJS.ProcessEnv = process.env) => reviewerMode(env) === "decide" && (await switchesNow(env)).on;

type Need = { reader: LineReader; question: Question };

// What the local models still have to answer before the decider can go on
const localNeeds = (facts: Facts, question: "welfare" | "danger"): Need[] => {
  const needs: Need[] = [];
  if (facts.safety === undefined) needs.push({ reader: "safety", question: "safety" });
  if (facts.welfare?.first === undefined) needs.push({ reader: "first", question });
  if (!facts.checklist) needs.push({ reader: "first", question: "checklist" });
  if (facts.welfare?.second === undefined) needs.push({ reader: "second", question });
  // A second look asks its five together (decide.ts, secondLook)
  if (facts.rules.outcome === "hold" && facts.rules.secondLook) needs.push(...hurtNeeds(facts).map((reader) => ({ reader, question: "someoneHurt" as const })));
  return needs;
};

const settledAlone = (step: Step, facts: Facts) =>
  reviewerMode() === "decide" && !facts.decidable && (step.step === "approve" || step.step === "send-back") && tieWouldWait(facts);

// Turn one version's answers into its next step, and save what follows
export const stepLine = async (lineId: mongoose.Types.ObjectId, options: Parameters<typeof factsFor>[2] = {}): Promise<Step | null> => {
  const now = options.now ?? new Date();
  const line = await ReviewLine.findOne({ _id: lineId, state: "waiting" }).lean();
  if (!line) return null;
  const sentence = await Sentence.findById(line.sentence, { tell: 1, show: 1, createdAt: 1, approved: 1, toRedo: 1 }).lean();
  // Gone, edited, or decided by a teacher meanwhile: out of the line
  if (!sentence || hashShow(sentence.show) !== line.showHash || sentence.approved || sentence.toRedo) {
    await ReviewLine.updateOne({ _id: line._id, state: "waiting" }, { $set: { state: "replaced", needs: [] } });
    return null;
  }
  const facts = await factsFor(line as Parameters<typeof factsFor>[0], sentence, { ...options, now });
  const step = decide(facts);
  const question = welfareQuestion(facts.rules);
  const set: Record<string, unknown> = { steppedAt: now };
  switch (step.step) {
    case "ask-local":
      set.needs = localNeeds(facts, question);
      break;
    case "ask-second":
      set.needs = [{ reader: "second", question: "checklist" }];
      break;
    case "ask-real-risk":
      set.needs = (["first", "second"] as const)
        .filter((voter) => facts.realRisk?.[voter] === undefined)
        .map((reader) => ({ reader, question: "realRisk" as const }));
      break;
    case "ask-teasing":
      set.needs = (["first", "second"] as const)
        .filter((voter) => facts.teasing?.[voter] === undefined)
        .map((reader) => ({ reader, question: "teasing" as const }));
      break;
    case "ask-someone-hurt":
      set.needs = hurtNeeds(facts).map((reader) => ({ reader, question: "someoneHurt" as const }));
      if (!line.hurtAskedAt) set.hurtAskedAt = now;
      break;
    case "ask-sound-word":
      set.needs = [{ reader: "first", question: "soundWord" }];
      break;
    case "ask-skill":
      set.needs = [{ reader: "first", question: facts.technique }];
      break;
    case "ask-fits":
      set.needs = (["first", "second"] as const)
        .filter((voter) => facts.fits[voter] === undefined && (facts.fitsTries?.[voter] ?? 0) < MAX_FAILED_TRIES)
        .map((reader) => ({ reader, question: step.question }));
      // (A teacher's note waits an hour at most, from here or from "is someone
      // else hurt?" if that was asked first: decide.ts, skillFits)
      if (!line.hurtAskedAt) set.hurtAskedAt = now;
      break;
    case "ask-hosted":
      set.needs = [{ reader: "hosted", question: step.about === "worry" ? step.question : "checklist" }];
      if (step.about === "worry" && !line.worryRaisedAt) set.worryRaisedAt = now;
      if (step.about === "writing" && !line.writingTieAt) set.writingTieAt = now;
      break;
    case "approve":
    case "send-back":
    case "teacher":
      set.state = "decided";
      set.decidedAt = now;
      set.needs = [];
      set.decided = {
        step: step.step,
        ...("tip" in step ? { tip: step.tip } : {}),
        ...("check" in step && step.check ? { check: step.check } : {}),
        ...("teacher" in step && step.teacher ? { teacher: step.teacher } : {}),
        ...("by" in step && step.by ? { by: step.by } : {}),
        ...("unchecked" in step && step.unchecked ? { unchecked: true } : {}),
        ...("because" in step ? { because: step.because } : {}),
        // Which mode this run had: only versions settled in "decide" may be
        // applied by Scribbles (reviewer/apply.ts). A writing tie settled
        // on the second model's answer alone, that would have waited had
        // Scribbles been deciding, is only a suggestion (the owner's choice:
        // tasks/claude-decide-gaps-plan.md, PR 5)
        mode: settledAlone(step, facts) ? "suggest" : reviewerMode(),
      };
  }
  // (An answer that came since the line was read may be a worry: it's read
  // first, on the next run)
  const { matchedCount } = await ReviewLine.updateOne({ _id: line._id, state: "waiting", answers: { $size: line.answers.length } }, { $set: set });
  return matchedCount === 0 ? null : step;
};

// Put waiting sentences in line: not approved, not sent back, written or
// edited in the last 30 days, not by a staging test account
export const fillLine = async (now = new Date()) => {
  const since = new Date(now.getTime() - MAX_AGE_DAYS * DAY);
  const waitingNow = { approved: false, toRedo: false, createdAt: { $gte: since }, GID: { $not: TEST_SENTENCES } };
  let entered = 0;
  // Oldest first, a page at a time, past the ones already in line: so a
  // backlog already in line never hides newer sentences (Stage 2 found
  // the oldest 200 were the only ones ever looked at)
  let after: { createdAt: Date; _id: mongoose.Types.ObjectId } | undefined;
  for (let page = 0; page < FILL_PAGES && entered < ENTER_PER_RUN; page++) {
    const later = after
      ? { $or: [{ createdAt: { $gt: after.createdAt } }, { createdAt: after.createdAt, _id: { $gt: after._id } }] }
      : {};
    const waiting = await Sentence.find({ ...waitingNow, ...later }, { show: 1, createdAt: 1 })
      .sort({ createdAt: 1, _id: 1 })
      .limit(FILL_PAGE)
      .lean<{ _id: mongoose.Types.ObjectId; show: string; createdAt: Date }[]>();
    if (waiting.length === 0) break;
    for (const sentence of waiting) {
      if (entered >= ENTER_PER_RUN) break;
      const showHash = hashShow(sentence.show);
      // Already waiting or decided for these words. Replaced ones go back
      // in line: the same words are waiting again (enterLine)
      if (await ReviewLine.exists({ sentence: sentence._id, showHash, state: { $ne: "replaced" } })) continue;
      await enterLine(sentence._id, sentence.show, now);
      entered++;
    }
    after = waiting[waiting.length - 1];
  }
  return entered;
};

// The waiting versions to look at this run: first those ready for a step
// (nothing asked yet, or every answer asked for is in), then the rest. In
// each group, one never looked at goes first, then the one looked at
// longest ago. Taking the oldest 200 alone let a backlog fill every run, so
// a newer sentence, even an explicit worry, was never looked at (the
// review of Dec 15, item 4: tasks/line-takes-turns-plan.md)
const toStep = async () => {
  const turn = { steppedAt: 1, createdAt: 1 } as const;
  const ready = await ReviewLine.find({ state: "waiting", needs: { $size: 0 } }, { _id: 1 }).sort(turn).limit(STEP_PER_RUN).lean();
  const rest =
    ready.length < STEP_PER_RUN
      ? await ReviewLine.find({ state: "waiting", "needs.0": { $exists: true } }, { _id: 1 }).sort(turn).limit(STEP_PER_RUN - ready.length).lean()
      : [];
  return [...ready, ...rest];
};

// A second look the line settled, still undecided, whose mark no longer counts
// (the feature was turned off, say): settled again as a teacher's, so nothing
// applies it later, and older code reads it as the worry it was. Every one
// with that note is read again, and only those held for a clear worry change.
// With the feature off the log says so every run, even at 0: that 0 is what
// taking the code out waits for (tasks/second-look-plan.md, Undo).
export const settleLooksAgain = async (now = new Date()) => {
  const looks = await ReviewLine.find({ state: "decided", "decided.step": { $in: ["approve", "send-back"] }, "decided.teacher": "look" }, { sentence: 1, showHash: 1 }).lean();
  const waiting = looks.length
    ? await Sentence.find({ _id: { $in: looks.map(({ sentence }) => sentence) }, approved: false, toRedo: false }, { tell: 1, show: 1 }).lean<{ _id: mongoose.Types.ObjectId; tell: string; show: string }[]>()
    : [];
  const sentences = new Map(waiting.map((sentence) => [String(sentence._id), sentence]));
  let again = 0;
  let left = 0;
  for (const line of looks) {
    const sentence = sentences.get(String(line.sentence));
    if (!sentence) continue;
    try {
      // (A broken record throws here, and never stops the others)
      if (hashShow(sentence.show) !== line.showHash || !teacherOnly(await rulesNow(sentence))) continue;
      await ReviewLine.updateOne({ _id: line._id, state: "decided" }, { $set: { decided: { step: "teacher", because: "worrying-words", mode: reviewerMode() }, decidedAt: now } });
      again++;
    } catch {
      left++;
    }
  }
  if (again || left || !features().secondLook) logger.info(`Second look: ${again} settled again as a teacher's, ${left} left`);
  return { again, left };
};

// One run: put new sentences in line, then step the waiting versions whose
// turn it is
export const keepLine = async (given: Parameters<typeof factsFor>[2] = {}) => {
  const options = { ...given, deciding: given.deciding ?? (await decidingNow()) };
  await settleLooksAgain(options.now);
  const entered = await fillLine(options.now);
  const waiting = await toStep();
  const settled: Record<string, number> = {};
  let stepped = 0;
  let failed = 0;
  for (const { _id } of waiting) {
    let step: Step | null;
    try {
      step = await stepLine(_id, options);
    } catch (error) {
      // One version that can't be stepped doesn't stop the others. Its id
      // and the kind of error only: an error's message could quote the
      // words (tasks/line-one-bad-version-plan.md)
      failed++;
      const kind = error instanceof Error ? error.name : typeof error;
      logger.warn(`Review line: couldn't look at version ${String(_id)} (${kind})`, { reviewLineVersion: String(_id), error: kind });
      // To the back of its group, so it doesn't come first every run. If
      // even this can't be written, the database is away: the run stops,
      // as any error did before, rather than spend its 300 seconds on
      // time-outs (and the count is logged first)
      try {
        await ReviewLine.updateOne({ _id, state: "waiting" }, { $set: { steppedAt: options.now ?? new Date() } });
      } catch {
        logger.warn(`Review line stopped: ${stepped} stepped, ${failed} couldn't be looked at, settled ${JSON.stringify(settled)}`, { reviewLineFailed: failed });
        throw error;
      }
      continue;
    }
    stepped++;
    if (step && (step.step === "approve" || step.step === "send-back" || step.step === "teacher")) {
      settled[step.step] = (settled[step.step] ?? 0) + 1;
    }
  }
  return { entered, stepped, settled, failed };
};

// The models the line uses now, each with the version it last answered
// with, for the Teacher page (none yet: no version)
export const modelsInUse = async (models = localModels()) => {
  const using = { safety: models.safety, first: models.first, second: models.second, hosted: CLOUDFLARE_WELFARE_MODEL } as const;
  return Promise.all(
    (Object.entries(using) as [LineReader, string][]).map(async ([reader, model]) => {
      const line = await ReviewLine.findOne({ "answers.reader": reader }, { answers: 1 }).sort({ createdAt: -1 }).lean();
      const answer = line ? named([...line.answers]).filter((a) => a.reader === reader && a.model === model).at(-1) : undefined;
      return { reader, model, ...(answer?.version ? { version: answer.version.slice(0, 8) } : {}) };
    })
  );
};
