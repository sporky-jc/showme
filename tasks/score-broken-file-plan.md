# Plan: Score-the-decider says plainly when an answer file is broken

Branch `claude/score-broken-file`, off staging at f9a7a82 (#494). The
owner's ask (Dec 16): "fix the score-decider broken answer file too".
Listed under "Not in this PR" in `tasks/soften-broken-file-plan.md`.

## Size

Normal: a behavior change in `backend/scripts/score-decider.ts` (and a
small change to `backend/scripts/answerFile.ts`, from #494). It touches
nothing under `backend/reviewer`, `backend/controllers`,
`backend/middlewares`, `backend/config` or `.github/workflows`, so no
security scan (CLAUDE.md). It doesn't start Score-the-decider either:
that workflow's `pull_request` paths don't include these files.

## The gap

`score-decider.ts:37` reads each answer file with a bare `JSON.parse`.
A broken file crashes the score step with a stack trace, so a run that
took hours shows no report at all, and Node's message can quote a piece
of the file into the log.

How a broken file can really happen: `collect-answers.ts` saves the whole
file again after each question, with a plain `writeFileSync`. If the
collect step is stopped by its time limit (`timeout-minutes: 320`) in the
middle of a save, the file is cut off, and "Keep the answers" uploads it
anyway (it runs whenever the run wasn't cancelled). A cut download is the
other way.

## Fix

The score script already treats a reader with no file as "no answer for
every sentence, so the report shows what's missing rather than failing"
(its header). A broken file gets the same, but the run still ends red:

- `backend/scripts/answerFile.ts`: `readAnswerFile(name, text, then)`
  takes the last sentence of its message as an argument, since what to do
  next differs. The header comment says it's for both scripts. The checks
  themselves don't change.
- `backend/scripts/ask-hosted-soften.ts`: passes its own sentence, moved
  here unchanged with its reason (the files in a run it takes were read
  whole by that run's score step, which this PR keeps true: see below).
  Its messages stay word for word.
- `backend/scripts/score-decider.ts`: reads each part through it, with
  the part's path (`answers/answers-second-1.json`), as its other
  messages name files. A broken part:
  - prints a warning (`console.warn`, like a missing file) and is left
    out before any other check, so it's never `parts[0]` that the others
    are compared with (answers are keyed by row number, so leaving out
    part 1 doesn't shift part 2's rows);
  - if every part of a reader is broken, it prints the usual "No answers
    from the X reader" warning too and goes on as if that reader had no
    file (`continue`, before the checks that read `parts[0]`);
  - the warnings also go into the run's summary (`GITHUB_STEP_SUMMARY`),
    above the report, so its "still waiting" count has its cause next to
    it.
- After the report and the summary are written, if any part was left out,
  the script ends with exit code 1. So the long run still gets its
  report, but the run never ends `success` with a file left out. That
  keeps the soften guard (it takes only `success` runs) and the soften
  message's reason true: a run it takes had every file read whole.

Warnings, naming only the file's path, never the parse error or the
file's text:

- `answers/answers-second-1.json is cut off or broken, so it can't be
  read. Its sentences count as not answered.`
- `answers/answers-second-1.json isn't an answer file: it has no list of
  answers. Its sentences count as not answered.`

## What changes

- `backend/scripts/answerFile.ts`: the `then` argument, the header.
- `backend/scripts/ask-hosted-soften.ts`: passes its sentence.
- `backend/scripts/score-decider.ts`: reads through it, warns, leaves the
  part out, ends with exit code 1 after the report.
- `backend/tests/answerFile.test.ts`: written first. The existing cases
  pass the soften sentence and still expect #494's messages word for
  word; a new case shows another sentence lands at the end of both
  messages.
- Hand runs of the built `score-decider.js` with made-up files:
  - a whole safety file, one cut second-reader part and one whole one, a
    `null` first-reader file: the two warnings, no stack trace, then the
    report, exit code 1;
  - both second-reader parts cut: both warnings, "No answers from the
    second reader", the report, exit code 1;
  - all files whole: the report as before, exit code 0.
  - `ask-hosted-soften.js --check` with a cut file still prints #494's
    message word for word.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The soften check's broken-file messages, word for word | Tests (the soften sentence passed in); hand run | ✅ tests; `--check` with a cut file printed #494's message word for word |
| Score-the-decider with whole files: same checks, same report, exit code 0 | Diff: the checks from `for (const { path, file } of parts)` on are unchanged; hand run | ✅ same report, exit code 0 |
| A run where a file was left out never ends `success` | Hand runs: exit code 1 | ✅ one cut part plus a `null` file, and both parts cut: report, then exit code 1 |
| A reader with no file: same warning, scored as missing | Diff: that branch unchanged | ✅ |
| The set, reader, model and version checks still stop the score with their messages | Diff; they now see only the whole parts | ✅ |
| The warnings hold no parse error or file text | Test | ✅ |
| Everything else, including `backend/reviewer` and `.github` (the size and "no scan" rest on it) | The diff touches only the four files under What changes, plus this plan | ✅ |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3094/3094, typecheck clean; CI on the PR |

How we'll know it worked: the tests and the hand runs. After merge, the
owner can re-score a past run on staging ("Run workflow" with
`answers_from_run`): about a minute, no model asked, and its report should
look as before. I don't start it (workflows are run by hand by the owner).

## Not in this PR

- `collect-answers.ts` could save each time to a temporary file and then
  rename it, so a time limit can never leave a cut file. That would
  change `collect-answers.ts`, which starts a five-hour Score-the-decider
  run on its PR; a small PR if wanted, best after #492 merges.
- An answer entry of the wrong shape still fails later (older).
- A file with no `digest` still crashes the report (`decideScore.ts:258`),
  and the set messages print a junk `set` value uncut
  (`score-decider.ts:44`, `:48`) (older).
- The soften guard takes a re-score run (`answers_from_run`), which has
  no answer files of its own, so the soften check stops with "No answers
  from the safety reader", without saying why (older).

## Tools

| Job | Tool |
|---|---|
| Plan audit (Audit A) | A fresh agent with the `doubt-driven-development` brief |
| Build | Test first, `ponytail` at `lite` |
| Code review (Audit C) | A fresh agent with the `code-review` skill, medium |
| Security scan | None: no path CLAUDE.md lists |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit C (fresh agent, `code-review`, medium) | 0 important / 1 nit / 0 older | Taken: the test's title names both scripts |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 1 important / 6 nits / 2 older | Important, fixed: a cut download in the score job alone would have left the run green with answers missing; the script now ends with exit code 1 after the report. Nits taken: warnings in the run's summary; every-part-broken case; the "everything else" row; comments; the after-merge re-score (for the owner); file paths in warnings. Older under "Not in this PR" |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK the plan").
