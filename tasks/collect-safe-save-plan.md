# Plan: collect-answers saves safely, after every answer, and says when Ollama can't be read

Copy of `tasks/plan-template.md` (see `.claude/playbook.md`). Built on
sporky-jc/showme#492's branch (`claude/collect-known-digest`). The PR
opens only after #492 merges: changing `collect-answers.ts` starts a
5.5-hour Score-the-decider run, and #492's own run must finish first.
Then staging is merged into this branch, and the hand checks run against
staging's answer-file reader (#498, #500).

Four changes in one PR, on purpose: each PR that changes
`collect-answers.ts` or `collect.ts` costs one 5.5-hour run, so they share
one. Parts 1 and 3 are about not losing answers (safe saves matter more
once a job saves hundreds of times instead of 2 to 4); parts 2 and 4 make
a stop at the start quick and plain.

## Size

Big, because part 3 changes `backend/reviewer/eval/collect.ts`
(`backend/reviewer`). Parts 1 and 2 alone were Normal (`backend/scripts`),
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

4. **A shorter time limit on the model-list request.** `readTags` asks
   Ollama's `/api/tags` with no limit of its own. Node's fetch already
   gives up after about 5 minutes (measured by Audit A on Node 22 and 24):
   no headers gives `no answer ("UND_ERR_HEADERS_TIMEOUT")`, and a stall
   after the headers gives `the answer was cut off`. A server that sends a
   byte every few minutes has no limit at all. So this part turns about 5
   minutes into 30 seconds, puts a ceiling on that rare case, and gives
   clearer words. It does not save a 5.5-hour red job (Audit C's older
   note said so; that was wrong).
   - `readTags` makes the signal itself (`AbortSignal.timeout(limit)`) and
     passes it to `get`; it covers the headers and the body (measured).
   - In both catches it checks `signal.aborted` first, so a timeout
     says `no answer in <n> seconds` (`<n>` is the limit in whole
     seconds, 30 by default; never the error's own `code`, which is a
     number). Only then `cause.code` (such as ECONNREFUSED) or "cut off".
   - 30 seconds is far more than it needs: the list is a few KB, and the
     "Start Ollama" step has already had an answer from `/api/version`.
     The model's download comes before this and isn't timed by it.
   - The questions themselves keep their own 120-second limit
     (`collect.ts`), unchanged.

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
  fake `get`. Part 4: a fake `get` that never answers until the signal
  ends it, both before the headers and while the body is read, with the
  limit made short for the test (an optional third argument in
  milliseconds, 30 seconds by default). A refused connection and a cut
  body that come before the limit still give their own words.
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
| The answer file's name, place and contents (reader, model, digest, set, answers), so the upload step and score-decider.ts read it as now | The `save` call's JSON is untouched in the diff; a hand run with a fake Ollama gives a file that staging's score-decider reads | ✅ diff; hand run: keys reader, model, digest, set, answers (530 rows). Read by staging's score-decider: after staging is merged in |
| A timed-out job keeps every answer it finished (now each one, not each pass) | reviewerCollect test: each save, copied when made, holds the answer just asked and its `ms`, and nothing for rows not reached | ✅ 8 saves for 8 asked answers |
| A stopped job's file is whole and readable | Hand run with the fake Ollama, `kill -9` partway through a pass: staging's `readAnswerFile` takes the file, it holds the answers asked so far, and a leftover `.tmp` fails the readers' pattern | ✅ killed after 20 answers: a whole file, read by staging's reader, no `.tmp` left |
| A missing answer scores the same as a "timeout" | The new reviewerDecideScore test | ✅ |
| The answers themselves: what is asked, in what order, how each is read, and `ms` | All other reviewerCollect tests pass unchanged; the loop's asking code is unchanged in the diff | ✅ |
| A sentence a pass skips on purpose (`realRisk`, `teasing`) still has no answer for it, and gets no save | reviewerCollect test | ✅ |
| How the score reads a missing answer, and the report for a whole run | `decideScore.ts` unchanged in the diff; decideScore tests pass; the PR's own run gives a report like #492's | ✅ unchanged, tests pass; the run is after the PR opens |
| The live reviewer | `collect.ts` is used only by `collect-answers.ts` and tests: checked with grep | ✅ |
| The side file is never uploaded | The upload step names the exact file (`answers-<reader>-<part>.json`), not a pattern: read in the workflow; no workflow change | ✅ |
| The side file is never read as answers | Its name fails the readers' pattern `^answers-<reader>(-\d+)?\.json$` (score-decider.ts, ask-hosted-soften.ts): checked by hand | ✅ `answers-safety-1.json.tmp` fails it |
| A whole save leaves no `.tmp` file and replaces the old answer file | Hand run with a fake Ollama: one file after, no `.tmp` | ✅ an old file was replaced; only `answers-safety-1.json` left |
| #492's version check: nothing asked without a 64-character version | modelVersion tests all pass unchanged | ✅ 12 old tests unchanged and passing |
| The settings, PART and version stop messages and exit codes | Unchanged in the diff | ✅ |
| The tag lookup still comes after the settings and PART checks and before the first question | Read in the diff | ✅ |
| The Ollama URL is read with trailing slashes removed, as now | readTags test with `http://x:11434/` | ✅ |
| A model list that answers in time is read as before | All other readTags tests pass unchanged, with the signal passed | |
| A refused connection or a cut body before the limit keeps its own words | readTags tests with the signal not yet ended | |
| The real fetch honors the limit, before the headers and in the body | Hand run with the built script against a local server that never answers, and one that stalls after the headers, with a short limit | |
| No new wait in a normal run | The limit is only a ceiling: Audit A measured the process exit 4 ms after a normal answer; hand run timed | |
| Nothing is asked when the model list can't be read | Hand run with Ollama down: exit 1, the plain line, no answer file | ✅ down, 404, HTML and `null`: each exit 1, one line, no file |
| Messages stay plain, short words (house rule) | Read in review | ✅ Audit C |
| No workflow or client change, and in `backend/reviewer` only `eval/collect.ts` | `git diff --stat` | ✅ |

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
| 3 | Audit A (part 4) | 0 / 5 / 2 | Taken: the reason corrected (fetch already stops after about 5 minutes; this makes it 30 seconds and clearer); `signal.aborted` checked first in both catches; the words come from the limit; more must-not-change rows, with a hand run on the real fetch; "four changes" wording. Older (both workflow, below): the job's 330-minute limit can come before the step's 320 when setup is slow, and the "Start Ollama" curl has no time limit. |

