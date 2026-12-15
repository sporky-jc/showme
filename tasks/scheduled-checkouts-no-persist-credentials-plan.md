# Plan: six hand-run and scheduled workflows keep no token on disk

Branch `claude/scheduled-checkouts-no-persist-credentials`, off staging at
9af9ece (#461). Part 1 of 2 for the rest of the workflows (the owner's choice,
Dec 14: "two PRs"). Part 2, the deploy pipeline and the PR preview, is
`claude/pipeline-checkouts-no-persist-credentials`. The same fix as #459 and
#462.

## Size

Big, because it changes six files in `.github/workflows`, in jobs whose steps
hold the staging or production database login, Cloudflare and Groq keys, or
the QA Wolf key.

## Goal

In each of the six, every `actions/checkout` step stops keeping the job's
`GITHUB_TOKEN` on disk for later git commands, so the steps that hold secrets
can't read it there.

| Workflow | Runs | Checkouts | Secrets later in the job | The token can |
|---|---|---|---|---|
| `class-week.yml` | schedule, by hand | 1 | staging database | read code |
| `scribbles-watch.yml` | by hand | 1 | staging database | read code, **write issues** |
| `shadow-report.yml` | by hand | 2 (staging, production jobs) | staging database; **production** database | read code |
| `measure-reviewer.yml` | by hand | 1 | Cloudflare, Groq | read code |
| `seed-staging.yml` | by hand | 1 | staging database, Cloudflare | read code |
| `refresh-qawolf-test-pass.yml` | schedule, by hand | 1 (sparse: `.github/scripts`) | QA Wolf key, test-login key | read code |

Fix: `persist-credentials: false` under each checkout's `with:` (a new `with:`
where there is none; one more line where `refresh-qawolf-test-pass.yml`
already has `sparse-checkout`), with a one-line comment above the step, as in
#459 and #462.

Checked before planning (on staging at 9af9ece):
- No step after a checkout runs `git` in any of the six. The repo's only
  `git` calls in workflows are `git ls-remote` in the deploy pipeline (part
  2, before its checkout) and `sense-words`/`promote-production` (left
  alone: they push).
- `scribbles-watch.yml`'s issue step passes `GH_TOKEN: ${{ github.token }}`
  itself; `gh` doesn't read git's stored login.
- No code these six workflows run starts `git` or any other program (their
  backend scripts and `.github/scripts/test-login-pass.mjs` don't import
  `child_process`).
- No git dependencies in either lockfile, so `npm ci` needs no git login.
- No existing test reads these six files.

How we'll know it worked after merge: each workflow's next run gets past its
checkout and main step as before. `class-week` and `refresh-qawolf-test-pass`
run on a schedule; the others only by hand (the owner's call). Not run by
Claude: they touch databases, spend Neurons or change QA Wolf.

## What changes

- The six workflow files: per checkout, a comment above the step, then
  `with:` (if new) and `persist-credentials: false`. `actions/checkout@v7`,
  `sparse-checkout` and everything else stay.
- New `backend/tests/scheduledCheckouts.test.ts`, test first: in each of the
  six files, every step that uses `actions/checkout` uses `@v7` and sets
  `persist-credentials: false` (as #462's test does), and the number of such
  steps equals the number of `actions/checkout` lines in the file, so a
  checkout without a `- name:` can't slip past; and
  `refresh-qawolf-test-pass.yml`'s checkout keeps
  `sparse-checkout: .github/scripts` (from Audit A on part 2). A separate file so
  it can't conflict with #462 or part 2. Once all three are merged, folding
  them into one test is a small follow-up.

## Not in this change (older)

`measure-small-models.yml` and `score-decider.yml` (2 checkouts) also keep the
token on disk, but no step there holds a secret, so there's little to gain.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Each checkout gets the same code (`sparse-checkout` kept where it is; no `ref` or `fetch-depth` change; `actions/checkout@v7` pin kept) | Diff adds only a comment, `with:` (where new) and `persist-credentials: false`; new test || ✅ diff (no `ref`/`fetch-depth`; `@v7` kept); test: setting on all 7, sparse count 1 in `refresh-qawolf-test-pass` |
| Step names, order, triggers, schedules, permissions, concurrency, timeouts | Diff touches only checkout steps; `git diff --stat origin/staging...` lists only the six workflows, the new test and this plan || ✅ `git diff --stat`: only the six workflows, the test and this plan; only checkout steps |
| `scribbles-watch.yml`'s issue step keeps its token | Its `GH_TOKEN` line is untouched (diff) || ✅ `GH_TOKEN` line untouched |
| Nothing after checkout needs git's stored token | Read every later step of all six; no git dependencies; nothing starts `git` || ✅ every later step read; Audits A and C agree |
| Which secrets each step holds | Diff touches no `env:` || ✅ no `env:` touched |
| Backend tests and typecheck | `npm test`, `npm run typecheck` in `backend`; CI on the PR || ✅ 2990/2990, typecheck clean; CI on the PR |

## Tools

| Job | Tool |
|---|---|
| Check | No screen. The workflows aren't run; the tests and a read of every later step stand in |
| Security | `claude-security` "scan changes", low, on the branch: required before asking for a merge (CLAUDE.md); with the owner's words |

Otherwise the playbook's defaults:

| Job | Default |
|---|---|
| Plan | `planning-and-task-breakdown`, written to the plan file |
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review`, run by a fresh agent (high for Big) |
| Security | `claude-security` "scan changes", low |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 3 nits / 1 older | All 3 taken: (1) the `child_process` claim narrowed to code these six run; (2) the test also matches the count of `actions/checkout` lines; (3) a `git diff --stat` check on the file list. Older: `measure-small-models.yml`, `score-decider.yml` (no secrets) listed |
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 4 nits / 0 older | (1) Fixed: the sparse check counts script-only checkouts per file (it could pass on none). (2) Fixed: steps are split at every `- `, so an unnamed step's lines never count for a checkout. (3) Left, for the owner: the `@v7` pin is checked on purpose (as in #462), so a Dependabot bump needs a hand edit. (4) Done: list ticked, Audit C and the scan logged |
| 1 | Security: `claude-security` "scan changes", low, at 8d399b3 vs `origin/staging` | 0 findings (verified; 1 of 1 researchers returned) | Nothing to fix. The later commit only changes the test and this plan |

## The owner's OKs

- The change, in two PRs (this is part 1): Dec 14, 2026, in the chat ("two PRs as you suggested")
- Plan: Dec 14, 2026, in the chat ("OK both, scan, label").
- Security scan ("scan changes", low): Dec 14, 2026, in the chat ("scan")
- Mockup: none (no screen)
