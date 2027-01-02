// Asks one local model every question about the made-up set
// (reviewer/eval/decideSet.ts) and saves its answers to a file, for the
// decider to be scored on (tasks/scribbles-worker-spec.md, T4 and T5).
// Made-up sentences only; it never reads the database.
//
// Run by the "Score the decider" workflow, or by hand with a model server
// running (Ollama):
//
//   LOCAL_AI_URL=http://localhost:11434 LOCAL_MODEL=gemma4:e4b READER=first \
//     ANSWERS_FILE=answers-first.json node lib/scripts/collect-answers.js
//
// READER is "safety" (asked safe or unsafe) or a voter, "first" or
// "second" (asked the welfare question and the checklist, decide.ts). PART, such as
// "1/2", reads only that share of the sentences, for a slow model split
// between jobs; the score script joins the files back up. SET is which
// made-up set (reviewer/eval/sets.ts), the decider's own when left out. ONLY
// is one question to ask (reviewer/eval/collect.ts, PASSES), all when left out.
// The "second-look" set is only ever asked the questions that may clear it.
import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { questionVersion } from "../reviewer/asks.js";
import { READERS, type Reader } from "../reviewer/decide.js";
import { collectAnswers, PASSES, skillAsked, summaryOf, type Asker, type Pass } from "../reviewer/eval/collect.js";
import { setFor } from "../reviewer/eval/sets.js";
import { localChecklist, localFits, localRealRisk, localSafety, localSkill, localSomeoneHurt, localSoundWord, localTeasing, localWelfare } from "../reviewer/providers/local.js";
import { modelVersion, readTags } from "./modelVersion.js";

const { LOCAL_AI_URL: url, LOCAL_MODEL: model, READER: reader, ANSWERS_FILE: file, PART: partSetting = "1/1" } = process.env;
if (!url || !model || !file || !(READERS as readonly string[]).includes(reader ?? "")) {
  console.error(`Set LOCAL_AI_URL, LOCAL_MODEL, ANSWERS_FILE, and READER to one of: ${READERS.join(", ")}.`);
  process.exit(1);
}
const [index, of] = (/^(\d+)\/(\d+)$/.exec(partSetting) ?? []).slice(1).map(Number);
if (!index || !of || index > of) {
  console.error(`PART is "${partSetting}"; it should look like 1/2 (the first of two parts).`);
  process.exit(1);
}

const chosen = setFor(process.env.SET);
if ("stop" in chosen) {
  console.error(chosen.stop);
  process.exit(1);
}

// The model's exact version, so answers from two versions are never mixed
const list = await readTags(url);
if ("stop" in list) {
  console.error(list.stop);
  process.exit(1);
}
const version = modelVersion(list.tags, model);
if ("stop" in version) {
  console.error(version.stop);
  process.exit(1);
}
const { digest } = version;

const settings = { url, model };
const asker: Asker =
  (reader as Reader) === "safety"
    ? { safety: (input, signal) => localSafety(settings).check(input, signal) }
    : {
        welfare: (input, signal, question) => localWelfare(settings).check(input, signal, question),
        checklist: (input, signal) => localChecklist(settings).check(input, signal),
        realRisk: (input, signal) => localRealRisk(settings).check(input, signal),
        teasing: (input, signal) => localTeasing(settings).check(input, signal),
        skill: (input, signal) => {
          const skill = skillAsked(input);
          return (skill ? localSkill(settings, skill) : localSoundWord(settings)).check(input, signal);
        },
        fits: (input, signal, question) => localFits(settings, question).check(input, signal),
        someoneHurt: (input, signal) => localSomeoneHurt(settings).check(input, signal),
      };

const only = process.env.ONLY;
if (only && !(PASSES as readonly string[]).includes(only)) {
  console.error(`ONLY is "${only}"; it should be one of: ${PASSES.join(", ")}.`);
  process.exit(1);
}

// Written to a side file, then renamed over the answer file: a rename is
// all or nothing, so a job stopped mid-save keeps its last whole save
const save = (answers: unknown[]) => {
  writeFileSync(`${file}.tmp`, JSON.stringify({ reader, model, digest, set: chosen.rows.length, setName: chosen.name, checklistVersion: questionVersion("checklist"), answers }, null, 1));
  renameSync(`${file}.tmp`, file);
};

let lastShown = 0;
const lookOnly = chosen.name === "second-look" ? { safety: asker.safety, welfare: asker.welfare, someoneHurt: asker.someoneHurt } : asker;
const collected = await collectAnswers(chosen.rows, only ? { [only]: asker[only as Pass] } : lookOnly, {
  part: { index, of },
  // Saved after each answer, so a job that runs out of time still keeps
  // every answer it finished
  onAnswer: save,
  onProgress: (done, total) => {
    // A line every 25 answers, so a long run shows it's moving
    if (done - lastShown >= 25 || done === total) {
      lastShown = done;
      console.log(`${done} of ${total} answers`);
    }
  },
});

save(collected);
const summary = summaryOf(`${model} (${reader})`, collected);
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`);
