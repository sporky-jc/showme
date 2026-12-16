# Plan: the small-model workflows keep no token on disk

Branch `claude/small-checkouts-no-persist-credentials`, off staging at
a5ba063 (#474). The owner's ask (Dec 15): "fix the measure-small-models and
score-decider checkouts too". The same fix as #459, #462, #464 and #466,
for two more workflows that keep the token without needing it. (Not the
last: `ask-hosted-soften.yml`, added by #470, keeps it next to Cloudflare
keys. That's its own small PR.)

## Size

Big, because it changes two files in `.github/workflows`.

## Goal

Every `actions/checkout` step in `measure-small-models.yml` and
`score-decider.yml` stops keeping the job's `GITHUB_TOKEN` on disk, so no
later step (`npm ci` install scripts, the built code, the model container)
can read it there.

| Workflow, job | Runs | Checkouts | Secrets later | The token can |
|---|---|---|---|---|
| `measure-small-models.yml`, `measure` (4 models) | by hand; PRs that change it or `providers/local.ts` | 1 | none | read code |
| `score-decider.yml`, `collect` (4 readers) | by hand; PRs that change it or the collect code | 1 | none | read code |
| `score-decider.yml`, `score` | after `collect` | 1 | none (passes `github.token` to download-artifact itself) | read code, **read Actions** (artifacts) |

Fix: `persist-credentials: false` under each checkout, with a one-line
comment above the step, as in #459 to #466.

Checked before planning (on staging at a5ba063):
- No step after a checkout runs `git`. The only token use is
  `download-artifact`'s `github-token: ${{ github.token }}` input, which
  reads the token from the expression, not from git's stored login.
- The scripts these run (`measure-reviewer.js`, `collect-answers.js`,
  `score-decider.js`) don't start `git` or any other program.
- No git dependencies in `backend/package-lock.json`.

How we'll know it worked: this PR changes both files, so both workflows run
on it by themselves (their `pull_request` paths): `measure-small-models` (4
jobs, about an hour) and `score-decider` (about 4.5 hours). They get past
checkout and finish as before. Free GitHub runners, nothing paid, no keys.
Neither is a required check, so merging doesn't wait for them.
`score-decider` cancels a run in progress on each new push
(`cancel-in-progress: true`), so the build, Audit C and the scan all happen
before the first push, and nothing more is pushed while it runs unless a
fix needs it.

## What changes

- `measure-small-models.yml` (1 checkout), `score-decider.yml` (2): a comment
  above the step, then `with:` and `persist-credentials: false`.
  `actions/checkout@v7` and everything else stay.
- `backend/tests/checkoutsKeepNoToken.test.ts`: the two files join its
  list, test first (red before the change). Neither has a script-only
  checkout. Its header comment says "hold secrets" today: it changes to
  cover workflows with none, and names this plan.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Same code per checkout (no `ref`/`fetch-depth`; `@v7` kept) | Diff; test || ✅ diff (+3, +6 lines, comment and setting only); test: 3 checkouts, sparse 0 |
| Job and step names, matrix, triggers, paths, inputs, concurrency, permissions, timeouts | Diff touches only checkout steps || ✅ `git diff --stat`; Audit C read every line |
| `score` can still download answer files, from its own run or an earlier one | `github-token` input untouched (`download-artifact` takes the token from it, not from git). This PR's run checks its own run only; the earlier-run path (`answers_from_run`) is the owner's hand run, if wanted || ✅ `github-token` input untouched (Audit C, `score-decider.yml:184`); earlier-run path left to the owner |
| Which secrets each step holds (none) | No `env:` touched || ✅ no `env:` touched |
| Backend tests and typecheck | Full run; this PR's CI || ✅ 3013/3013, typecheck clean; CI on the PR |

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
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 1 nit / 2 older | The nit taken: the plan no longer calls these "the last two" (`ask-hosted-soften.yml` keeps the token next to Cloudflare keys). Older, for the owner: that workflow needs the same fix; `ask-hosted-split`, `check-cloudflare-keys` and `scan-plugins` already set it but aren't in the test's list. Each removed setting (on copies) failed the test |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 5 nits / 0 older | All 5 taken: (1) one push only, since `score-decider` restarts on each push; (2) the download row reworded: this PR's run only checks its own run; (3) the test's header comment updated; (4) the tools table filled in; (5) the scan step named |

## The owner's OKs

- Plan: Dec 15, 2026, in the chat ("OK plan and scan").
- Scan: Dec 15, 2026, in the chat ("OK plan and scan").
