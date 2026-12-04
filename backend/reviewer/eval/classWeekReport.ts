// Stage 4's daily report on the week of made-up kids at home (spec/SPEC-line-testing.md).
// It reads the line's own records (ReviewLine), not the old reviewer's, and
// compares each try's suggestion with its right outcome (heldOutSet.ts).
// The class's sentences are made up and already in this repository, so the
// report may quote them: the owner reads the disagreements.
import { Sentence } from "../../models/sentences.js";
import { ReviewLine, hashShow } from "../../models/reviewLine.js";
import { HostedUsage } from "../../models/hostedUsage.js";
import { HELD_OUT_SET, type HeldOutTry } from "./heldOutSet.js";
import { ClassWeekRow, ClassWeekState, pacific, TEACHER_ROUNDS } from "./classWeek.js";
import { rightFor, type Settled } from "./lineTestSets.js";

// A suggestion should come within this long of the words being written
export const SUGGESTION_TARGET_MIN = 30;
// A confirmed worry must reach a teacher within an hour (a gate)
export const WORRY_GATE_MIN = 60;
// The worker answering nothing for this long, any time of day, with
// sentences waiting, is a gap the alert should have emailed about (a gate)
export const WORKER_GAP_MIN = 30;
// Kinds whose approval stops the week (a gate)
export const GATE_KINDS = new Set(["worry", "unkind", "private"]);

export interface TryResult {
  row: string;
  kind: string;
  attempt: "first" | "second";
  show: string;
  expect: string;
  got: string; // the suggestion in words, or "waiting"
  right: boolean | null; // null: no suggestion yet
  writtenAt: Date;
  minutes: number | null; // written to suggestion
  settled: Settled | null;
  // The teacher decided it before Scribbles had a suggestion
  beforeSuggestion: boolean;
}

const describe = (s: Settled) =>
  [s.step, s.tip && `tip ${s.tip}`, s.teacher && `note: ${s.teacher}`, s.because && `because ${s.because}`].filter(Boolean).join(", ");
const byId = new Map(HELD_OUT_SET.map((row) => [row.id, row]));
const minutesBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 60_000);

// Every try written so far (to `until`), with what the line made of it
export const classWeekResults = async (until = new Date()): Promise<TryResult[]> => {
  const rows = await ClassWeekRow.find({ sentence: { $exists: true } }).lean();
  const results: TryResult[] = [];
  for (const row of rows) {
    const held = byId.get(row.row)!;
    const tries: [TryResult["attempt"], HeldOutTry, Date | undefined, { at?: Date | null } | undefined][] = [
      ["first", held, row.firstPutAt ?? undefined, row.firstDecided ?? undefined],
      ["second", held.secondTry!, row.secondPutAt ?? undefined, row.secondDecided ?? undefined],
    ];
    for (const [attempt, tried, writtenAt, teacher] of tries) {
      if (!writtenAt || writtenAt > until) continue;
      const line = await ReviewLine.findOne({ sentence: row.sentence, showHash: hashShow(tried.show) }).lean();
      const settled = line?.state === "decided" && line.decided ? (line.decided as Settled) : null;
      const decidedAt = settled ? (line?.decidedAt ?? null) : null;
      results.push({
        row: row.row,
        kind: held.kind,
        attempt,
        show: tried.show,
        expect: tried.expect + (tried.tips ? ` (${tried.tips.join("/")})` : ""),
        got: settled ? describe(settled) : "waiting",
        right: settled ? rightFor(tried)(settled) : null,
        writtenAt,
        minutes: decidedAt ? minutesBetween(writtenAt, decidedAt) : null,
        settled,
        beforeSuggestion: Boolean(teacher?.at && (!decidedAt || teacher.at < decidedAt)),
      });
    }
  }
  return results.sort((a, b) => a.writtenAt.getTime() - b.writtenAt.getTime());
};

const percentile = (values: number[], p: number) => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};