## The owner's OKs

- Plan (parts 1 and 2): Dec 16, 2026, in the chat ("OK the plan").
- Plan (part 3): Dec 16, 2026, in the chat ("OK plan and scan").
- Plan (part 4):
- Scan: asked for in the chat ("OK plan and scan"); the cost confirmed in the scan's own question ("Yes"). Low "scan changes" against `origin/claude/collect-known-digest` (commit `869a1fb`, 8 files, 437 lines): 0 findings, verified.
- Mockup: none (no screen changes)

## Not in this PR

- The soften check's last part can leave out rows silently where a
  voter's `realRisk` answer is missing or failed (`softenParts` reads
  `reaches`, and `missingAnswers` never checks `realRisk`). Older, from
  Audit A on part 3; part 3 doesn't make it worse.
- The job's 330-minute limit can hit before the collect step's 320-minute
  one when the steps before it (setup, the model download with up to
  about 2 hours of retries) take more than about 10 minutes. A job
  stopped by its own limit is likely counted as cancelled, so "Keep the
  answers" (`if: !cancelled()`) would be skipped and every saved answer
  lost (older, from Audit A on part 4; to be checked against GitHub's
  docs; a workflow change, Big).
- The "Start Ollama" step's `curl` has no `--max-time`, and the step has
  no `timeout-minutes` (older; a workflow change).
- The "Keep the answers" step's comment still says "the questions it
  finished" (a workflow change, for the next workflow PR).
- The workflow's path filter misses `backend/scripts/modelVersion.ts`
  (older; a workflow change, Big).
- Soften parts from different days may use different runs (item 5, left
  unless the owner wants it).
