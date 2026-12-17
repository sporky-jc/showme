# Plan: production readiness, so Scribbles decides by itself (sense stays off)

The owner (Dec 17): automate the review, since they have little time; sense
must **not** be on in production. This plan gathers what's left, in order.
It follows `tasks/stage4-summary.md` ("Go / no-go for production") and the
spec's Phase 3 (`tasks/scribbles-worker-spec.md` on PR #238: T15-T17).

## Size

Big: `.github/workflows` (production deploy), `backend/reviewer`, a new
setting and a screen (the Owner settings panel). Several pull requests, one
small change each.

## Where things stand

- Done: h184 ("stupid"/"dumb", #418); h107, h202, h116, the gap check, the
  line-test account; the "kill me" safety fix (#489).
- Dropped or paused: h108, soften, the shadow soften, h222/h223.
- Today Scribbles can only **suggest**: REVIEWER_MODE is "off" or
  "suggest" (`backend/reviewer/contract.ts:20`). Nothing applies its
  decisions. The spec's T15 (a decide switch) and T16 (auto-decisions)
  aren't built.
- Sense in production: its features are off (`FEATURES: ""` in
  `promote-production.yml`), but the deploy still passes the sense
  account's keys and a 500-Neuron tagger budget, and the Owner settings
  panel has a tagger switch.

## The steps

Claude builds under the standing permissions; anything that reaches
production lands only with **the owner's next promote**, and every switch
in production is the owner's.

### 1. Sense locked off in production, in code

- The tagger runs only when the `senseHighlights` feature is on. Today,
  without the sense keys it falls back to Scribbles' own account
  (`tagger/settings.ts:14-20`), so taking the keys away isn't enough
  (Audit A, 11). Production's budget goes to 0, and its comment no longer
  says to raise it.
- A step in `promote-production.yml` itself (not `reviewer-env.sh`, which
  a rollback runs from an older commit) refuses `senseHighlights` or
  `senseCoach` in production's `FEATURES`, with a test.
- Issue #467 (the weekly tagger measure) is staging only and doesn't block.

### 2. The last Stage 4 gates

- One class week on staging (`class-week.yml`), with nothing else on the
  worker: no line test, no live Score-the-decider run and no hand testing
  that week (listed in the run's notes).
- Its gates are reported twice: all rows, and only the rows no fix since
  Stage 4 touched (a 0 on fixed rows is partly by construction).
- Stage 4's item 6 no longer applies: the line test uses the test account
  by the owner's choice (#443).

### 3. Proof that measures the right reviewer (parked, Dec 17)

Parked by the owner: there are no real students for now, so a production
"suggest" week would have nothing to measure. It comes back when real
students are coming: their first week runs in "suggest", with this report
changed first.


- The shadow report compares teachers' decisions with **the line's**
  settled steps, not only the old reviewer's suggestions (today it reads
  only `ReviewSuggestion`, which only the old reviewer writes).
- Leaves out the class-week kids too (`classweek-*`), as well as test and
  sample accounts.

### 4. Production's own helpers and alarms (the owner's steps; Claude writes the how-to)

- **A production worker:** today the worker serves one backend, staging's.
  Either a second service on the VM with production's worker key, or a
  second VM. Kept apart from the class week's worker.
- **Production alerts:** a stalled worker, a spent big-helper allowance
  (worries waiting their hour) and the hourly limit, keyed on log fields
  the build adds.

### 5. The decide mode (T15, T16), off by default

Built and merged under the standing permissions **only because "decide" is
off by default and does nothing until switched on**. Every switch to
"decide" (6.2, 6.3) makes Scribbles less strict (a plain approval no longer
passes a teacher), so each is the owner's call. (A2, 21)

- **The line decides.** In "decide", the old reviewer stays off; the line
  and the watch run (`index.ts:85, 127` run them only in "suggest" today);
  the Teacher page's cards show the line's suggestions; `reviewer-env.sh`
  accepts "decide".
- **Only steps with no teacher field are applied** (a plain approve, a
  plain send-back with its tip). Every step that tells a teacher, a
  `teacher: "worry"` send-back or a `teacher: "review"` approve, waits for
  a teacher exactly as today, so it stays on the Teacher page's list. A
  test for each such line in `decide.ts`. (Audit A, 1)
- **Never for a paused family or a removed kid's stand-in sentence:** the
  same checks as the teacher route. (Audit A, 8)
- **Undo sticks:** an undo records that the version was undone where a
  version coming back into line can't clear it (the decision record's
  `undoneAt`, not the line's `decided`, which `enterLine` resets),
  `factsFor` passes `undone`, and the next step is a teacher card, never a
  second auto-decision. A test: undo, re-entry, then a step. (Audit A, 2;
  A2, 18)
- **Teachers can see and undo Scribbles' decisions:** `decidedBy:
  "scribbles"` on the sentence, in the same write as the decision; Recent
  decisions shows "Scribbles decided" with its own list for undo. (Audit
  A, 3)
- **A stop switch in the Owner settings panel**, stored in the database,
  read before each auto-decision. It can only stop or lower "decide",
  never turn it on, so stopping doesn't need a promote. (Audit A, 6)
- **The teachers' pause** stops auto-decisions in "decide"; "suggest"
  works as today. The panel shows in every mode except "off",
  including ones it doesn't know yet (A2, 20); its words say what the pause stops. (Audit A, 7, 17)
- **An hourly limit:** past it, auto-decisions pause in their own state,
  which only the owner clears, and a log line the alert keys on. (Audit
  A, 10)
- Screens change (the Owner panel, Recent decisions, the pause words):
  mockup and Audit B. QA Wolf on the PR (outside quiet hours).

### 6. The owner turns it on, one step at a time (T17)

1. *(Parked with step 3: no real students yet.)* **"suggest" on production** for a real class week. It needs steps 3
   and 4 (the right proof, a production worker), not step 5, so it can
   start while step 5 is built. The only real proof there is.
2. "decide" on **staging**, with made-up sentences through every path.
3. **"decide" on production.** The Owner panel's stop switch stops it at
   the next sentence; the REVIEWER_MODE variable changes only with a
   promote.

Each step: one short go/no-go note from Claude, with the numbers.

## Questions for the owner

- **Q1.** Lock sense off in code as in step 1 (recommended).
- **Q2.** The production worker: a second service on the same VM
  (cheaper; it must stay apart from class weeks) or a second VM?
- **Q3.** When is the next real class week, for step 6.1?
- **Q4.** Move `PRODUCTION_REVIEWER_MODE` to the "production" environment,
  behind its required reviewer, so only an approved change can set it
  (recommended)? Today any admin login can, and GitHub can't tell
  Claude's from the owner's.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Sense stays off in production | The tagger needs `senseHighlights`; the promote step and its test | |
| Every worry, and every step that tells a teacher, waits for a teacher, in every mode | A test per `decide.ts` teacher step; the class-week worry gate | |
| An undone decision is never decided again by Scribbles | Test | |
| Paused families and removed kids' sentences are never auto-decided | Tests | |
| "suggest" changes nothing a kid sees; teachers' decisions and the queue work as today | Tests; QA Wolf | |
| The teachers' pause is always on screen | Client test with every mode | |
| Production changes only by the owner (promote, the variable, the stop switch) | Policy; Q4 | |
| Every other test passes | `npm test` in `backend` and `client` | |

## Progress

- Step 1 built (Dec 17): the tagger needs `senseHighlights`; production's
  deploy passes no sense keys, a 0 budget, and refuses a sense feature
  (spaces taken out first), checked from staging's copy. Audit C (high):
  1 important (the workflow test ran the wrong text: fixed, the guard is
  matched on its own lines), 3 nits (spaces in FEATURES: fixed; stale
  comments: fixed; the Owner panel in production says "needs the
  Cloudflare keys" when sense is simply off: left for a later screen
  change, since the tagger can't run anyway).
  Claude Security "scan changes", low (standing permission): 0 findings,
  verified.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| A2 | fixes check | All 17 fixed or the owner's (Q4); 0 important; 4 nits (where the undo mark lives; a must-not-change row that contradicted step 5's screens; the pause shown in "off"; why step 5 may merge without the owner) | All 4 taken in. After 2 rounds, the rest is the owner's call |
| A1 | plan audit | 11 important (decide would have applied steps that tell a teacher, hiding worries; undo didn't stick; teachers couldn't see Scribbles' decisions; the proof compared the old reviewer, not the line; which reviewer decides, and the line only ran in suggest; switching off needed a promote; the pause vanished in a new mode; paused families and removed kids not skipped; no production worker; no production alarms or limit owner; removing the sense keys moved the tagger onto Scribbles' account), 6 nits (where the deploy check lives; step 1 lands only with a promote; the class week's held-out rows and a busy worker; who can set the variable; 6.1 can start earlier; the pause in suggest) | All taken into the steps above: only teacher-free steps applied; undo, skips, decidedBy and a list for undo; the shadow report reads the line; the line decides and runs in decide; a database stop switch; the pause in every mode; the owner's production worker and alerts; sense locked in code; the promote step; gates on untouched rows too; Q4; 6.1 moved earlier |

## The owner's OKs

- Start: "we don't want sense to be on production, so plan with that in
  mind" (Dec 17).
- Q1 (lock sense in code), Q2 (a second service on the same VM, kept
  apart from class weeks), Q4 (the production mode behind the
  environment's reviewer): "Yes recommended answers" (Dec 17). Q3 (the next
  real class week) is still open; it's needed only at step 6.1.
- Park step 3 and 6.1, and start decide mode (step 5): "we wont have real
  students writing sentences for now, product needs to be ready for
  automation", then "Yes, park step 3 and start decide mode" (Dec 17).
  Readiness without real students rests on the test sets and step 2's
  class week on staging. Step 5's own plan: `tasks/decide-mode-plan.md`.
