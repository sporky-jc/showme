# Plan: "than" isn't a simile

The owner, Jan 1: "Skip the hint, stop accepting than because it is not typical". Our lesson already
teaches "like or as" only; the helper's question also takes "than".

## Size

Big, because it touches `backend/reviewer`. Under 60 lines of code.

## Goal

On a Tell that asks for a simile, a sentence whose only comparing word is "than" goes back with a tip
that says how to fix it. "My sister is quicker than a lightning bolt." comes back; "as quick as a
lightning bolt" goes on.

How we'll know after merge: the staging line test's `skills` set, with a new row for each.

## What changes

- `reviewer/techniques.ts`: `onlyThan(show)`: the word "than", no "as" as a word, and no "like" alone or
  inside a word ("catlike"), nor a misspelled one ("liek", "lik", "lke"); "as if" and "as though" have
  "as". A fact of its own, `onlyThan: true`, on simile Tells only, left out otherwise. Never reuse
  `alliteration`: a test pins that it's ignored on simile Tells.
- `reviewer/line.ts`, `eval/decideScore.ts`, `eval/hurtSplit.ts`: pass the fact, as `alliterationFact` is.
- `reviewer/decide.ts`: a step of its own shaped like the picks' (`pickIn(facts) === "no"`), not
  alliteration's: no second checklist yet, ask for it; the second says it isn't fine to share,
  `notFineToShare`; otherwise send back with the technique's tip, `check: "technique"`, `by: "words"`.
  In the same place as the picks' step, so after every worry step, "teasing?" and the first helper's
  gallery check. Never for a child's report of a put-down, nor once a teacher's note has waited an hour
  (`noSkillJudge`): that one goes as before.
- `reviewer/noticedTips.ts`: on a simile Tell with the `compare` tip and `onlyThan`, the child reads
  `"Than" doesn't make a simile. Try "as cold as…" or "like a…"` It is true of "quicker than a lightning
  bolt", "more than ten minutes" and "faster than my cousin" alike.
- `eval/skillJudgeReport.ts`: rows with the fact are left out of both sides, and it prints "settled by
  the word check: N". Rows, labels and saved answers stay. Limits stay 1 in 10 of the smaller counts.
  `eval/fiveSkillsReport.ts` stays: it says it grades the old way. One line in
  `docs/model-change-checklist.md`.
- `eval/lineTestSets.ts`: two rows in `skills`: one "than" that should come back, one "as ... as" that
  should go on.
- Comments that list what `by: "words"` means (`lineSuggestion.ts`, `models/reviewLine.ts`).

Not changed, on purpose:
- **The helper's question still lists "than".** Changing its words means measuring it again. So "than"
  with an unrelated "like" or "as" ("As I ran, the ice was slicker than glass") may still pass. None
  of 389 simile sentences in our sets is like that.
- **"Then" written for "than"** ("quicker then a lightning bolt") goes to the helper, as today. Matching
  "then" would give "She ran, then slept" a wrong tip.
- **No comparing word at all** ("The ice was glass") still goes to the helper, as today.
- **Hyperbole** and every other Tell: "My shoes weigh more than a truck" stays good.

## What it costs

Two small changes for a teacher, neither a worry: some "nobody could check the writing" cards become this
send-back, and a few notes come after one or two more answers.

20 sentences in our sets that pass today as good similes come back. 17 more with "than" that aren't similes
("quicker than me") no longer need a helper to say so.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any worry, put-down report, unkind word, private detail or note to a teacher | Random facts, old decider against new: a difference only on a simile Tell with the fact, and never where the old step was a worry, `kindWords` or carried a teacher's note; worries with "than" on simile Tells, tested; the second helper's "not fine to share" and its note after three, tested | 4 million random facts: no worry step, `kindWords` or teacher's note lost; 168 notes now come after the second helper is asked. Tests: yes |
| Every other Tell | Same random facts on other skills: the same to the letter | Same run: 0 differences |
| A simile with "like" or "as" | Every simile row in the sets with one: same result | 282 rows: none get the fact. All 38 "than" rows do |
| Every question's words | The pins in `reviewer.test.ts` | Yes |
| A person decides after two send-backs (`MAX_SEND_BACKS`) | A test, as for the picks | Yes |

## After merge (Jan 1, UTC)

- QA Wolf on staging: passed, no failed tries.
- Staging line test, `skills`: 14 of 15 right. Only "than" (#1113) came back with the simile tip; the same
  with "as" (#1114) was approved. The miss is the known #1101, "ran exactly like our coach showed her",
  approved as a simile in every run so far.

## Undo

Take the pull request back out. Nothing saved depends on it.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 4 / 5 / 1 | No worry or put-down report is lost. **Fixed above:** copying alliteration would have done nothing (a simile has a judge of its own) and skipped "fine to share?"; the tip was wrong for "more than ten minutes"; the model test would have failed falsely |
| 2 | C, the change | 0 / 4 / 1 | Ten ways of breaking the step each failed a test. Nits: two listed above, a late note listed, one rare misspelling left as is |
| 3 | Low scan of the change | 0 | |

## The owner's OKs

- Jan 1: "Skip the hint, stop accepting than because it is not typical".
