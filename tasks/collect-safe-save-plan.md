# Plan: collect-answers saves safely, after every answer, and says when Ollama can't be read

Copy of `tasks/plan-template.md` (see `.claude/playbook.md`). Built on
sporky-jc/showme#492's branch (`claude/collect-known-digest`). The PR
opens only after #492 merges: changing `collect-answers.ts` starts a
5.5-hour Score-the-decider run, and #492's own run must finish first.
Then staging is merged into this branch, and the hand checks run against
staging's answer-file reader (#498, #500).

Four changes in one PR, on purpose (parts 1, 2, 3 and 5; part 4 was
dropped): each PR that changes `collect-answers.ts`, `collect.ts` or
`score-decider.yml` costs one 5.5-hour run, so they share one. Part 5
keeps saved answers from being thrown away by the job's own limit. Parts 1 and 3 are about not losing answers (safe saves matter more
once a job saves hundreds of times instead of 2 to 4); part 2 makes a
stop at the start plain.

## Size

Big, because part 3 changes `backend/reviewer/eval/collect.ts`
(`backend/reviewer`) and part 5 changes `.github/workflows/score-decider.yml`. Parts 1 and 2 alone were Normal (`backend/scripts`),
and were planned, OK'd, built and audited at that size. So this PR gets a
second Audit A (part 3), Audit C at high on the whole change, and the
low-effort "scan changes" with the owner's words. Nothing kids see: the
made-up set only, never the live reviewer.

## Goal

1. **Safe saves.** `collect-answers.ts` saves the answer file after each
   pass (each kind of question, 2 to 4 saves a job) with `writeFileSync`,
   straight over the last save. The job's step has a 320-minute limit. If
   the limit stops it partway through a write, the file is cut, and the
   "Keep the answers" step still uploads it. Since sporky-jc/showme#498,
   the score job then warns that the file is broken and counts every one
   of its sentences as not answered. The chance is small (a write takes a
   few milliseconds), but the cost is a whole part's answers. After this
   change, each save goes to a side file (`<file>.tmp`) and is then
   renamed over the answer file. A rename is all or nothing, so the answer
   file is always the last whole save.
