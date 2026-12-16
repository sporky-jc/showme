# Plan: collecting answers stops when the model's version isn't known

Branch `claude/collect-known-digest`, off staging at 269a1ea (#491). The
owner's ask (Dec 16): "fix the collect-answers unknown digest too". Left
out of #491 as the owner's call (`tasks/soften-known-digest-plan.md`).

## Size

Normal: a behavior change in `backend/scripts/collect-answers.ts`, which
Score-the-decider runs. It touches nothing under `backend/reviewer`,
`backend/controllers`, `backend/middlewares`, `backend/config` or
`.github/workflows`, so no security scan (CLAUDE.md).

## The gap

`collect-answers.ts:37` looks up the model's exact version (its digest) in
Ollama's tag list. If the lookup finds nothing, it writes
`digest: "unknown"` and asks every question anyway (up to five hours for
the second reader). Since #491 the soften check refuses those files, so
the whole run is wasted, and only found out later. Score-the-decider's own
"same model" check between the second reader's two parts
(`score-decider.ts:50`) also passes two "unknown" parts as one.

## Fix

- A new small module, `backend/scripts/modelVersion.ts` (kept out of
  `backend/reviewer`, like `contractChecks.ts`), with one pure function:
  `modelVersion(tags, model)` finds the model in Ollama's tag list (by
  name, or the name with `:latest`, as today) and gives back either its
  digest or a plain message saying why it can't be used.
- A digest counts only if it is 64 lowercase hex characters: what
  Ollama's `/api/tags` gives (the same test as `unknownVersions` in
  `backend/reviewer/eval/softenCheck.ts`). Real runs agree:
  Score-the-decider's logs on Dec 15 and 16 show all three default
  models' digests as lowercase hex with no `sha256:` prefix
  (`46f211c3d866…`, `dc35e8d9c606…`, `56671c2ab938…`; the logs print the
  first 12). This PR's own Score-the-decider run (below) checks all 64
  against Ollama 0.40.14.
- `collect-answers.ts` calls it right after the tag lookup, which comes
  after the settings and PART checks and before any question is asked. On
  a message it prints it and stops with exit code 1. No answer file is
  written.

Messages. Names and values are quoted with `JSON.stringify` (a newline
shows as `\n`, so a name can't start a new log line), each cut to 60
characters, at most 10 names:

- Not in the list: `Ollama has no model called "gemma4:e4b" (it lists:
  "llama3:8b"). Nothing was asked, so no answers from an unknown version
  are saved.` With no models listed: `(it lists: none)`.
- In the list, but the digest isn't the 64-character kind:
  `Ollama lists "gemma4:e4b", but its version ("sha256:46f2…") isn't the
  64-character kind. Nothing was asked, so no answers from an unknown
  version are saved.` A missing digest shows as `none`.

What then happens in Score-the-decider (unchanged, read from
`score-decider.yml`): that collect job fails; "Keep the answers" warns
that there is no file; the score job still runs and reports that reader's
answers as missing; the run ends as failed, so the soften guard won't
take it (it needs a `workflow_dispatch` run that ended in `success`).

## What changes

- `backend/scripts/modelVersion.ts` (new): the function and messages.
- `backend/scripts/collect-answers.ts`: use it in place of line 37, and
  stop on a message.
- `backend/tests/modelVersion.test.ts` (new), written first (red: the
  module doesn't exist):
  - a 64-hex digest under the exact name, or under `name:latest`: found;
  - not in the list, an empty list, no `models` field: the "no model
    called" message, with the list or `none`;
  - "unknown", empty, uppercase, a `sha256:` prefix, 63 and 65
    characters, a trailing newline, no `digest` field, not a string: the
    "isn't the 64-character kind" message;
  - a name with a newline is shown as `\n`, and long names and lists are
    cut.
- A hand run of the built script against a tiny fake Ollama (a local
  server that answers `/api/tags` only): a bad digest stops with exit
  code 1, the message, and no file. Done: "unknown" and an unlisted name
  each stopped with exit code 1, no file and no question asked; a
  real-shaped digest went on to ask questions.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A model Ollama lists with a real version is collected as before, and its file holds that version | Test (found); this PR's Score-the-decider run: all four collect jobs pass and the report shows each version | ✅ test; hand run with a real-shaped digest went on to ask; the PR's run to come |
| The lookup: the exact name, or the name with `:latest` | Test (both) | ✅ |
| The settings and PART checks and their messages, and that they come first | Diff: lines 22–31 unchanged, the new lines come after them | ✅ |
| The answer file's shape (`reader`, `model`, `digest`, `set`, `answers`), saved after each question | Diff: `save` and `onPassDone` unchanged; this PR's run's files | ✅ diff; the PR's run to come |
| A good run's progress lines, summary, step summary and exit code 0 | Diff: those lines unchanged; this PR's run | ✅ diff; the PR's run to come |
| `score-decider.yml`, `score-decider.ts`, `softenCheck.ts`, the soften workflow | Diff touches none of them | ✅ |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3091/3091, typecheck clean; CI on the PR |

How we'll know it worked: this PR starts Score-the-decider on its own
(its `pull_request` paths include `collect-answers.ts`): four collect jobs
with the default models on real Ollama 0.40.14, up to about five and a
half hours. All four passing the new check and the report showing each
version is the end-to-end proof. A push to the PR restarts it
(`cancel-in-progress`), so no pushes while it runs unless a fix is needed.

## Not in this PR

- Soften parts from different days may still use different
  Score-the-decider runs.
- A broken answer file still crashes `ask-hosted-soften.ts` with a raw
  error.
- If `/api/tags` fails or doesn't answer JSON, `collect-answers.ts:34`
  still crashes with a raw error (older; the workflow waits for Ollama
  first, so it's rare).
- `score-decider.yml`'s `pull_request` paths don't list the new
  `modelVersion.ts`, so a later change to it alone won't start a run. Its
  tests cover it; adding the path would touch `.github/workflows` (Big).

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
| 1 | Audit C (fresh agent, `code-review`, medium) | 0 important / 1 nit / 0 older | Taken: text is cut before it's quoted, so a cut never drops the closing quote or splits an escape; a test for it |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 7 nits / 1 older | All taken: this PR's own Score-the-decider run is the end-to-end check; the real digests cited; a listed model with a bad digest gets its own message; names quoted with `JSON.stringify`; a pure function in `backend/scripts/` tested alone (no script import in Vitest, so no step summary or stray files); more "must not change" rows. Older (a failed tag lookup crashes) under "Not in this PR" |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK the plan"), including the Score-the-decider run this PR starts.
