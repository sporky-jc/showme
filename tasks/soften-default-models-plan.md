# Plan: the soften check takes answers only from the models Scribbles runs

Branch `claude/soften-default-models`, off staging at aaf843c (#485). The
owner's ask (Dec 15): "We always run the defaults, add the check". Raised by
Audit A on #484: a hand run of Score-the-decider on staging takes any model
name for its three readers, and its answers pass the soften check's guard.

## Size

Big: it changes `backend/scripts/ask-hosted-soften.ts` and
`backend/reviewer/eval/softenCheck.ts` (under `backend/reviewer`).

## The gap

The soften check tests whether the hosted model can safely soften the
worries of the local models Scribbles runs. Its answers come from a
Score-the-decider run, which takes `safety_model`, `first_model` and
`second_model` as free text. A run with another model (a typo, a test
model, or one built to say "no worry" every time) passes today: the check
only shows each reader's model in its summary ("Answers from:"). The owner
would then decide from a test of models Scribbles never runs.

## Fix

The models Scribbles runs are in one place: `localModels()` in
`backend/reviewer/line.ts` (`llama-guard3:8b`, `gemma4:e4b`,
`qwen3.5:9b`), each overridable by a setting the owner never uses ("We
always run the defaults"). The check compares against the defaults, read
with no settings (`localModels({})`), so a setting on the machine that runs
the check can't change what it wants.

- `softenCheck.ts`: a new function, `wrongModels(files, want =
  localModels({}))`, that lists each reader whose answer file names another model (reader, model
  found, model wanted). Exact match on the name: answer files record the
  name as given to Score-the-decider (`LOCAL_MODEL`), with the exact
  version apart (`digest`).
- `ask-hosted-soften.ts`: after the answer files are read (before
  `--check` returns, so before any key is used), call `wrongModels(files)`;
  any reader on the list stops the run, naming every wrong reader at once,
  each found name quoted so a stray space shows: 'Answers from models
  Scribbles doesn't run: the first reader's are from "x", not gemma4:e4b.
  Use a Score-the-decider run with the default models.'

When Scribbles moves to a new model, the owner changes `line.ts` in a
normal pull request, and the soften check follows. Score-the-decider still
takes any model, so trying a new one stays easy; only the soften check
insists on the models the app runs.

Its defaults (in `score-decider.yml`) are a second copy of the same names.
If `line.ts` changes and they don't, the owner would find out only after a
five-hour run the soften check then refuses. A test now reads the three
`default:` values from `score-decider.yml` and expects `localModels({})`,
so a drift fails CI instead.

## What changes

- `backend/reviewer/eval/softenCheck.ts`: `wrongModels` (a few lines).
- `backend/scripts/ask-hosted-soften.ts`: call the check, a plain
  message. `line.ts` already loads in this script today (through
  `hosted.ts:25`), so `softenCheck.ts` importing it adds nothing new: no
  database is opened.
- `backend/tests/softenCheck.test.ts`: written first (red: `wrongModels`
  doesn't exist yet). Cases: all three defaults pass; each reader with
  another model is named; near-misses are refused (exact match):
  `gemma4:E4B`, `library/gemma4:e4b`, `" gemma4:e4b"`, `"gemma4:e4b "`; first and second
  swapped is refused; with `FIRST_MODEL` set, the default `want` still
  asks for `gemma4:e4b`. And the drift test: `score-decider.yml`'s three
  defaults equal `localModels({})`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A run with the default models passes `--check` as before | Test | ✅ test; the built script, run by hand with made-up files, passed the model check |
| The other checks in the script (set version, parts from one model, missing answers, part number) | Diff; existing tests | ✅ diff adds lines only; existing tests pass |
| No key is used before the model check (it runs in `--check`) | Diff: the check sits before `if (checkOnly)` | ✅ diff; the hand run with no keys set stopped with the message |
| The soften workflow, `score-decider.yml` and `line.ts` | Diff touches none of them | ✅ `git diff --stat` |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3031/3031, typecheck clean; CI on the PR |

How we'll know it worked: the tests. This workflow only runs by hand from
staging, so this PR can't run it, and it isn't started here (it spends the
test account's Neurons and its one turn a day). The owner's next hand run,
with a default Score-the-decider run, should pass `--check` as before.

## Not in this PR

- If Score-the-decider can't look up a model's exact version, it writes
  `digest: "unknown"`, and the soften check takes it
  (`collect-answers.ts:37`). Refusing that is a small separate PR, if
  wanted.

## Tools

| Job | Tool |
|---|---|
| Plan audit (Audit A) | A fresh agent with the `doubt-driven-development` brief |
| Build | Test first, `ponytail` at `lite` |
| Code review (Audit C) | A fresh agent with the `code-review` skill, high |
| Security scan | `claude-security` "scan changes", `low` effort, with the owner's words, before asking for a merge (it changes `backend/reviewer`); the result goes in the PR (CLAUDE.md) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 3 nits / 0 older | Taken: every wrong reader named in one message; the plan's near-miss list matches the test. Left: no test calls the script itself (said in the PR; the built script was run by hand instead) |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 6 nits / 1 older | All taken: `line.ts` already loads (through `hosted.ts`); `want` defaults to `localModels({})` so the test covers it; a drift test for `score-decider.yml`'s defaults; realistic near-miss names; the found name quoted; "none of them". Older (`digest: "unknown"`) listed under "Not in this PR" |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK plan and scan").
- Scan: Dec 16, 2026, in the chat ("OK plan and scan").
