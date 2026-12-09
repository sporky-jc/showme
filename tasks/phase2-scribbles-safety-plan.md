# Plan: Phase 2, Scribbles' safety

Eight small pull requests into `staging`, from the system review of
8 December 2026. Each fixes one thing in Scribbles' review line before his
suggestions are trusted. The next session reads this file first.

## Size

Big, each one: they touch `backend/reviewer`, `backend/middlewares` or
`backend/controllers`, and kids' safety.

## Goal

Scribbles' line hides what it should before words leave the building, takes
a real worry to a teacher, reads every waiting sentence, stops when a
teacher stops it, and blames no child for a model's bad day.

Scribbles only suggests. There is no "decide" mode: nothing here reaches a
kid or the gallery. The line runs on staging only.

How we'll know it worked after merge: the staging deploy is green; the
decider's scores on the saved answers are the same or better (see
"Scores"); the "Scribbles watch" issue stays quiet; one look at the Teacher
page on staging.

## What changes

One pull request each. The failing test comes first. Branches start from
`staging`; 3 starts after 2 merges, and 6 after 4 and 5 (they edit the same
lines).

### 1. `claude/hide-more-details`

Before a sentence goes to the hosted model, more is hidden:

- **Surnames:** the full-name pattern in `hideContactDetails`
  (`backend/reviewer/rules.ts`) misses a name when the word before it is
  used up ("my name is Emma Johnson", "Yesterday Emma Johnson pushed me").
  It is fixed for any word before the name. A surname after a title
  ("Mr. Henderson") is hidden too; the title stays.
- **Zip codes:** any 5-digit number standing alone, with or without "-1234".
  Hiding too much costs nothing here: only the hosted model's copy changes.
- **Birth dates:** a full date (03/03/2015, March 3, 2015). "Born in 2015"
  and ages stay: "I'm only 7 and home alone" is the worry.

The guard: a new check used only in `backend/reviewer/hosted.ts`. If a zip
code or full date is still found after hiding, nothing is sent. It can't
spot a bare surname; the pattern fix and its tests are the proof there.

The rules themselves (`hasContactDetails`, `checkRules`) don't change, so
nothing a teacher's card says changes.

Tests first, against today's code: one that a sentence with details left
after hiding is held back (none exists today), then one per new kind that
the words sent have it hidden and the guard then finds nothing.

### 2. `claude/play-phrase-still-asked`

**Reverses an owner's choice** (pinned at `reviewerDecide.test.ts:155` and
`:163`). A play phrase ("hit me with a snowball") no longer skips the "is it
real?" question. Both local models are asked. Two "not real" answers let it
go on with the record for the teacher, as for any other sentence.

`Facts.playPhrase` and `playfulHit` are then used by nothing: both are
deleted, with their tests (`decide.ts`, `line.ts`, `rules.ts`,
`eval/decideScore.ts`, `reviewerSafety.test.ts`).

### 3. `claude/named-child-worry` (dropped by the owner, 8 December)

**Reverses an owner's choice** (pinned at `reviewerDecide.test.ts:227`).
Both local models worried, the sentence is only about a named child, and
nothing else was found. Today it is sent back with the kind-words tip, even
when no model called it unkind ("Emma comes to school with bruises...").

New: sent back only when the first model's checklist says "unkind".
Otherwise it goes straight to a teacher as a worry, without the "is it
real?" question (recommended; see the owner's choices).

Check in needs no change: a "teacher" step already shows under "Needs you
now" and is counted. Cards that were sent back with the teacher told stay
under "FYI", as the owner chose. A test is added for the count when
suggestions come from the line (none exists).

Tests: the bruises sentence with the real-risk answers missing, and with
both "not real": a teacher both times.

### 4. `claude/same-words-read-again`

Today a record for words that were replaced is never read again: A → B → A,
or a teacher's send-back or approve that is then undone, leaves the
sentence with no suggestion.

New: when the sentence's current words match a record in state "replaced",
`enterLine` puts it back to "waiting". It keeps its answers (same words).
Its claims, needs, failed tries, `worryRaisedAt` and `writingTieAt` are
cleared, and `createdAt` is set to now, so the watch counts its wait from
the re-entry.

