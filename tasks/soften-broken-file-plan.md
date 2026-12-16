# Plan: the soften check says plainly when an answer file is broken

Branch `claude/soften-broken-file`, off staging at 269a1ea (#491). The
owner's ask (Dec 16): "fix the broken answer file message too". Listed
under "Not in this PR" in `tasks/soften-known-digest-plan.md`.

## Size

Normal: a behavior change (what the script says and when it stops) in
`backend/scripts/ask-hosted-soften.ts`. It touches nothing under
`backend/reviewer`, `backend/controllers`, `backend/middlewares`,
`backend/config` or `.github/workflows`, so no security scan (CLAUDE.md).

## The gap

`ask-hosted-soften.ts` reads each answer file with a bare `JSON.parse`
(line 39) and then uses its fields:

- A file that isn't JSON (cut short by a download, say) crashes with a
  stack trace: `SyntaxError: Unterminated string in JSON at position …`.
  Node's message can quote a piece of the file, and answer files can
  hold model output about made-up sentences; the run's log should never
  show either.
- A file that is JSON but not an answer file (`null`, a list, a number)
  crashes with `TypeError: Cannot read properties of null (reading
  'set')` on line 41.
- A file with no `answers` list gets past every check; line 45's
  `flatMap` then puts `undefined` in the answers, and it fails later,
  somewhere less clear.

## Fix

- A new small module, `backend/scripts/answerFile.ts` (kept out of
  `backend/reviewer`, like `contractChecks.ts`), with one pure function:
  `readAnswerFile(name, text)` gives back the file, or a plain message.
  The file counts only if it parses as JSON, is an object (not `null`, not
  a list), and its `answers` is a list. Every other field is left to the
  checks that already exist (set, reader, model, version).
- `ask-hosted-soften.ts` line 39 reads each file through it and stops
  with `fail(message)` on the first broken one, before any other check
  and before any key is used (so `--check` catches it too).

Messages, naming only the file (its name already matched
`^answers-<reader>(-\d+)?\.json$`, so it's safe to print), never the
parse error or any of the file's text:

- Not JSON: `answers-second-1.json is cut off or broken, so it can't be
  read. Start the soften check again with the same Score-the-decider run:
  the file most likely broke on the way here.`
- JSON, but not an answer file: `answers-second-1.json isn't an answer
  file: it has no list of answers. Start the soften check again with the
  same Score-the-decider run: the file most likely broke on the way here.`

Why "the same run": the workflow says to use one run for every part
(`ask-hosted-soften.yml`, top), and the files in a run it takes are very
likely whole: the soften guard only takes a run that ended in `success`,
and that run's score step (`score-decider.ts:37`) already read every
file. So a broken file most likely broke in this run's own download.
Starting again costs nothing: when `--check` fails, the "Ask (test
account)" step is skipped, so the day's turn isn't used.

## What changes

- `backend/scripts/answerFile.ts` (new): the function and messages.
- `backend/scripts/ask-hosted-soften.ts`: line 39 uses it.
- `backend/tests/answerFile.test.ts` (new), written first (red: the
  module doesn't exist):
  - a whole file comes back as it was read;
  - cut-short JSON, an empty file, and text that isn't JSON: the "can't
    be read" message, which doesn't hold the parse error or the text;
  - `null`, a list, a number, a string, an object with no `answers`, and
    `answers` that isn't a list: the "isn't an answer file" message;
  - an empty `answers` list is still taken (the "missing answers" check
    deals with it, as today).
- A hand run of the built script with `--check` and made-up files, no
  keys: a cut file and a `null` file each stop with the message and exit
  code 1, no stack trace. Made-up whole files (default model names, 64-hex
  digests, empty `answers` lists) get past the new check and stop at the
  next one that applies ("Rows in this part with a local model's answer
  missing"), which shows reading them still works.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Good answer files are read as before | Test (whole file); hand run (made-up whole files get to the missing-answers check) | ✅ test; hand run reached the missing-answers message |
| The other checks and their messages (no answers, set version, parts from one model, wrong models, unknown versions, part number, missing answers) and their order after reading | Diff: only the `.map` that reads each part and one import change; lines from `if (parts.length === 0)` on are unchanged; existing tests | ✅ |
| The new messages hold no parse error or file text | Test | ✅ |
| No key is used before the new check | Diff: it runs while reading, before `if (checkOnly)`; hand run with no keys | ✅ cut and `null` files each stopped under `--check` with no keys, exit code 1, no stack trace |
| `softenCheck.ts`, `score-decider.ts`, `collect-answers.ts`, the workflows | Diff touches none of them | ✅ |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3093/3093, typecheck clean; CI on the PR |

How we'll know it worked: the tests and the hand run. The soften workflow
only runs by hand from staging and isn't started here (it spends the test
account's Neurons and its one turn a day).

## Not in this PR

- `score-decider.ts:37` reads answer files with the same bare
  `JSON.parse`; a broken file crashes it with a stack trace too. Same fix,
  a small PR if wanted.
- An `answers` list whose entries have the wrong shape still fails later
  in the soften check's own code. Checking every entry would be a bigger
  change for a case a whole download doesn't make.
- Soften parts from different days may still use different
  Score-the-decider runs.
- The wrong-models message prints a file's whole `model` field, with no
  cut (`ask-hosted-soften.ts:51`; older). A long or junk value would land
  in the run's log in full. Cutting it as the version message does would
  be a one-line PR.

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
| 1 | Audit C (fresh agent, `code-review`, medium) | 0 important / 0 nits / 0 older | Nothing to do |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 1 important / 4 nits / 2 older | Important, fixed: the messages said to use another run, against "one run for every part"; now they say to start again with the same run, and why. Nits taken: no "JSON" in the messages; the diff row made checkable; how the hand run's good files pass; "the new messages", not "the log". Older listed under "Not in this PR" (an uncut `model` in a message; a wrong-shaped answer entry) |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK the plan").