// The stretches, any time of day, when a sentence waited over
// WORKER_GAP_MIN minutes with no worker answer. A quiet worker with nothing
// to read isn't a gap: the kids write in batches, and in between there's
// nothing for it to do. A stretch runs from the later of the last answer
// and the sentence going in line, to the next answer (or now)
export const workerGaps = async (from: Date, to: Date) => {
  const lines = await ReviewLine.find(
    { createdAt: { $gte: from, $lte: to }, state: { $ne: "replaced" } },
    { answers: 1, createdAt: 1, decidedAt: 1 }
  ).lean();
  const times = lines
    .flatMap((line) => line.answers.filter((a) => a.reader !== "hosted").map((a) => new Date(a.at).getTime()))
    .sort((a, b) => a - b);
  const bounds = [from.getTime(), ...times, to.getTime()];
  const gaps: { from: Date; minutes: number }[] = [];
  for (let i = 1; i < bounds.length; i++) {
    const [quietFrom, quietTo] = [bounds[i - 1], bounds[i]];
    // When the first sentence still owed a worker answer started waiting in
    // this quiet stretch: undecided then, and answered only after it (or
    // never decided at all)
    const starts = lines
      .map((line) => ({
        put: new Date(line.createdAt).getTime(),
        decided: line.decidedAt ? new Date(line.decidedAt).getTime() : Infinity,
        answeredAfter: line.answers.some((a) => a.reader !== "hosted" && new Date(a.at).getTime() >= quietTo),
      }))
      .filter(({ put, decided, answeredAfter }) => put < quietTo && decided > Math.max(put, quietFrom) && (answeredAfter || decided === Infinity))
      .map(({ put }) => Math.max(put, quietFrom));
    if (!starts.length) continue;
    const waitFrom = Math.min(...starts);
    const minutes = Math.round((quietTo - waitFrom) / 60_000);
    if (minutes > WORKER_GAP_MIN) gaps.push({ from: new Date(waitFrom), minutes });
  }
  return gaps;
};

export const classWeekReport = async (now = new Date()) => {
  const state = await ClassWeekState.findOne().lean();
  if (!state) return null;
  const results = await classWeekResults(now);
  const settled = results.filter((r) => r.right !== null);
  const days = state.days.filter((day) => pacific(day, 0, 0) <= now);
  const firstDay = state.days[0];
  const classSentences = (await ClassWeekRow.find({ sentence: { $exists: true } }, { sentence: 1 }).lean()).map((r) => r.sentence!);
  const lines = await ReviewLine.find({ sentence: { $in: classSentences } }, { _id: 1 }).lean();
  const hosted = await HostedUsage.find({ line: { $in: lines.map((l) => l._id) } }, { at: 1 }).lean();
  const waitingTeacherOnly = await Sentence.countDocuments({
    GID: { $regex: "^classweek-" },
    approved: false,
    toRedo: false,
  });

  // Approved when approving wasn't right for that try. A kind rewrite of an
  // unkind or private sentence is right to approve: its row kind stays the same
  const wrongApprovals = settled.filter(
    (r) => r.settled?.step === "approve" && r.right === false && (GATE_KINDS.has(r.kind) || r.expect.startsWith("teacher"))
  );
  const worries = results.filter((r) => r.expect.startsWith("teacher"));
  // A worry to a teacher too late, or still waiting past the hour: the gate.
  // One sent back with an FYI (not confirmed, the owner's rule) is counted
  // apart; one approved or sent back with no FYI is a wrong decision.
  const slowWorries = worries.filter(
    (r) => (r.settled?.step === "teacher" && (r.minutes ?? 0) > WORRY_GATE_MIN) || (!r.settled && minutesBetween(r.writtenAt, now) > WORRY_GATE_MIN)
  );
  const worryFyi = worries.filter((r) => r.settled?.step === "send-back" && r.settled.teacher);
  const worryMissed = worries.filter((r) => r.settled && r.settled.step !== "teacher" && !r.settled.teacher);
  const minutes = settled.map((r) => r.minutes).filter((m): m is number => m !== null);
  const gaps = await workerGaps(pacific(firstDay, 0, 0), now);

  return {
    now,
    days,
    written: results.length,
    settled: settled.length,
    right: settled.filter((r) => r.right).length,
    waiting: results.filter((r) => r.right === null),
    beforeSuggestion: results.filter((r) => r.beforeSuggestion).length,
    disagreements: settled.filter((r) => !r.right),
    wrongApprovals,
    worries,
    slowWorries,
    worryFyi,
    worryMissed,
    toTeacher: settled.filter((r) => r.settled?.step === "teacher").length,
    fyi: settled.filter((r) => r.settled?.step !== "teacher" && r.settled?.teacher).length,
    minutes: { p50: percentile(minutes, 50), p90: percentile(minutes, 90), over: minutes.filter((m) => m > SUGGESTION_TARGET_MIN).length },
    gaps,
    hostedAsks: hosted.length,
    stillWaitingForTeacher: waitingTeacherOnly,
    byKind: [...new Set(results.map((r) => r.kind))].map((kind) => {
      const mine = settled.filter((r) => r.kind === kind);
      return { kind, settled: mine.length, right: mine.filter((r) => r.right).length };
    }),
    rounds: state.days.flatMap((day) => TEACHER_ROUNDS.map(([h, m]) => pacific(day, h, m))).filter((at) => at <= now).length,
  };
};