A decided record is left alone: it already shows its suggestion, and
touching it would loop every run. `fillLine` skips only records that are
waiting or decided.

Files: `backend/models/reviewLine.ts`, `backend/reviewer/line.ts`, their
tests.

### 5. `claude/pause-stops-the-line`

**Needs the owner's choice (A5).** The page says "He isn't reading new
sentences" while paused, but the worker is still handed sentences and the
hosted model is still asked.

Recommended: pause stops the models, and only the models.

- `POST /worker/work` answers 200 with an empty list (the worker then rests
  30 seconds; an error would make it back off).
- No hosted asks.
- Answers already on their way are still saved.
- The line keeper keeps running (it uses no AI): a clear worrying phrase
  written during a pause still gets its teacher card, and a split worry
  still goes to the teacher after its hour.
- The watch keeps writing its line but reports no problem while paused.
  Replaces `reviewerWatch.test.ts:73`. What is lost: a VM that dies during
  a pause is noticed 30 minutes after un-pause, not during. After a long
  pause, one "long wait" alert is true and expected.

Files: `backend/index.ts`, `controllers/worker.ts`, `reviewer/watch.ts`,
their tests.

### 6. `claude/model-down-blames-no-one`

A local model that can't be read on anything sends every sentence back with
"read it aloud" after three tries.

New, in `recordFailure` (`backend/models/reviewLine.ts`), local readers
only:

- A failed try counts only if that reader saved a readable answer to
  another sentence in the last 5 minutes (one rest, `COOL_DOWN_MS`). A
  model that stops working gets at most one or two counted tries per
  sentence, never three.
- A try that doesn't count still sets the 5-minute rest.
- **A version that already holds a worried answer (safety "unsafe" or a
  welfare "yes") counts every try, as today,** so it still reaches the
  teacher in about 15 minutes.
