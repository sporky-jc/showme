# Plan: the soften check refuses a Score-the-decider run with no answer files

Branch `claude/soften-no-rescore`, off staging at 3747665 (#500). The
owner's ask (Dec 16): "fix the soften guard re-score run too", the third
follow-up listed in the chat after #498.

## Size

Big: it changes `.github/workflows/ask-hosted-soften.yml`. So: Audit A,
the owner's OK, test first, Audit C at high, and Claude Security "scan
changes" at `low` before asking for a merge, with the owner's words
(CLAUDE.md).

## The gap

The soften check's guard takes a Score-the-decider run that was started by
hand on staging, finished with `success`, at a commit staging holds. A
**re-score** run (Score-the-decider started with `answers_from_run`) meets
all of that, but it asked no model: its collect job is skipped
(`if: ${{ !inputs.answers_from_run }}`), so it has no answer files of its
own. Then:

- "Get the answers" downloads nothing from it (`download-artifact` with
  a pattern that matches nothing), and
- the check stops with "No answers from the safety reader in answers.",
  which doesn't say why.

The same happens with a run whose answer files are more than 30 days old
(`retention-days: 30` in `score-decider.yml`): GitHub keeps the run but
deletes its files.

GitHub's run details don't show a run's inputs, so the guard can't ask
"was `answers_from_run` set?". It can ask the thing that matters: does the
run still have answer files of its own?

## Fix

In the guard step, right after the check on the run's workflow, event,
conclusion and branch, and before the commit checks:

```bash
# A re-score run (answers_from_run) asked no model and has no answer
# files; a run's files are deleted after 30 days
files=$(gh api "repos/$REPO/actions/runs/$ANSWERS_RUN/artifacts?per_page=100" --jq '[.artifacts[] | select((.name | startswith("answers-")) and (.expired | not))] | length') || { echo "Could not read that run's files."; exit 1; }
if ! [[ "$files" =~ ^[1-9][0-9]*$ ]]; then
  echo "That Score-the-decider run has no answer files to use: it only scored another run's answers, or its files are more than 30 days old. Use a run that asked the models."
  exit 1
fi
```

- `$ANSWERS_RUN` is already checked to be digits only (earlier in the
  step), and the `--jq` filter is fixed text: nothing from GitHub or the
  inputs goes into a command.
- The workflow's `permissions` already give `actions: read`, which covers
  a run's artifact list. No new permission.
- It refuses unless GitHub says there is at least one answer file (a
  number, 1 or more), so an empty or odd answer stops the run too, like
  the commit check next to it.
- It only needs one `answers-` file. A normal run has four
  (`answers-safety-1`, `answers-first-1`, `answers-second-1`,
  `answers-second-2`), all kept 30 days, so they expire together. A run
  where a collect job failed or ran out of time ends red, and the guard
  already refuses a run that didn't finish with `success`. (A reader
  with no file at all doesn't make the score step end red, #498 only does
  that for a broken file; it's the failed collect job that does.) Which
  readers and rows are there stays with the script's own checks
  ("No answers from…", missing answers).
- If GitHub can't answer, nothing is asked (the step stops), as with the
  guard's other calls.

## What changes

- `.github/workflows/ask-hosted-soften.yml`: the check above, and a line
  in the header's `answers_from_run` note: "not one started with its own
  `answers_from_run` (it asked no model, so it has no answer files)".
- `backend/tests/softenGuard.test.ts`, written first (red: the guard
  doesn't look yet). The fake `gh` answers `*/artifacts*` from a file the
  test writes (matched before `*/actions/runs/*`). Cases:
  - the good run with its four answer files: passes, as today (every
    existing case gets these files);
  - no artifacts at all (a re-score run): stops with the new message;
  - only files that aren't answers: stops;
  - answer files all expired: stops;
  - one answer file left, the rest expired: passes (the script then says
    which reader is missing);
  - GitHub can't list the files: stops with "Could not read that run's
    files." and doesn't go on to the commit check;
  - GitHub's answer isn't a list of files (`artifacts` missing): stops.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A good run still passes the guard | Test (the existing "takes a run of staging's code" case, with answer files) | ✅ |
| Every other refusal and its message (not staging, a re-run, inputs, the test account, the 3rd, the run's workflow/event/conclusion/branch, its commit, asked today) | Existing tests, their assertions unchanged (only a default answer-files file added in `guard()`); in the guard's `run:` block the diff only adds lines, between the run check and the commit check | ✅ 8 old tests pass unchanged |
| No `${{ }}` in the guard, nothing from GitHub put into a command | Existing test ("is plain shell"); review | ✅ test; Audit C |
| The workflow's permissions, triggers, steps and keys | Diff: only the guard's `run:` block and the header comment change | ✅ |
| Every other file, including `backend/scripts` and `backend/reviewer` | The diff touches only the two files under What changes, plus this plan | ✅ |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3114/3114, typecheck clean; CI on the PR |

How we'll know it worked: the tests, which run the guard's own text with
bash as GitHub does. The soften workflow only runs by hand from staging
and isn't started here (it spends the test account's Neurons and its one
turn a day). After merge, the owner's next soften run with a real run
should pass the guard as before.

## Not in this PR

- Soften parts from different days may still use different
  Score-the-decider runs (the owner's call, not planned).
- Collecting saves by overwriting the whole file (follow-up 2, after
  #492 merges).
- If a Score-the-decider collect job is re-run, its run can hold answer
  files from two tries, and the download takes whichever comes last
  (older).

## Tools

| Job | Tool |
|---|---|
| Plan audit (Audit A) | A fresh agent with the `doubt-driven-development` brief |
| Build | Test first, `ponytail` at `lite` |
| Code review (Audit C) | A fresh agent with the `code-review` skill, high |
| Security scan | `claude-security` "scan changes", `low` effort, with the owner's words, before asking for a merge (it changes `.github/workflows`); the result goes in the PR (CLAUDE.md) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 2 nits / 0 older | Taken: the header also names the 30-day case, in plainer words; this plan's ticks and OKs filled in |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 4 nits / 1 older | All taken: why one file is enough, said right (a failed collect job ends the run red, not #498); refuse unless the count is a number 1 or more, with a test; the "must not change" rows made exact; the header names `answers_from_run`. Older under "Not in this PR" |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK plan and scan").
- Scan: asked for in the chat ("OK plan and scan"); the cost is confirmed in the scan's own question.
