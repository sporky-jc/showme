# Plan: collect-answers saves safely and says when Ollama can't be read

Copy of `tasks/plan-template.md` (see `.claude/playbook.md`). Built on
sporky-jc/showme#492's branch (`claude/collect-known-digest`). The PR
opens only after #492 merges: changing `collect-answers.ts` starts a
5.5-hour Score-the-decider run, and #492's own run must finish first.
Then staging is merged into this branch, and the hand checks run against
staging's answer-file reader (#498, #500).

Two changes in one PR, on purpose: each PR that changes
`collect-answers.ts` costs one 5.5-hour run, so both fixes share one.

## Size

Normal, because it changes what a script in `backend/scripts` does. It
touches no path CLAUDE.md lists for a scan, and nothing kids see.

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
     answer isn't JSON`, or `it isn't a model list`. It never prints the
     server's text or a parse error (the rule in `answerFile.ts`).
   - The body is read inside the same try, so a body cut halfway gives
     the line too.
   - "A model list" is an object whose `models` is missing or an array of
     objects. `null`, `[]`, `5`, `{"models":"x"}` and `{"models":[null]}`
     all get `it isn't a model list` (today some crash and some say "no
     model called").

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
- `.gitignore` (the repo's one ignore file): `/backend/answers-*.json`
  and `/backend/answers-*.json.tmp`, so a hand run's files aren't
  committed by mistake. Anchored to `backend/`, so a fixture with that
  name elsewhere is still tracked.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The answer file's name, place and contents (reader, model, digest, set, answers), so the upload step and score-decider.ts read it as now | The `save` call's JSON is untouched in the diff; a hand run with a fake Ollama gives a file that staging's score-decider reads | ✅ diff; hand run: keys reader, model, digest, set, answers (530 rows). Read by staging's score-decider: after staging is merged in |
| Saved after each pass (a timed-out job keeps the passes it finished) | `onPassDone: save` is unchanged in the diff | ✅ |
| The side file is never uploaded | The upload step names the exact file (`answers-<reader>-<part>.json`), not a pattern: read in the workflow; no workflow change | ✅ |
| The side file is never read as answers | Its name fails the readers' pattern `^answers-<reader>(-\d+)?\.json$` (score-decider.ts, ask-hosted-soften.ts): checked by hand | ✅ `answers-safety-1.json.tmp` fails it |
| A whole save leaves no `.tmp` file and replaces the old answer file | Hand run with a fake Ollama: one file after, no `.tmp` | ✅ an old file was replaced; only `answers-safety-1.json` left |
| #492's version check: nothing asked without a 64-character version | modelVersion tests all pass unchanged | ✅ 12 old tests unchanged and passing |
| The settings, PART and version stop messages and exit codes | Unchanged in the diff | ✅ |
| The tag lookup still comes after the settings and PART checks and before the first question | Read in the diff | ✅ |
| The Ollama URL is read with trailing slashes removed, as now | readTags test with `http://x:11434/` | ✅ |
| Nothing is asked when the model list can't be read | Hand run with Ollama down: exit 1, the plain line, no answer file | ✅ down, 404, HTML and `null`: each exit 1, one line, no file |
| Messages stay plain, short words (house rule) | Read in review | ✅ Audit C |
| No workflow, reviewer or client change | The diff touches only `backend/scripts`, `backend/tests`, the root `.gitignore` and this plan | ✅ `git diff --stat` |

## Tools

| Job | Tool |
|---|---|
| defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 0 / 8 / 2 | All 8 nits taken: inline save (no new module), the bundle's reason written, model-list shape checked, fixed `<why>` words, origin only, more must-not-change rows plus `.gitignore`, the PR's own run is the check, staging merged in after #492. Both older ones are below. |
| 1 | Audit C (code, medium) | 0 / 4 / 0 | All 4 taken: the ignore lines anchored to `/backend/` and the plan fixed to name the root `.gitignore`; a URL with a user name or password stops with its own line (fetch won't send it); a model list's names must be text; tests for `not a url`, `ftp://` and both new cases. |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK the plan").
- Mockup: none (no screen changes)

## Not in this PR

- Saving after every answer, not once per pass (older, from Audit A): a
  job cut at its time limit loses the pass it was in, which can be hours
  of answers, a bigger loss than a cut file. It changes
  `backend/reviewer/eval/collect.ts`, so it is Big: the owner's call.
- The workflow's path filter misses `backend/scripts/modelVersion.ts`
  (older; a workflow change, Big).
- Soften parts from different days may use different runs (item 5, left
  unless the owner wants it).