2. **A plain message when Ollama's model list can't be read.** Today, if
   `fetch(.../api/tags)` fails (Ollama not up), answers with an error page,
   or sends something that isn't JSON, the script dies with a stack trace.
   After this change, it prints one plain line and exits 1, having asked
   nothing:
   `Could not read Ollama's model list at <origin> (<why>). Nothing was asked.`
   - `<origin>` is the URL's origin only (no user name or password), cut
     and quoted like #492's messages, so it can't start a log line.
   - `<why>` is fixed words: `no answer (<code>)` with the quoted
     `cause.code` (such as ECONNREFUSED), `it answered <status>`, `the
     answer was cut off`, `the answer isn't JSON`, or `it isn't a model
     list`. It never prints the
     server's text or a parse error (the rule in `answerFile.ts`).
   - The body is read in its own try, so a body cut halfway gives the
     line too (`the answer was cut off`).
   - Two more lines stop before anything is sent: `LOCAL_AI_URL isn't a
     web address` (not http or https), and `LOCAL_AI_URL has a user name
     or password in it, which can't be sent` (fetch won't send one).
   - "A model list" is an object whose `models` is missing or an array of
     objects. `null`, `[]`, `5`, `{"models":"x"}` and `{"models":[null]}`
     all get `it isn't a model list` (today some crash and some say "no
     model called").

3. **Save after every answer.** `collectAnswers` calls `onPassDone` once
   after each pass (each kind of question). A job stopped by its
   320-minute limit in the middle of a pass loses every answer of that
   pass so far: for the second voter's checklist pass, at about 23
   seconds an answer, that can be hours. After this change, the callback
   is `onAnswer`, called after each answer a model was asked (not after a
   sentence a pass skips on purpose: `realRisk` only where the welfare
   answer was "yes", `teasing` only where the sentence names someone).
   - A stopped job then loses at most the one answer it was waiting on.
   - A sentence a pass hadn't reached yet has no field for that pass,
     which the score already reads as "not answered" (`answered()` in
     `decideScore.ts` gives `undefined`, and the decider waits to ask
     again: the same as a pass the job never reached today). So the
     score's rules don't change.
   - Each save is up to about 200 KB (the first voter's whole file; a
     second-voter part is about 95 KB) and takes about a millisecond.
     The first voter's job saves about 1,300 times, the others 530 to
     700; each answer takes 5 to 23 seconds. The cost doesn't matter.
   - A stopped job still ends red (its step hits the time limit). That
     red job is the sign a job was stopped: a part can stop where every
     sentence it hadn't reached is one the decider settles without it, so
     the report's "every reader answered" line can still pass.

5. **The job's own limit can't come first.** In `score-decider.yml` the
   collect job has 330 minutes and the "Collect answers" step 320, so the
   step stops first and "Keep the answers" (`if: !cancelled()`) uploads
   what was saved. That holds only while the steps before it take under
   about 10 minutes. Today they take about 1.3 minutes (#492's run), but
   two have no limit that fits: "Download the model" may take up to about
   2 hours (`--retry 3 --max-time 1800`), and "Start Ollama"'s `curl` has
   no time limit at all. If they run long, the job's limit stops "Collect
   answers" instead. A job stopped by its own limit is most likely
   treated as cancelled (GitHub's docs couldn't be read from this
   session; every cancelled run in this repo's history skipped "Keep the
   answers"), so every saved answer would be lost.
   - Not shortened: "Collect answers" keeps 320 minutes. The second
     voter's parts need most of it.
   - The job goes to 360 minutes, GitHub's ceiling for its own runners.
   - Every step before "Collect answers" gets its own `timeout-minutes`:
     checkout 3, Node 3, `npm ci` 5, build 3, "Start Ollama" 4 (each
     `curl` there gets `--max-time 3`), "Download the model" 15 (`curl
     --max-time 420 --retry-max-time 840`). Today they take 2 s, 1 to 3 s,
     7 s, 2 s, about 40 s and about 25 s. Each try has 7 minutes, so two
     fit in the step (curl retries a timeout); `--retry-max-time` only
     stops a new try from starting, it doesn't cut one that is running.
     Quick failures still get all three retries.
   - "Start Ollama" tries 25 times, not 30, 3 seconds each, so its worst
     case (image pull plus 25 × 5 s = 125 s) ends with "Ollama didn't
     start" before its 4 minutes unless the pull takes over about 2
     minutes (today the whole step takes 34 to 48 s).
   - The budget is fully used, on purpose: a stalled cache or a download
     over 15 minutes now fails the job at the start (nothing asked, cheap
     to run again) instead of costing a part's answers hours later.
   - The smaller way, `if: always()` on "Keep the answers", isn't taken:
     whether it runs after a job's own limit can't be checked from here,
     it would also upload partial files from runs cancelled by a newer
     push, and it changes an `if:` this plan keeps.
   - "Keep the answers" gets 3 minutes (it takes 1 to 2 s).
   - So: 33 + 320 + 3 = 356 of 360 minutes, leaving 4 for GitHub's own
     set-up and clean-up steps (a few seconds each). A download slower
     than 15 minutes now ends the job red at the start, with nothing
     asked, instead of costing a part's answers hours later.
   - The two comments that say how it works are brought up to date ("the
     questions it finished" becomes "every answer it finished").
   - A test reads the collect job only (from `  collect:` to the next
     job) and checks: every step has exactly one whole-number
     `timeout-minutes`; all of them plus 4 fit in the job's limit, which
     is at most 360; "Collect answers" has 320; "Keep the answers" comes
     right after it with `if: ${{ !cancelled() }}`. It doesn't match the
     artifact action's version (Dependabot's #293 changes it).
   - The new `timeout-minutes` on "Keep the answers" goes after `name:`,
     away from the `uses:` line #293 changes, so the two merge cleanly.

How we'll know it worked: opening the PR starts a Score-the-decider run
(the workflow's own path filter). It must end with four answer files, a
report like #492's, and no `.tmp` file in any artifact.

## What changes

- `backend/scripts/collect-answers.ts`: `save` writes `<file>.tmp`, then
  `renameSync` over the answer file (same folder, so the rename is all or
  nothing; two lines, no new module). Uses `readTags` and stops with
  exit 1 on `{ stop }`.
- `backend/scripts/modelVersion.ts`: `readTags(url, get = fetch)` returns
  `Tags` or `{ stop }`, as above.
- `backend/tests/modelVersion.test.ts`: `readTags` tests first, with a
  fake `get`.
- `backend/reviewer/eval/collect.ts`: `onPassDone` becomes `onAnswer`,
  called right after each answer is recorded (after its `ms` too), with
  every entry so far. Its comment says why. The live reviewer doesn't use
  this file.
- `backend/scripts/collect-answers.ts`: `onAnswer: save`, and its comment
  says "after each answer".
- `backend/tests/reviewerCollect.test.ts`: tests first. A save after each
  asked answer, none after a skipped one, and an entry a pass hasn't
  reached has no field for it. Each save is copied to text when it's
  made, so a later answer can't show up in an earlier save.
- `.github/workflows/score-decider.yml` (part 5): the collect job's and
  its steps' time limits, the two `curl` limits, two comments.
- `backend/tests/collectTimeLimits.test.ts` (new, part 5): the sum above,
  test first.
- `backend/tests/reviewerDecideScore.test.ts`: one test that a missing
  answer and a "timeout" score the same (`realRisk`, `teasing`,
  `checklist`), so a later change can't quietly score a stopped job's
  file differently.
- `.gitignore` (the repo's one ignore file): `/backend/answers-*.json`
  and `/backend/answers-*.json.tmp`, so a hand run's files aren't
  committed by mistake. Anchored to `backend/`, so a fixture with that
  name elsewhere is still tracked. Also `/backend/answers/`, where a run's
  files are downloaded to score or soften by hand.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The answer file's name, place and contents (reader, model, digest, set, answers), so the upload step and score-decider.ts read it as now | The `save` call's JSON is untouched in the diff; a hand run with a fake Ollama gives a file that staging's score-decider reads | ✅ diff; hand run: keys reader, model, digest, set, answers (530 rows). Read by staging's score-decider after staging was merged in: it lists the reader's version and every answer, with no warning |
| A timed-out job keeps every answer it finished (now each one, not each pass) | reviewerCollect test: each save, copied when made, holds the answer just asked and its `ms`, and nothing for rows not reached | ✅ 8 saves for 8 asked answers |
| A stopped job's file is whole and readable | Hand run with the fake Ollama, `kill -9` partway through a pass: staging's `readAnswerFile` takes the file, it holds the answers asked so far, and a leftover `.tmp` fails the readers' pattern | ✅ killed after 20 answers: a whole file, read by staging's reader, no `.tmp` left |
| A missing answer scores the same as a "timeout" | The new reviewerDecideScore test | ✅ |
| The answers themselves: what is asked, in what order, how each is read, and `ms` | All other reviewerCollect tests pass unchanged; the loop's asking code is unchanged in the diff | ✅ |
| A sentence a pass skips on purpose (`realRisk`, `teasing`) still has no answer for it, and gets no save | reviewerCollect test | ✅ |
| How the score reads a missing answer, and the report for a whole run | `decideScore.ts` unchanged in the diff; decideScore tests pass; the PR's own run gives a report like #492's | ✅ unchanged, tests pass; run 49897546032's report matches #492's: all three versions listed, every reader answered every sentence, Checkpoint A all ✅ |
| The live reviewer | `collect.ts` is used only by `collect-answers.ts` and tests: checked with grep | ✅ |
| The side file is never uploaded | The upload step names the exact file (`answers-<reader>-<part>.json`), not a pattern: read in the workflow; no workflow change | ✅ |
| The side file is never read as answers | Its name fails the readers' pattern `^answers-<reader>(-\d+)?\.json$` (score-decider.ts, ask-hosted-soften.ts): checked by hand | ✅ `answers-safety-1.json.tmp` fails it |
| A whole save leaves no `.tmp` file and replaces the old answer file | Hand run with a fake Ollama: one file after, no `.tmp` | ✅ an old file was replaced; only `answers-safety-1.json` left |
| #492's version check: nothing asked without a 64-character version | modelVersion tests all pass unchanged | ✅ 12 old tests unchanged and passing |
| The settings, PART and version stop messages and exit codes | Unchanged in the diff | ✅ |
| The tag lookup still comes after the settings and PART checks and before the first question | Read in the diff | ✅ |
| The Ollama URL is read with trailing slashes removed, as now | readTags test with `http://x:11434/` | ✅ |
| Nothing is asked when the model list can't be read | Hand run with Ollama down: exit 1, the plain line, no answer file | ✅ down, 404, HTML and `null`: each exit 1, one line, no file |
| Messages stay plain, short words (house rule) | Read in review | ✅ Audit C |
| No client change; in `backend/reviewer` only `eval/collect.ts`; in the workflows only `score-decider.yml`'s collect job | `git diff --stat` and the workflow diff | ✅ every hunk is above the score job |
| "Collect answers" still has 320 minutes, and "Keep the answers" still runs after it stops at its limit (`if: !cancelled()` unchanged) | The new test; the diff | ✅ |
| A normal run's steps do the same work (same commands, same order, same model download) | The diff: only limits (step limits, the two `curl` limits, 25 tries) and comments change | ✅ |
| "Keep the answers" comes right after "Collect answers" | The new test | ✅ |
| "Start Ollama" still fails with its own message when Ollama never answers | Read in the diff: the loop still ends in "Ollama didn't start", within the step's limit | ✅ 25 × (3 + 2) s = 125 s plus the image pull (under 48 s today), under 240 s |
| The new test guards the sum | Raising one limit for a moment turns it red | ✅ download 15→16 turned the sum test red; taking Build's limit off turned two red; file restored |
| The score job, the inputs, the matrix, the triggers, `runs-on`, `concurrency` and `permissions` | Unchanged in the diff | ✅ |
| The workflow still parses, and the checkout test and the defaults test still pass | YAML parse; the full backend suite | ✅ parses; 3148 tests pass |
| The PR's own run: every step well under its new limit | The run's step times, read after it ends | ✅ Run 49897546032 (second try, Dec 17; the first stopped at a Docker Hub limit): all 5 jobs passed. Longest "Collect answers" 4 h 26 min of 320 min; longest job 4 h 27 min of 360. Start Ollama under 1 min of 4; download under 1 min of 15; every other step under 1 min. Each upload held 1 file (no `.tmp`). |

## Tools

| Job | Tool |
|---|---|
| defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 0 / 8 / 2 | All 8 nits taken: inline save (no new module), the bundle's reason written, model-list shape checked, fixed `<why>` words, origin only, more must-not-change rows plus `.gitignore`, the PR's own run is the check, staging merged in after #492. Both older ones are below. |
| 2 | Audit A (part 3) | 0 / 5 / 1 | All 5 nits taken: true sizes and counts; snapshots copied when made, with the answer and `ms` checked; a test that missing scores as "timeout"; the stopped job's red result named as the sign; a `kill -9` hand run. Older: below. |
| 1 | Audit C (code, medium) | 0 / 4 / 0 | All 4 taken: the ignore lines anchored to `/backend/` and the plan fixed to name the root `.gitignore`; a URL with a user name or password stops with its own line (fetch won't send it); a model list's names must be text; tests for `not a url`, `ftp://` and both new cases. |
| 1 | Audit C (high, whole PR) | 1 / 4 / 1 | Important: the missing-vs-timeout test didn't reach `realRisk` or `teasing`. Fixed: it compares `factsOfRows` too, the first voter says "real" on #3, and a sentence names someone. Both slips (a timeout read as "real", or as "no teasing") now fail it: checked by making each slip for a moment. Nits: the plan's `<why>` list brought up to date; `/backend/answers/` ignored; the workflow comment "the questions it finished" left for the next workflow PR. Not taken (owner's call): moving `save` into a tested function (the hand runs cover it). Older: no time limit on the `/api/tags` request (below). |
| 3 | Audit A (part 4) | 0 / 5 / 2 | Part 4 dropped by the owner after this audit. Before that: the reason corrected (fetch already stops after about 5 minutes; this makes it 30 seconds and clearer); `signal.aborted` checked first in both catches; the words come from the limit; more must-not-change rows, with a hand run on the real fetch; "four changes" wording. Older (both workflow, below): the job's 330-minute limit can come before the step's 320 when setup is slow, and the "Start Ollama" curl has no time limit. |
| 4 | Audit A (part 5) | 0 / 8 / 1 | All 8 taken: the test checks every step of the collect job, the order and the `if:`, and is proven to go red; `--retry-max-time 840` and the one-retry note; 25 tries in "Start Ollama"; the smaller way (`always()`) written down; the new line placed away from #293's; more must-not-change rows; Size names the workflow; the fully used budget said. Older: below. |
| 2 | Audit C (high, part 5) | 0 / 3 / 0 | All 3 taken: each download try 7 minutes (`--retry-max-time` doesn't cut a running try, so 10 left no room for a second); "Start Ollama" tries 3 seconds each; clearer comments, with no number the test doesn't check. Its mutations (limits raised or moved, a step added, the `if:` changed) all turned the test red; a real merge with Dependabot's #293 was clean. |

## The owner's OKs

- Plan (parts 1 and 2): Dec 16, 2026, in the chat ("OK the plan").
- Plan (part 3): Dec 16, 2026, in the chat ("OK plan and scan").
- Plan (part 5): Dec 16, 2026, in the chat ("OK both and stop run"; the run had already ended).
- Scan (part 5, `.github/workflows`): the cost accepted in the chat (Dec 17, 2026, "Scan, accept cost"). Low "scan changes" of the whole PR against `origin/staging` (commit `2b228bd`, 10 files, 608 lines): 0 findings, verified.
- Part 4 (a 30-second limit on the model-list request): planned and audited, then dropped by the owner (Dec 16, 2026, "Drop part 4"): fetch already gives up after about 5 minutes with a plain line.
- Scan: asked for in the chat ("OK plan and scan"); the cost confirmed in the scan's own question ("Yes"). Low "scan changes" against `origin/claude/collect-known-digest` (commit `869a1fb`, 8 files, 437 lines): 0 findings, verified.
- Mockup: none (no screen changes)

## Not in this PR

- The soften check's last part can leave out rows silently where a
  voter's `realRisk` answer is missing or failed (`softenParts` reads
  `reaches`, and `missingAnswers` never checks `realRisk`). Older, from
  Audit A on part 3; part 3 doesn't make it worse.
- A shorter limit on the `/api/tags` request (part 4, dropped): fetch
  already gives up after about 5 minutes with a plain line; only a server
  that trickles a byte every few minutes has no limit.
- A push to a PR while its Score-the-decider run is going cancels the run
  (`cancel-in-progress`), and a cancelled job uploads nothing, so every
  saved answer is lost (older, from Audit A on part 5). A later fix could
  add a separate upload with `always()` for partial files, kept apart
  from the scored path.
- Dependabot's sporky-jc/showme#292 and #293 change this workflow's
  artifact steps, so each time staging moves they start a new 5.5-hour
  run and cancel the last (seen in today's runs). Not this PR's to fix;
  one of them may need to be merged again after this one.
- The workflow's path filter misses `backend/scripts/modelVersion.ts`
  (older; a workflow change, Big).
- Soften parts from different days may use different runs (item 5, left
  unless the owner wants it).
