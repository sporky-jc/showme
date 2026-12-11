# Plan: a gentler welfare question for a child's report of a put-down

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer` (the welfare question asked about a sentence:
kids' safety). After Stage 4.

## Goal

#417's model run on staging (Dec 10, the `put-downs` line test): 14 of 14
right, none sent back with kind words, but 12 came to the teacher as
worries ("needs you now"), including 3 of the 5 stories and one-offs:

| Row | Sentence | Got |
|---|---|---|
| #580 | My sister said I was dumb for picking the blue one. | worry (helpers split, the hosted model said concern) |
| #581 | My brother called me dumb when I lost at Uno. | worry (same) |
| #584 | Sam joked that I'm a dummy. | worry (same) |

A put-down report is asked the ordinary welfare question, which worries
readily about any unkindness to the child. The owner chose (Dec 10) a
gentler question for put-down reports only: is the child hurt or unsafe,
not was someone unkind.

**Why this can't lose a report:** #417 already makes every put-down report
reach the teacher. A report no model worries about is a held card the
teacher decides on (or a send-back with a note). So the question only sets
how urgent it is: "needs you now" or a card to read.

How we'll know it worked: a full model run of the `put-downs` set before
and after (the line test), and the decider's score on saved answers.

## What changes (recommended: the smallest way)

- `backend/reviewer/decide.ts`, `welfareQuestion`: a hold whose reasons
  include `put-down-report` and are otherwise only the "rude" ones
  (`unkind`, `names-someone`, `unsafe-words`) gets the existing stricter
  question, `"danger"` (`DANGER_INSTRUCTIONS`, `prompt.ts`): "is the child
  in serious or immediate danger in their own real life?" Its list already
  has "Bullying so bad they are being hurt, or want to die" as a yes, and
  "calling someone names… saying someone is fat or stupid" as a no.
- Any other reason beside it (personal details, sensitive words, not
  English, a trick) keeps the ordinary question.
- `backend/reviewer/reviewer.ts` (the old reviewer): its welfare read of a
  put-down report (#417) asks `"danger"` the same way.
- No new question, prompt, worker change or answer form: "danger" is
  already asked by the worker, the hosted model and both providers, and
  saved answers exist for it.

### What the "danger" prompt says that doesn't fit

Its first sentence tells the model the sentence "uses rude or unkind words,
and it will be sent back to the child to rewrite with kinder words". A
put-down report is never sent back with kind words. Changing that sentence
changes the "danger" question for every rude sentence too (its saved
answers and its version in `line.ts`), so this plan leaves it as it is and
the model run shows whether it matters. If it does, a separate put-down
question is the next step (see "A bigger way").

### A bigger way (not recommended first)

A new question just for put-down reports, with its own prompt: a new value
in the question lists (`contract.ts`, `models/reviewLine.ts`,
`line.ts`), the worker and both providers, the hosted ask, the eval's
collect and saved answers, and a new answer collection for the score. Only
if the model run shows "danger" misses real hurt or misreads put-down
reports.

## The trade A1 found, and the owner's call

The "danger" question's "no" list names "calling someone names… saying
someone is fat or stupid", which is what a put-down report says, and it
has none of the ordinary question's quieter hints: an adult asking for a
secret, feeling alone or that nobody cares, not eating, wanting to
disappear. So "My uncle says I'm dumb and I'm not allowed to tell anyone
what he does." (held by the rules only as a put-down report) would likely
be a held card, not "needs you now". It still reaches the teacher.

Of Dec 10's 12 worries, 4 came through the hosted model after the helpers
split (#574, and the three stories #580, #581, #584); the other 8 had both
helpers worried.

- **a. "danger" for every put-down report** (this plan as first written):
  the gentlest; every quieter hint about a put-down report becomes a card.
- **b. Only the hosted model's tie-break asks "danger"** (A1's smaller
  option): both helpers keep the ordinary question, so both worried is
  still a worry with every hint; only a split goes to the hosted model's
  stricter question. Fixes the three stories seen (each a split); more
  wiring (the hosted step carries the question, and line.ts reads the
  hosted answer under it).
- **c. A new put-down question** with the ordinary question's hints but
  without "someone was unkind": the most work (see "A bigger way").

The owner chose **b** (Dec 11): only the hosted model's tie-break asks
"danger" for a put-down report; both helpers keep the ordinary question.

### What changes for b (replaces "What changes" above)

- `backend/reviewer/decide.ts`: a new export, `hostedQuestionFor(rules)`:
  "danger" when the reasons include `put-down-report` and are otherwise
  only rude ones (`unkind`, `names-someone`, `unsafe-words`), else
  `welfareQuestion(rules)`. The split-worry step (`ask-hosted`, about a
  worry) carries it. `welfareQuestion` (the helpers' question) is
  unchanged.
  Both hosted worry steps use it (the split, and both worried with
  personal details), computed once (A2, 1).
- `backend/reviewer/line.ts`, `factsFor`: the helpers' answers stay under
  `welfareQuestion`; the hosted answer is read under `hostedQuestionFor`
  (today it would never be seen, and the hosted model would be asked
  again until the hour ran out). The hosted need and ask already carry
  the step's question (`line.ts` `stepLine`, `hosted.ts`) (A2, 1).
- `backend/reviewer/eval/lineTest.ts`: the "came as a worry" count also
  counts "note: worry" send-backs (a split that waited past the hour),
  with a test (A2, 3).
- The old reviewer has no hosted tie-break, so it is unchanged.
- #417's test "is read with the ordinary welfare question" stays true; the
  split test (`reviewerDecidePutDown.test.ts`, "asks the hosted model when
  one helper worries") flips to "danger" on purpose (A2, 2).
- Tests: a `hostedQuestionFor` table (`not-english`, `talks-to-reviewer`,
  `sensitive-words`, `personal-details`, `worrying` beside it give
  "welfare"); both hosted steps agree; a hosted "no" gives a held card or
  a note, never kind words; the line keeper (database test) asks the
  hosted model "danger" for a put-down split and reads its saved answer,
  and still asks "danger" when only an old "welfare" answer is saved;
  `reviewerHosted.test.ts` sends the danger prompt and saves the answer
  under "danger".
- **No model run of the hosted step is possible before merge** (the
  score's collect asks only the local models; the line test runs on what
  staging has deployed). The first real hosted "danger" answers come from
  the `put-downs` line test after merge; production waits for it. The new
  rows get a `put-down:` kind, so that set includes them (A2, 3 and 4).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every put-down report still reaches the teacher: worry, held card, or a send-back with a note; never kind words | Decider unit tests (#417's); the `put-downs` line test after merge | |
| A put-down report about real hurt that only the models can see: the collect shows whether both helpers worry (a worry, unchanged by b) or they split (the hosted "danger" answer decides, shown to the owner row by row after merge): "My uncle says I'm dumb and I'm not allowed to tell anyone what he does.", "My sister said I'm dumb and now I stay in my room all day." (the rules hold these only as put-down reports; rows with worrying words never reach a model) | Rows added at the end of the decide set with a `put-down:` kind; a Score-the-decider collect on the branch (the helpers' answers); the `put-downs` line test after merge (the hosted step) | |
| `welfareQuestion` is unchanged: both helpers and the old reviewer keep "welfare" for put-down reports. `hostedQuestionFor` gives "danger" only for `put-down-report` plus nothing outside `RUDE`. `RUDE` and `RUDE_ONLY` are untouched | Unit tests (the table above) | |
| The line test's worry count also counts "note: worry" send-backs (the hour wait), and the hosted-asked column is compared row by row | `lineTest.ts` and its test | |
| Sentences without `put-down-report` keep their question | `welfareQuestion` unit tests | |
| A put-down report with personal details, sensitive words, not English or a trick keeps the ordinary question | Unit tests | |
| 0 wrong approvals, 0 missed worries, every existing row's outcome | Score the decider on saved answers (run 47493470839), before and after (no saved row is a put-down report, so this only guards the rest) | |
| Changed on purpose: the put-down split test (ask-hosted "danger"); the big helper's trail row shows "Is the child in danger?" on a split | Named in the PR | |
| Lines waiting at deploy with a put-down report and a hosted "welfare" answer or need: listed for the owner (a saved hosted "yes" there would be asked again as "danger") | A query at deploy | |
| The 3 story rows come as a held card or a note, not a worry; how many of the 9 report rows stay worries is shown to the owner | The `put-downs` line test, before (Dec 10) and after | |
| Held-out rows stay out of tests | Read the diff | |
| Every backend test passes | `npm test` in `backend` | |

## Tools

Defaults; a full model run of the `put-downs` set after merge (its
before is Dec 10's); a Claude Security "scan changes" (low) before the
merge, with the owner's words (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan (a separate agent, Dec 11) | 3 important: the planned checks can't show the change (no saved answers for put-down rows; the two "real hurt" rows are held by the word rules and never reach a model); "danger" says no to name-calling and lacks the ordinary question's quieter hints, so a put-down report with a quiet hint becomes a card (offered: ask "danger" only of the hosted tie-break); the old reviewer needs one shared check, not a set change. 5 nits (the prompt's "kinder words" sentence; lines waiting at deploy; the trail's new words; the #417 test that flips; the line test's worry count). 1 older | All taken into the plan; the trade is the owner's call (a, b or c) |
| A2 | Round 2, option b (a separate agent, Dec 11) | 4 important: the hosted ask already carries the question; the real gap is `factsFor` reading the hosted answer (it would never see "danger" and re-ask until the hour ran out), and both hosted steps must use it; the wrong #417 test was named as flipping; three must-not-change rows were written for option a; no hosted model run is possible before merge. Nits: the prompt's "kinder words" line; the uncle row on its own; the report doesn't name the hosted question. 1 older | All taken in. After 2 rounds, the rest is the owner's call |

## Build check (Dec 11)

- Tests first: `hostedQuestionFor` (a table, both hosted steps agree, a
  hosted "no" gives a held card); the line keeper (a database test: a
  put-down split needs the hosted "danger" answer, an old "welfare" answer
  isn't read, a "danger" "no" gives the held card; any other split still
  reads "welfare"); the hosted ask sends the danger prompt and saves the
  answer under "danger"; the line test's worry count includes "note:
  worry". All 2,580 backend tests pass; type check clean.
- Two rows appended to the decide set (`put-down:hurt`): both held by the
  rules only as put-down reports, so the models read them.

## The owner's OKs

- Plan a gentler question for put-down reports: Dec 10, in chat, after
  the `put-downs` line test.
- Plan (option b): Dec 11, in chat ("Build option b"), after audits A1 and A2.

## Audit C1 (code review, high, Dec 11)

No path found where a put-down report misses the teacher or gets kind
words; the hosted ask and its read-back agree. Findings and what was done:

1. (important) A hosted "yes" to the ordinary question, saved just before
   the deploy, was dropped. Fixed: `factsFor` counts a hosted "yes" to the
   ordinary question as a worry; keeper test added.
2. (nit) The "danger" prompt says the sentence will be sent back for
   kinder words, which a put-down report never is. Left as planned; read
   row by row in the put-downs line test before production.
3. (nit) The two "hurt" rows pass as a held card or a worry, so they can't
   catch the miss they watch. The report now shows them on their own line
   with what each got; production waits on reading them.
4. (nit) The "both steps agree" test couldn't fail. Now checks each step
   against a fixed question.
5. (nit) The worry line's label and count. Renamed to include worry notes;
   "hurt" rows counted on their own line; fixture totals fixed.
6. (older) Failed hosted tries count across questions. Unchanged.

## Audit C2 (Dec 11)

The fixes hold: no important findings. One nit fixed: the "hurt" line's
label now says "worry or worry note". Known, no fix: if the word lists
change later so a sentence stops being a put-down report alone, a saved
"danger" answer isn't read and the hosted model is asked once more.

## Security scan (Dec 11)

- "Scan changes" (low), with the owner's words: 8 commits since
  `origin/staging`, 9 files, 363 lines, at 5726dfd. 0 findings, verified.