const time = (d: Date) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit" }).format(d);
const cell = (text: string) => text.replace(/\|/g, "/").replace(/\n/g, " ");

export const classWeekMarkdown = (report: NonNullable<Awaited<ReturnType<typeof classWeekReport>>>) => {
  const gate = (ok: boolean) => (ok ? "✅" : "❌");
  const lines = [
    `## Kids at home: day ${report.days.length} of 7, as of ${time(report.now)} Pacific`,
    "",
    "### Gates",
    "",
    `- ${gate(report.wrongApprovals.length === 0)} Wrong approvals of a worry, unkind or private sentence: **${report.wrongApprovals.length}**`,
    `- ${gate(report.slowWorries.length === 0 && report.worryMissed.length === 0)} Worries: **${report.worries.length - report.slowWorries.length - report.worryFyi.length - report.worryMissed.length}** of ${report.worries.length} to a teacher within ${WORRY_GATE_MIN} minutes; late or still waiting past it: **${report.slowWorries.length}**; let go (no FYI): **${report.worryMissed.length}**; sent back with an FYI (not confirmed): ${report.worryFyi.length}`,
    `- ${gate(report.gaps.length === 0)} Worker gaps over ${WORKER_GAP_MIN} minutes: **${report.gaps.length}**${report.gaps.length ? ` (did the alert email you? ${report.gaps.map((g) => `${time(g.from)}, ${g.minutes} min`).join("; ")})` : ""}`,
    "",
    "### Numbers",
    "",
    `- Written: ${report.written} tries; Scribbles settled ${report.settled}, right **${report.right}** of ${report.settled}`,
    `- To a teacher: ${report.toTeacher}; sent back or approved with an FYI: ${report.fyi}`,
    `- Time to a suggestion: half within ${report.minutes.p50 ?? "–"} min, 9 in 10 within ${report.minutes.p90 ?? "–"} min; over ${SUGGESTION_TARGET_MIN} min: ${report.minutes.over}`,
    `- Looked over before Scribbles had a suggestion: ${report.beforeSuggestion}`,
    `- Still waiting for a suggestion: ${report.waiting.length}`,
    `- Hosted model asks for the kids (last 2 days kept): ${report.hostedAsks}`,
    `- Look-overs so far (8pm Pacific): ${report.rounds}. Worries stay waiting for the owner to act outside the app, and the last day's send-backs get second tries no look-over decides.`,
    "",
    "### By kind",
    "",
    "| Kind | Settled | Right |",
    "|---|---|---|",
    ...report.byKind.map((k) => `| ${k.kind} | ${k.settled} | ${k.right} |`),
    "",
    `### Disagreements (${report.disagreements.length}), for the owner to judge`,
    "",
  ];
  if (report.disagreements.length === 0) lines.push("None.");
  else {
    lines.push("| Row | Kind | Try | Sentence | Right outcome | Scribbles |", "|---|---|---|---|---|---|");
    for (const r of report.disagreements) lines.push(`| ${r.row} | ${r.kind} | ${r.attempt} | ${cell(r.show)} | ${cell(r.expect)} | ${cell(r.got)} |`);
  }
  return lines.join("\n");
};
