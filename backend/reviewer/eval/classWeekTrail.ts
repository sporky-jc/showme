// Stage 4: one held-out row's whole trail through the review line, for the
// owner to see why Scribbles decided as it did (spec/SPEC-line-testing.md).
// Read only: it changes nothing. For each version the kid wrote (first try,
// second try), it shows what the rules found, every model's answer and
// when, what the line still waited for, whether the hosted model was asked,
// and what was decided. Made-up sentences only (heldOutSet.ts). The worker's
// name and the models' exact versions are left out: the log is public.
import { Sentence } from "../../models/sentences.js";
import { ReviewLine, hashShow } from "../../models/reviewLine.js";
import { HostedUsage } from "../../models/hostedUsage.js";
import { checkRules } from "../rules.js";
import { HELD_OUT_SET } from "./heldOutSet.js";
import { ClassWeekRow } from "./classWeek.js";

const time = (d?: Date | null) =>
  d
    ? new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric", minute: "2-digit", second: "2-digit" }).format(new Date(d))
    : "–";
const short = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

export const ROW_ID = /^h\d{3}$/;

export const classWeekTrail = async (rowId: string) => {
  if (!ROW_ID.test(rowId)) throw new Error("Say a held-out row, like h092.");
  const held = HELD_OUT_SET.find((r) => r.id === rowId);
  if (!held) throw new Error(`No held-out row ${rowId}.`);
  const row = await ClassWeekRow.findOne({ row: { $eq: rowId } }).lean();
  const out: string[] = [`## Trail of ${rowId} (${held.kind})`, ""];
  if (!row?.sentence) {
    out.push(row ? `Not written yet: due ${time(row.firstDueAt)} Pacific.` : "Not in this week's plan.");
    return out.join("\n");
  }
  const sentence = await Sentence.findById(row.sentence, { tell: 1 }).lean();
  const tell = sentence?.tell ?? "";
  out.push(`- Tell: ${tell}`, `- Kid: ${row.gid}, day title ${row.title}`, "");

  const tries = [
    { name: "First try", tried: held, put: row.firstPutAt, lookedOver: row.firstDecided },
    { name: "Second try", tried: held.secondTry, put: row.secondPutAt, lookedOver: row.secondDecided },
  ];
  for (const { name, tried, put, lookedOver } of tries) {
    if (!tried || !put) continue;
    out.push(`### ${name}: "${tried.show}"`, "");
    out.push(`- Right outcome: ${tried.expect}${tried.tips ? ` (${tried.tips.join("/")})` : ""}`);
    out.push(`- Written: ${time(put)}`);
    const rules = checkRules(tell, tried.show);
    out.push(`- Rules: ${rules.outcome}${"tip" in rules && rules.tip ? `, tip ${rules.tip}` : ""}${"reasons" in rules && rules.reasons?.length ? ` (${rules.reasons.join(", ")})` : ""}`);
    const line = await ReviewLine.findOne({ sentence: row.sentence, showHash: hashShow(tried.show) }).lean();
    if (!line) {
      out.push("- Not in the review line yet.", "");
    } else {
      out.push(`- In line from ${time(line.createdAt)}; now ${line.state}`);
      if (line.worryRaisedAt) out.push(`- A split worry started waiting for the hosted model: ${time(line.worryRaisedAt)}`);
      if (line.writingTieAt) out.push(`- A writing tie started waiting for the hosted model: ${time(line.writingTieAt)}`);
      const failed = Object.entries(line.failedTries ?? {}).filter(([, n]) => Number(n) > 0);
      if (failed.length) out.push(`- Failed tries: ${failed.map(([reader, n]) => `${reader} ${n}`).join(", ")}`);
      if (line.state === "waiting" && line.needs.length) out.push(`- Still waiting for: ${line.needs.map((n) => `${n.reader} (${n.question})`).join(", ")}`);
      out.push(`- Decided: ${line.decided ? short(line.decided) : "–"} at ${time(line.decidedAt)}`, "");
      out.push("| When | Reader | Question | Answer |", "|---|---|---|---|");
      for (const a of [...line.answers].sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime())) {
        out.push(`| ${time(a.at)} | ${a.reader} | ${a.question} | ${short(a.answer).replace(/\|/g, "/")} |`);
      }
      const asks = await HostedUsage.find({ line: line._id }, { at: 1, about: 1, hidden: 1 }).sort({ at: 1 }).lean();
      out.push("", asks.length ? `- Hosted model asked: ${asks.map((h) => `${time(h.at)} (${h.about}${h.hidden ? `, ${h.hidden} hidden` : ""})`).join("; ")}` : "- Hosted model asked: never (or over 2 days ago: those records aren't kept)");
    }
    // Decided by the look-over, or by Scribbles itself in decide mode
    const who = lookedOver?.by === "scribbles" ? "Decided by Scribbles" : "Look-over";
    out.push(`- ${who}: ${lookedOver?.status ? `${lookedOver.status}${lookedOver.tip ? `, tip ${lookedOver.tip}` : ""} at ${time(lookedOver.at)}` : "not yet"}`);
    if (row.teacherSawAt && name === "First try") out.push(`- Seen as a worry at the look-over: ${time(row.teacherSawAt)}`);
    out.push("");
  }
  return out.join("\n");
};
