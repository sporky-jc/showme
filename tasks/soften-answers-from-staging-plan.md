# Plan: the soften check takes answers only from staging's code

Branch `claude/soften-answers-from-staging`, off staging at 50a582c (#483).
The owner's ask (Dec 15): "fix the soften check's branch guard too". Audit
C on #483 found it: the guard reads the Score-the-decider run whose answers
it will use, and checks its path, event and result, but not which code it
ran.

## Size

Big, because it changes a file in `.github/workflows`.

## The gap

`ask-hosted-soften.yml` asks the hosted model about each answer a
Score-the-decider run saved. Its guard (line 84) takes any run of
`score-decider.yml` that was started by hand and finished with success. A
hand run can be started on any branch, and a branch can change
`collect-answers.ts` to save any answers it likes. The soften check would
then ask about made-up answers, and the owner would decide from them. (The
comment above the guard already says a pull request's run is refused for
this reason; a hand run on a branch is the same risk.)

Who can do it: someone with write access to the repo. No keys leak; the
harm is a wrong result the owner trusts, plus the test account's turn for
the day. Staging needs a pull request but 0 approvals (both rulesets), so
such a person could also merge bad code to staging once CI is green. This
fix can't stop that; it makes them leave it in staging's history, where it
can be seen. Closing it fully needs a staging setting (below), the
owner's call.

Checking `.head_branch == "staging"` alone isn't enough: rulesets cover
branches only, so a tag named `staging` can be made, and a run started on
that tag would show `staging` too.

## Fix

Two checks, both needed:

1. The run was started on `staging`: add `.head_branch` to the existing
   read of the run, so the line to match becomes
   `.github/workflows/score-decider.yml workflow_dispatch success staging`.
2. Its code is staging's: read the run's commit (`.head_sha`), check it's
   40 hex characters, and ask
GitHub whether this run's own commit (`$GITHUB_SHA`, on staging: the guard's
first check) holds it:
`gh api "repos/$REPO/compare/$sha...$GITHUB_SHA?per_page=1" --jq .status`.
`identical` or `ahead` means the answers run's commit is on staging; any
other answer (or no answer) stops the run, with a plain message ("Use a
Score-the-decider run of staging's code."); the API's words stay in the
code. Using `$GITHUB_SHA`, not the name `staging`, means a tag of that
name can't confuse the compare.

Why both: check 1 alone is fooled by a tag named `staging` (rulesets cover
branches only). Check 2 alone is fooled by a branch commit that later
reaches staging through a merge commit or a rebase merge (both allowed on
staging): run on bad commit X, revert, merge, and X is in staging's
history. Together, they need a tag named `staging` on a commit that was
then merged in: closing that last route is the settings below.

What's now refused that worked before (fine, but worth knowing):
- A hand run on a pull request's branch, even after the PR is
  squash-merged (its commits never reach staging). Redo it on staging (a
  few hours).

Still let through: answers from an older staging commit (reviewed code).

A Score-the-decider run on staging that itself used `answers_from_run`
saves no answers (only its `collect` job does, and it's skipped), so the
soften check can't be fed a branch's answers through one.

## What changes

- `ask-hosted-soften.yml`: about 20 lines in the guard step (6 replaced), after the
  path/event/result check, with a comment. Nothing else.
- New `backend/tests/softenGuard.test.ts`, written first: it reads the
  workflow as text (as `hurtSplit.test.ts` does), takes the guard step's
  `run:` block, removes its indent, checks it holds no `${{` (so the fix
  uses `$GITHUB_SHA`), and runs it with `bash -eo pipefail` (GitHub's default). A
  stand-in `gh` answers by URL and `--jq` filter as GitHub would (empty
  run lists for `asked_today`), and a stand-in `date` handles `+%d` and
  `+%Y-%m-%d`, so the "not on the 3rd" check never trips. Both go first
  on PATH; `GH_TOKEN` is cleared; the `GITHUB_*`, `PART`, `ANSWERS_RUN`,
  `REPO` and `TEST_IS_*` values are set. Cases:
  - answers run on staging (`ahead`, `identical`): the guard passes;
  - answers run not on staging (`behind`, `diverged`): it stops with the
    message;
  - answers run started on another branch or a tag (`head_branch` not
    `staging`): it stops;
  - the run's commit isn't 40 hex characters: it stops;
  - GitHub can't answer the compare: it stops;
  - the existing checks still stop what they stopped (a pull request's run,
    a run not from staging).
  Red before the fix (the off-staging case passes the guard today).

## Not in this PR (the owner's call)

- **The model inputs.** A hand run of Score-the-decider on staging takes
  any model name for its three readers, and Ollama pulls any published
  model. One built to answer whatever it likes would pass both checks.
  The soften check shows each reader's model and digest in its summary
  ("Answers from:") but doesn't check them. Options: refuse any model
  but the three defaults, or leave it to the owner reading that line.
- **Staging's settings** (both rulesets): 0 required approvals, and merge,
  squash and rebase all allowed; no rule on tags. One approving review,
  squash only, and a tag rule against `staging` would close the routes
  above. Not changed from here.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The guard's other checks and their messages (only the run check's message gains "on staging") | Diff; the test's old cases | ✅ diff; test: a pull request's run, a failed one, another workflow's, and a run not from staging are still refused |
| The checkout, steps after the guard, inputs, triggers, permissions, concurrency, timeouts | Diff touches only the guard step | ✅ `git diff`; Audit C read every line |
| Needs no new permission (`contents: read` covers compare; `actions: read` the run) | Permissions block untouched | ✅ untouched; compare needs only `contents: read` (Audit A) |
| A good run (answers from staging) still passes | Test | ✅ `ahead` and `identical` pass, compared against this run's own commit |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3020/3020, typecheck clean, YAML loads; CI on the PR |

How we'll know it worked: the test runs the real guard script. This
workflow only runs by hand from staging, so this PR can't run it, and it
isn't started here (it spends the test account's Neurons and its one turn
a day). The owner's next hand run should pass the guard as before.

## Tools

| Job | Tool |
|---|---|
| Plan audit (Audit A) | A fresh agent with the `doubt-driven-development` brief |
| Build | Test first, `ponytail` at `lite` |
| Code review (Audit C) | A fresh agent with the `code-review` skill, high |
| Security scan | `claude-security` "scan changes", `low` effort, with the owner's words, before asking for a merge; the result goes in the PR (CLAUDE.md) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 2 nits / 2 older | Nits: the plan's line count and `bash` flags corrected; the run is still read twice (one value each: easier to read than splitting one line). Older: the model inputs and the tag-plus-merge route, both already under "Not in this PR". It ran the new test against the old workflow: 6 of 8 cases fail |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 3 important / 5 nits / 1 older | (1) merge and rebase merges let a branch commit into staging's history: the fix now checks the branch too; (2) "who can do it" was wrong (0 approvals): rewritten; (3) the model inputs are another route: listed for the owner, not in this PR. Nits all taken: what's now refused, the 40-hex check, `per_page=1`, the test details, the message's words. Older: staging's settings, listed for the owner |

## The owner's OKs

- Plan: Dec 15, 2026, in the chat ("OK plan and scan").
- Scan: Dec 15, 2026, in the chat ("OK plan and scan").