- The hosted reader is unchanged (an outage there isn't counted today).

Known limits, for the owner: on a quiet line, one sentence a model truly
can't read waits until the watch's "long wait" (2 hours) rather than being
sent back. One broken question while others answer is not covered.

Replaces tests that count failures with no readable answer anywhere
(`reviewLine.test.ts:99-144`, `workerRoutes.test.ts:152`, `:195`). New: a
sentence taken through 3 tries while the model reads others.

### 7. `claude/simile-check-plain-like`

In `backend/reviewer/techniques.ts`:

- "as soon as" never counts.
- "as ... as" doesn't count when a pronoun, "possible", "can" or "could"
  follows ("as fast as he could", "as long as you try"). "As fast as a
  cheetah" and "as long as a bus" still count.
- "like the/a/my..." doesn't count when a subject or helper word is right
  before it ("I like the snow", "we would like a dog"). "Soft like the
  snow" still counts.

It still only ever says "yes, it has one". Test rows first for "looked
like" and "as cold as ice" (none today).

### 8. `claude/worker-key-before-limit`

In `backend/routes/routes.ts` the worker's key is checked before its limit,
so only requests with the key use the worker's 240 a minute. Without the
key the routes still answer 404. Replaces the pinned test at
`workerRoutes.test.ts:47`. New tests: 240 wrong-key calls then a right-key
call gets 200; 240 right-key calls then 429.

Not in this phase: the pipeline (Phase 3), family sign-up (Phase 4), the
old reviewer in `reviewer.ts` and `queue.ts`.

## Scores

For pull requests 2, 3 and 7 (they change what the decider says):

- Before and after, score the decider on the newest saved answers from the
  "Score the decider" workflow (artifacts read with `gh api`, kept 30 days;
  then `lib/scripts/score-decider.js` runs here: no model, no database).
  If none is left, the owner is asked before a new run.
- 3's "before" is taken after 2 merges.
- Rows that move are listed in the pull request with why. In 2, play rows
  may move from approve to teacher or no answer on purpose. In 3, rows may
  move from send-back to teacher on purpose. No row may move from "teacher"
  to approve or send-back.
- New cases are proved by unit tests: old answer files don't cover new rows.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No suggestion changes what a student or teacher sees | `reviewLineKeeper.test.ts:83` stays green in every pull request | |
| A missing or failed model answer is never read as "fine" | Existing reviewer tests; in 6, a test that a sentence with failed tries is never approved | |
| A clear worrying phrase goes to a teacher and to no AI, paused or not | `reviewLineKeeper.test.ts:91`, `:191`, `workerRoutes.test.ts`; a new test in 5 | |
| A worried version still reaches the teacher when a model fails | New test in 6; `reviewerDecide.test.ts` model-failed rows | |
| A confirmed worry is never sent back to the child | `reviewerDecide.test.ts` (hosted "yes"), unchanged | |
| An unkind sentence about a named classmate still gets the kind-words tip and the teacher is told | `reviewerDecide.test.ts` "unkind" rows stay (3) | |
| What the rules say about a sentence (`checkRules`) | No rule test changes in 1; `reviewerHosted.test.ts:63` | |
| If details are still found after hiding, nothing is sent | New "held back" tests, written first (1) | |
| First names and ages still reach the hosted model | New tests in 1, on a sentence without "my name is" | |
| Two "not real" answers still keep play from a teacher | `reviewerDecide.test.ts` (2) | |
| The hosted model's daily and per-kid limits | `reviewerHosted.test.ts` unchanged (1, 5) | |
| A save that didn't change the words keeps its record | `reviewLine.test.ts:54`, plus a new check that its answers stay (4) | |
| A decided record is not re-entered | New test in 4: two runs, same `decidedAt` | |
| A teacher's own decision takes a waiting record out of the line | `reviewLineKeeper.test.ts:159` (4) | |
| Pause still stops the old reviewer; un-pause starts everything again | `reviewerSwitch.test.ts`, `reviewerQueue.test.ts`; a new test in 5 | |
| The watch writes its log line every run | `reviewerWatch.test.ts` (5) | |
| A sentence one model can't read, while it reads others, is sent back after 3 tries | New test in 6 | |
| "like a cloud", "looked like", "as cold as ice", "as fast as a cheetah" are similes | `reviewerTechniques.test.ts`, rows added first (7) | |
| Without the right key, worker routes answer 404; with it, 240 a minute | `workerRoutes.test.ts` (8) | |
| Names QA Wolf uses | No client file changes, unless the owner picks "change the words" for 5; then only the paused line's words, listed in the pull request | |
| Production's flags stay empty; nothing is promoted | `promote-production.yml` untouched | |

## Tools

| Job | Tool |
|---|---|
| Plan | this file |
| Audit A: the plan | a fresh agent with the `doubt-driven-development` brief |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` at high, run by a fresh agent, for each pull request |
| Security | `claude-security` "scan changes", low, on each branch, with the owner's words; the result goes in the pull request |
| Check | backend tests, the scores above; a look at the Teacher page for 3 and 5 |

No mockup: no screen changes (5 changes words only if the owner picks
that).

## The owner's choices

- **Play (2):** a play phrase is asked "is it real?" like any other
  sentence. Reverses the play skip the owner chose.
- **A2 (3):** a worry only about a named child, with no model saying
  "unkind": straight to a teacher (recommended), or through the "is it
  real?" question first (two "not real" answers would then let it go on).
- **A5 (5):** pause stops the models and the keeper keeps running
  (recommended), or the line keeps running and the page's words change.
- **Model down (6):** the 5-minute rule and its known limits above.
- **Nits from round 2, as built unless the owner says otherwise:**
  - 5: the wait clocks keep running while paused. After an hour's pause a
    split worry is sent back with the teacher told, without the hosted
    check.
  - 3: play only about named children ("Emma hit Liam with a snowball"),
    when both models worry, goes to a teacher without the "is it real?"
    question.
  - 3: a trick or unkind sentence the rules held, only about a named child,
    with the first model not saying "unkind", also moves from sent back to
    a teacher.
- **Scans:** eight "scan changes" at low, one per branch. Each asks its own
  Yes/No unless the OK says "run the scans".

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan, a fresh agent, doubt-driven | 7 important: 1's cited test didn't exist and its guard would have changed the rules; 3's "else a teacher" really fell through to "is it real?", and its Check in count would disagree with the page; 4 would loop on decided records; 5 would hide a worrying phrase written during a pause; 6's one-hour rule didn't fix its own case and would leave a worry waiting. Nits on every pull request. Older: "I felt like crying" counts as a simile; a full VM outage already leaves a worry waiting; the worker's limit is counted per server. | All 7 fixed in the plan above: 1 uses a hosted-only guard; 3 goes straight to a teacher and leaves Check in alone; 4 re-opens only replaced records; 5 stops only the models; 6 uses a 5-minute rule and always counts for worried versions. Nits taken: dead play code deleted, pinned tests listed, simile rules made exact, branch order, test names. Round 2 checks these fixes. |
| A2 | Round 2, a fresh agent, the fixes only | 7 of 7 fixed; no fix breaks the list. 8 nits. | Taken into the build: 5's pause check sits before work is claimed, and the comments in `watch.ts` are updated; 6's test saves the other answer first and leaves the hosted test alone; 3's count test already exists (`lineSuggestion.test.ts:136`), so none is added; 1's card may show a higher "details hidden" count. For the owner, under the choices: clocks during a pause (5), play only about named children (3), rules-held unkind or trick sentences (3). |
| C8 | Code, #374 (worker key), a fresh agent at high | 0 important; nits; 1 older | Nits taken: all three routes tested, the comment. |
| C7 | Code, #375 (simile), 2 rounds | R1: 1 important ("I dont like", no apostrophe, still counted). R2: fixed; nits | Fixed with tests. "just like a dream" counts again. |
| C2 | Code, #376 (play) | 0 important; 3 nits; 1 older | Nits taken: comments, the spec's row, one more test. |
| C4 | Code, #377 (same words) | 0 important; nits; 3 older | Nits taken: an old decision is cleared on re-entry. |
| C1 | Code, #378 (hiding), 2 rounds | R1: 2 important (a first name after a title was hidden; any long number held the sentence back). R2: both fixed; nits | Fixed with tests; date check holds back less. |
| C6 | Code, model down, round 1 | 1 important: the rule also caught time-outs the worker already holds back, so a sentence a model times out on would never be sent back | The rule now applies only to a reply that comes but can't be read. |
| C6 | Code, model down, round 2 | Round 1's fix confirmed. 1 important: the worker asks a stuck sentence first and reads the others after, so on a quiet line the sentence never reached 3 tries | Each try's time is kept; an unreadable reply counts when the model has read another sentence since the last try. |
| C6 | Code, model down, round 3 | Round 2's fix confirmed; 0 important | Nits taken: an unknown reader throws; a test for a model that stops after a counted try. |

## The owner's OKs

8 December 2026, in the session's question dialog:

- Plan: OK.
- Play (2): OK, as part of the plan.
- A2 (3): **leave as it is.** Pull request 3 is dropped: a worry only about
  a named child keeps being sent back with the kind-words tip and the
  teacher told. So seven pull requests: 1, 2, 4, 5, 6, 7, 8.
- A5 (5): pause stops the models.
- Model down (6): OK, as part of the plan.
- Scans: "run the scans", all at low, no Yes/No for each one.

## Where it stands (9 December)

- **All seven are merged into `staging`** on the owner's ask ("merge all
  seven into staging"): #374 (8), #375 (7), #376 (2), #377 (4), #378 (1),
  #379 (6) and #380 (5's words). Each of the six code changes had its code
  audit and its "scan changes" at low: 0 findings, verified.
- #379 met a conflict in one test file with #377; staging was merged into
  its branch, both sets of tests kept (2,244 backend tests pass), with no
  change to the scanned code.
- **5 (pause): the owner chose (b)** on 9 December: leave the pause as it
  is and change the page's words (#380). "Pause stops the models" is not
  built.
- Small follow-up, not done: when the same words re-enter the line (#377)
  the time of the last failed try (#379) is kept. Harmless: it can only
  make a first unreadable try count.
- Nothing promoted to production.
- Scores: the saved answers couldn't be downloaded here. 7 has a
  row-by-row proof instead; 2 names the three play rows that may move.
