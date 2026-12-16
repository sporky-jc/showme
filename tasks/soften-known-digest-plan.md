# Plan: the soften check takes answers only from a known model version

Branch `claude/soften-known-digest`, off staging at 729cf32 (#488). The
owner's ask (Dec 16): "fix the unknown digest check too". Raised by Audit A
on #488.

## Size

Big: it changes `backend/reviewer/eval/softenCheck.ts` (under
`backend/reviewer`) and `backend/scripts/ask-hosted-soften.ts`.

## The gap

Score-the-decider's `collect-answers.ts:37` looks up each model's exact
version (its digest) in Ollama's tag list. If the lookup finds nothing, it
writes `digest: "unknown"` and carries on. The soften check takes that:

- It makes sure a reader's parts all came from one model version by
  comparing digests (`ask-hosted-soften.ts:42`). The second reader's
  answers come in two parts, from two jobs. If both say "unknown", they
  pass, even if the jobs got different versions of the model.
- Its summary shows "unknown" as the version, so the owner can't tell
  later which version was tested.

## Fix

- `softenCheck.ts`: a new pure function, `unknownVersions(files)`, that
  lists each reader whose `digest` isn't a full Ollama digest: 64
  lowercase hex characters, what `/api/tags` gives (the hex SHA-256 of
  the model's manifest). Real runs agree: Score-the-decider's logs on Dec
  15 (staging) and Dec 16 show all three default models' digests as
  lowercase hex with no `sha256:` prefix (`46f211c3d866…`,
  `dc35e8d9c606…`, `56671c2ab938…`; the logs print the first 12). This
  catches "unknown", an empty or missing value, and anything else that
  isn't a full version.
- `ask-hosted-soften.ts`: call it beside `wrongModels`, after the answer
  files are read and before `--check` returns, so before any key is used.
  Any reader on the list stops the run, all named at once, each value
  shown on one line and cut to 20 characters: 'The exact model version
  isn't known for the second reader ("unknown"). Use a Score-the-decider
  run where every model's version was found.' The check also comes
  before the summary line that cuts each digest (`f.digest.slice`, which
  would crash on a file with no digest).

Not changed here: `collect-answers.ts` still writes "unknown" when the
lookup fails, so Score-the-decider's own scoring still runs. Making it
stop instead would catch the problem at the start of a five-hour run, but
it changes Score-the-decider for every use, not just the soften check.
The owner's call, in a separate PR if wanted.

## What changes

- `backend/reviewer/eval/softenCheck.ts`: `unknownVersions` (a few lines).
- `backend/scripts/ask-hosted-soften.ts`: call it, a plain message.
- `backend/tests/softenCheck.test.ts`: written first (red:
  `unknownVersions` doesn't exist yet). Cases: three 64-hex digests pass;
  "unknown" is named; empty, too short (the 12-character short form),
  uppercase hex and a `sha256:` prefix are refused; every bad reader is
  named, not just the first. Also 63 and 65 characters, a trailing space
  or newline, and a missing or non-string `digest`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A run with known versions passes `--check` as before | Test; the built script run by hand with made-up files (good models, 64-hex digests) | |
| The script calls the new check (no test runs the script itself) | Hand run: good models, an "unknown" digest, no keys set: stops with the new message | |
| The script's other checks (models, set version, parts from one model, missing answers, part number) | Diff changes only the import line and adds lines; existing tests | |
| No key is used before the new check | Diff: it sits before `if (checkOnly)`; hand run with no keys | |
| `collect-answers.ts`, `score-decider.yml`, the soften workflow | Diff touches none of them | |
| Backend tests and typecheck | Full run; this PR's CI | |

How we'll know it worked: the tests, and the built script run by hand.
This workflow only runs by hand from staging and isn't started here (it
spends the test account's Neurons and its one turn a day).

## Not in this PR

- Nothing makes every part of a soften check use the same
  Score-the-decider run, so parts on different days could use runs with
  different versions. Saving each part's digests and comparing them would
  be a later PR, if wanted.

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
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 6 nits / 1 older | All taken: the real runs' digests cited; more test cases (63/65, spaces, missing digest); a hand run for the wiring; "isn't known" in the message; values cut to 20 characters on one line; "changes only the import line". Older listed under "Not in this PR" |

## The owner's OKs

- Plan: Dec 16, 2026, in the chat ("OK plan and scan").
- Scan: Dec 16, 2026, in the chat ("OK plan and scan").
