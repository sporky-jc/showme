# Plan: the answer file check looks inside the file

Branch `claude/stricter-answer-file`, off staging at c8c1441. The owner's
ask (Dec 16): "fix the stricter file check first", the first of three
follow-ups listed in the chat after #498.

## Size

Normal: a behavior change in `backend/scripts/answerFile.ts` (from #494
and #498) and one message in `backend/scripts/ask-hosted-soften.ts`. It
touches nothing under `backend/reviewer`, `backend/controllers`,
`backend/middlewares`, `backend/config` or `.github/workflows`, so no
security scan (CLAUDE.md). It doesn't start Score-the-decider: its
`pull_request` paths don't include these files.

## The gap

`readAnswerFile` (#494, #498) checks only that a file is whole JSON, an
object, and has an `answers` list. A file can pass that and still be
wrong inside, and then:

- an answer that isn't an object (`[null]`) crashes both scripts with a
  stack trace when the answers are put by row (`decideScore.ts:81`,
  `a.row`);
- no `digest`, or one that isn't text, crashes Score-the-decider's report
  (`decideScore.ts:258`, `f.digest.slice`);
- a `set` that isn't a number is printed whole, uncut, in
  Score-the-decider's set messages (`score-decider.ts:52`, `:56`), and
  makes its "for a set of N sentences" checks meaningless;
- the soften check's wrong-models message prints a file's whole `model`
  field, uncut (`ask-hosted-soften.ts`, the `wrongModels` message).

## Fix

`readAnswerFile` also checks every field the two scripts read:

- `reader`, `model` and `digest` are text;
- `set` is a whole number, 0 or more;
- each answer is an object (not `null`, not a list) whose `row` is a whole
  number, 0 or more.

The answers' own values (`safety`, `welfare` and the rest) aren't
checked: the scoring code already treats any value it doesn't know as a
failed answer. `ms` isn't read by either script. Whether the reader,
model and version are the *right* ones stays with the checks that exist
(`wrongModels`, `unknownVersions`, the "same model" checks).

A file that fails gets the second message, reworded since it's no longer
only about the answers list:

- `answers-second-1.json has a part that is missing or the wrong kind.`
  followed by the script's own next step. The "cut off or broken" message
  for a file that isn't JSON stays word for word.

Each script now gives two next steps, one per message
(`readAnswerFile(name, text, { cut, wrong })`), because a rerun helps a
file cut on the way but never a file that was written wrong:

- Score-the-decider: "Its sentences count as not answered." for both.
- Soften check, cut: as now, "Start the soften check again with the same
  Score-the-decider run: the file most likely broke on the way here."
- Soften check, wrong inside: "This run's answers can't be used. Use
  another Score-the-decider run, and start again from part 1." (Every
  part must use one run, so a new run means starting the parts over.)

The soften check's wrong-models message cuts each model name it shows to
60 characters, like the version message cuts its value (to 20):
`JSON.stringify(found.slice(0, 60))`. `found` is always text now. A name
that fits is shown as now.

What changes for the soften check: a file with no `digest` used to stop
at "The exact model version isn't known for the X reader (none)", which
pointed to another run; it now stops earlier, at the wrong-inside
message, which also points to another run. Both stop before any key is
used. `unknownVersions`' "none" case can no longer be reached from the
script (it stays, harmless, and its tests still pass).

No file written so far fails the new check (Audit A traced it):
`collect-answers.ts` has written `{ reader, model, digest, set, answers }`
since it was made (#242); `digest` is the tag's digest or "unknown";
`set` is the set's length; every answer starts as `{ row, ms: {} }`
(`collect.ts:102`), in a part-way save too. Saved answers are kept for 30
days, so every file a re-score can read was written by this code.

## What changes

- `backend/scripts/answerFile.ts`: the field checks, the reworded
  message, the two next steps, and its comments (the line "Every other
  field is left to the checks that read it" goes).
- `backend/scripts/ask-hosted-soften.ts`: its two next steps; the model
  name cut in one message.
- `backend/scripts/score-decider.ts`: passes its one sentence for both.
- `backend/tests/answerFile.test.ts`, written first: the "isn't an answer
  file" cases expect the new wording; new cases, each failing alone:
  `reader`, `model` or `digest` missing or not text; `set` missing, a
  string, `1.5`, `-1`; an answer that is `null`, a list, a number, has no
  `row`, or has `row` `"1"`, `1.5` or `-1`. A whole file with several
  answers, an empty `answers` list, and `digest: "unknown"` (left to
  `unknownVersions`) still pass.
- `backend/tests/softenCheck.test.ts` doesn't cover the message text;
  the hand run does.
- Hand runs of the built scripts with made-up files:
  - Score-the-decider: one file with an answer `null`, another with no
    `digest`: both warnings, no stack trace, the report, exit code 1;
    all whole: the report as before, exit code 0.
  - Soften `--check`: a file with a 200-character model name stops with
    the wrong-models message, the name cut; a short wrong name
    (`gemma3:4b`) gives that message word for word as on staging; a file
    with an answer `null` gives the wrong-inside message with "another
    run"; a cut file gives the "same run" message as before; whole files
    reach the missing-answers message as before.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Whole files are read as before, by both scripts | Tests (whole files pass, unchanged); hand runs | ✅ tests; both scripts' hand runs with whole files as before |
| The "cut off or broken" message and both scripts' next step for it, word for word | Tests; hand runs | ✅ |
| Score-the-decider still leaves a broken file out, writes its report, ends with exit code 1 | Hand run | ✅ an answer `null` and a missing `digest`: warnings, report, exit code 1 |
| The other checks and their messages, and their order | Diff: only the files under What changes, and in them only what it lists | ✅ |
| A model name that fits is shown as now | Hand run with `gemma3:4b`: the message word for word as on staging | ✅ |
| The messages hold no parse error or file text, beyond a cut model name | Tests; diff | ✅ |
| Everything else, including `backend/reviewer` and `.github` | The diff touches only the files under What changes, plus this plan | ✅ |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3111/3111, typecheck clean; CI on the PR |

How we'll know it worked: the tests and the hand runs. After merge, the
owner can re-score a past run on staging (`answers_from_run`): about a
minute, no model asked, and its report should look as before.

## Not in this PR

- Collecting saves by overwriting the whole file, so a time limit can cut
  it (the root cause); and a failed tag lookup crashes collecting. The
  second follow-up, after #492 merges.
- The soften guard takes a re-score run, which has no answer files of its
  own. The third follow-up (Big: a workflow).
- An answer's `row` past the end of the set is ignored, as today, not
  refused: the scoring only looks up the set's own rows.
- Score-the-decider's report prints each file's `model` whole in its
  "Readers:" line, in backticks (`decideScore.ts:258`, under
  `backend/reviewer`); a backtick in a name could break that line's
  look. Model names come from the workflow's own inputs (older).
- The log-only "Every answer" table prints each checklist's `detail` text
  whole (older; no crash).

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
| 1 | Audit C (fresh agent, `code-review`, medium) | 0 important / 1 nit / 0 older | Taken: the diff row now says "only the files under What changes" |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 4 nits / 2 older | All taken: a separate next step for a file that's wrong inside (a rerun can't help it); a hand run with a short wrong name; plainer wording ("has a part that is missing or the wrong kind"); the stale comment and the unreachable "none" case noted. Older under "Not in this PR" |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK the plan").
