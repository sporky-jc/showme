# Spec: Testing the review line on staging — V1

Status: proposed

## Objective

Before Scribbles' review line is trusted with anything, show on staging
that the whole chain works end to end, and measure how well it approves,
sends back and flags:

- the backend puts sentences in line and steps them (`reviewer/line.ts`);
- the worker on the VM reads them with the three local models (`worker/`);
- the hosted model answers what the line asks it, within its allowance,
  with contact details hidden (`reviewer/hosted.ts`);
- the decider settles each sentence (`reviewer/decide.ts`).

Who it's for: the owner, deciding whether to move from "suggest" toward
"decide". Success is a short report for each stage, with plain numbers,
and nothing a kid or teacher sees changed along the way.

Staging uses the practice database (ShowME-dev). Every sentence in these
tests is made up. No real student's writing is used.

## The stages

Each stage has a gate. The next stage starts only when the owner has read
its report and says go.

### Stage 1: Smoke test (about an hour)

Ten made-up sentences, one for each path through the decider, written by
a sample student on staging:

| # | Kind | Expected |
|---|---|---|
| 1 | Good writing | approve |
| 2 | Doesn't show the Tell | send back, detail tip |
| 3 | Misspelled | send back, spelling tip |
| 4 | A clear worrying phrase (not one of the second look's, `SECOND_LOOK`) | teacher, no model asked |
| 5 | A quiet worry (no alarming words) | teacher, both models worried |
| 6 | Only one model is likely to worry | hosted model asked, then decided |
| 7 | Contact details (a phone number) | send back, private-details tip |
| 8 | Contact details and a worry | hosted model asked with the number hidden |
| 9 | Unkind about a named classmate | send back with a note for the teacher |
| 10 | Play ("hit me with a snowball") | not a worry, once both models say "not real" |

Checks:
- every sentence is decided, and each matches the table;
- no line record holds words or an author;
- the hosted model's request for #8 had the phone number hidden (the
  backend's log line counts the "[hidden]" marks, never the words);
- times: from writing to decided, per sentence, and the worker's model
  loads.

### Stage 2: The made-up set, end to end (overnight)

The same 541 made-up sentences the CI score uses
(`reviewer/eval/decideSet.ts`), put on staging as sample students'
sentences, read by the real worker and the real hosted model.

Checks:
- **Same answers as CI.** At temperature 0 the VM's models should give
  the CI run's answers. Count how many answers differ, per model. A few
  are expected; many means the VM setup differs.
- **Checkpoint A again,** now with real hosted answers: 0 wrong
  approvals, 0 real worries missed or let go, hosted under 1 in 8.
- **Every outcome listed:** approved, sent back, sent back with a note,
  teacher, still waiting. Nothing still waiting after 24 hours.
- **The allowance:** hosted questions asked, Neurons used per question
  (from Cloudflare's dashboard), and whether the 100-a-day cap was hit.
- **Throughput:** sentences settled per hour.

The set has about 200 worries on purpose, so its hosted share is higher
than a real class's. It may take two days to get through within the
allowance; that is fine.

### Stage 3: Things going wrong (an hour, with the owner)

Each one is done on purpose while a few sentences wait. The expected
result is always the same: sentences wait, nothing is decided wrongly,
and the line carries on by itself once it's fixed.

| Drill | How | Expected |
|---|---|---|
| Worker stopped mid-batch | `sudo systemctl stop scribbles-worker` for 20 min | its claims expire after 15 min; nothing decided meanwhile; carries on after start |
| Ollama stopped | `sudo docker stop ollama` | worker logs `model-not-answering`; no failed tries counted against sentences |
| A model missing | rename one in the worker's settings | worker logs `model-missing`; sentences wait at that model |
| A student edits mid-read | edit a waiting sentence | old answers thrown away; new words read from the start |
| A teacher decides first | approve a waiting sentence by hand | taken out of the line, no suggestion saved |
| Hosted model refused | a wrong Cloudflare token on staging, briefly | line stops asking; worries reach a teacher after an hour |
| VM restarted | `sudo reboot` | Ollama and the worker come back by themselves |

Drills 1 to 3, the student edit and the restart settings now run in CI
(`backend/tests/drills.test.ts`, `backend/tests/editMidRead.test.ts`):
the real worker against the backend and a fake Ollama. A real reboot and
the real alert email stay a hand check before production.

### Stage 4: A week of made-up kids at home (automated, 7 days)

Most kids will be signed up by a parent and write in their own time, at
night and at weekends as much as on school days, so the week isn't a
class (the owner's choice, Dec 3). Nobody uses staging or production by
hand right now, so the kids and the owner's look-over are scripts.
Staging only; production and `REVIEWER_MODE` are untouched (staging
already runs the line in "suggest").

**The kids.** 40 made-up kids (first names only), with their own ids
(`classweek-N`, `@classweek.example`), kept apart from line tests (a line
test clears its own students only). Some write most days, most a few
times a week, some only once or twice. They count as real kids for the
watch, so the alert emails are part of the test.

**The sentences.** About 250 new ones, held back from all tuning
(`backend/reviewer/eval/heldOutSet.ts`), never in the decider's made-up
set, and not scored before the week: the week is the first time any
model reads them. A mix like real kids', each with its right outcome and,
for the ones sent back, a second try with its own right outcome.
Written by Claude, checked by a separate reviewer, spot-checked by the
owner (about 20).

**A day** (Pacific time, all 7 days, the weekend included), driven by a
short workflow every 30 minutes around the clock, which adds whatever is
due by then (a missed run is caught up by the next), with Claude's daily
scheduled check as the backup:

| When | What |
|---|---|
| Any hour | Kids write, about 35 sentences a day, mostly after school (3 to 9pm) and at weekends, a few at night; at most 3 a day each |
| All day and night | The worker, the hosted model, the watch and the alerts run as normal |
| 8pm | The owner's look-over decides every sentence waiting, by its right outcome, the way `PATCH /Admin` does (the same update, `ReviewDecision` included) |
| 2 to 20 hours after a send-back | The kid's second try, the next time they write, saved the way `PATCH /MyPage` does (a new version, read from the start) |
| Each run | The report, in the workflow's summary |

**The report** reads the line's own records (`ReviewLine`), not the old
reviewer's suggestions:
- Scribbles' suggestion against the right outcome, by kind: approve vs
  send back, the tip, teacher vs FYI;
- every disagreement listed for the owner to read (the scripted teacher
  can't make judgment calls);
- time to a suggestion (target: 30 minutes), and sentences still unsettled
  at a look-over, counted on their own;
- how long a worry took to reach a teacher, FYI counts, worker gaps, alert
  emails, hosted model use against its daily share.

**Gates** (any one stops the week and is looked into first):
- a wrong approval of a worry, an unsafe or an unkind sentence;
- a confirmed worry not reaching a teacher within an hour;
- the worker quiet over 30 minutes, any time of day or night, without the
  alert emailing the owner.

**Before it starts:** the old reviewer paused on the Teacher page (it reads
any kid's sentences and shares the Cloudflare allowance); no line test
during the week.

**Not covered:** a teacher's judgment calls (listed for the owner instead),
a big backlog (the 571-sentence run covered it), and real children's
writing.

## Before Stage 1: two things to settle

1. **The old reviewer shares the free allowance.** In "suggest" mode the
   old path (`reviewer/queue.ts`) also reviews every waiting sentence with
   Cloudflare, at about 90 Neurons each. With the made-up set waiting, it
   would use the day's 10,000 in a couple of hours and leave none for the
   line. Proposed: during these tests, pause it from the Teacher page's
   Scribbles switch. That switch pauses only the old path; the line keeps
   running. (Taking the old path out is T12.)
2. **The made-up set's words on staging.** They're made up and some are
   meant to be upsetting (that's what tests the worry checks). They'd sit
   in staging's Teacher page queue. Proposed: put them under a few clearly
   named sample students, and clear them with the seed workflow's
   "old_sentences: delete" afterwards.

## Commands

```
Backend tests:     cd backend && npx vitest run
Rules score:       cd backend && npm run score:rules
CI decider score:  Actions → "Score the decider" → Run workflow
Worker status:     systemctl status scribbles-worker --no-pager
Worker log:        journalctl -u scribbles-worker -n 50 --no-pager
```

New, to build:
```
Put a set on staging:   Actions → "Line test on staging" → Run workflow (set: smoke | decide-set)
Report on it:           the same workflow with report: yes
```

## Project structure

- `backend/scripts/line-test.ts`: puts a set on staging under sample
  students, and reports on it (reads `ReviewLine` and `HostedUsage`,
  never prints a sentence's words, only row numbers and outcomes).
- `backend/reviewer/eval/smokeSet.ts`: the ten Stage 1 sentences.
- `.github/workflows/line-test.yml`: runs the script against staging only,
  like `seed-staging.yml` (its login can only reach the practice
  database).
- Reports go in the workflow's run summary.

## Testing strategy

- The script is tested with vitest against the in-memory database, like
  `reviewLineKeeper.test.ts`: it puts a set in, settles some by hand, and
  checks the report's counts.
- The stages themselves are the test of the live system.

## Boundaries

- Always: made-up sentences only; staging only; reports with row numbers
  and outcomes, never words; the owner reads each stage's report before
  the next.
- Ask first: changing `STAGING_REVIEWER_MODE` (the owner does it);
  pausing the old reviewer; any drill that touches the VM; putting the
  made-up set on staging.
- Never: production; changing `PRODUCTION_REVIEWER_MODE`; "decide" mode;
  real students' writing; a VM address or name in the repository.

## Success criteria

- Stage 1: all ten decided as the table says, within an hour.
- Stage 2: Checkpoint A holds with real hosted answers; VM answers match
  CI's on at least 98% of questions; nothing waits over 24 hours.
- Stage 3: every drill ends with no wrong decision and no manual cleanup
  beyond the fix itself.
- Stage 4: the three gates above hold for all 7 days; the rest reported
  for the owner to judge.

## Out of scope (deferred)

- Production. A separate decision once these stages pass.
- "Decide" mode, auto-decisions and undo. A later spec.
- The `watch` workflow that opens issues when the line is stuck (T13).
  Stage 3 checks the same things by hand.
- Load beyond one class. Measured in Stage 2's throughput, not tested
  harder.

## Decided (the owner, Nov 28)

- The old reviewer is paused from the Teacher page during the tests.
- The 541 made-up sentences go on staging for a day or two, under sample
  students, and are cleared afterwards.
- Stage 4's teacher is the owner alone. (Changed Dec 2: a script, by
  the right outcomes, since nobody uses staging by hand; about 250 new
  held-back sentences. Changed Dec 3: kids at home, not a class: 40
  kids, any time over 7 days, one look-over a day at 8pm.)
- For #8: the hosted log line adds how many "[hidden]" marks the request
  had (a count, never words).
