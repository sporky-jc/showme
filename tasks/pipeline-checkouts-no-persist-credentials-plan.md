# Plan: the deploy pipeline and the PR preview keep no token on disk

Branch `claude/pipeline-checkouts-no-persist-credentials`, off staging at
9af9ece (#461). Part 2 of 2 for the rest of the workflows (the owner's
choice, Dec 14: "two PRs"), kept apart because these two run on every pull
request or merge, and one deploys staging. Part 1 (six hand-run and
scheduled workflows) is `claude/scheduled-checkouts-no-persist-credentials`.
The same fix as #459 and #462.

## Size

Big, because it changes `.github/workflows/test-and-deploy-staging.yml` (the
staging deploy) and `qawolf-pr-preview.yml`, in jobs whose steps hold
staging's deploy secrets, the QA Wolf key and the test-login key.

## Goal

Every `actions/checkout` step in the two stops keeping the job's
`GITHUB_TOKEN` on disk for later git commands, so the steps that hold secrets
can't read it there.

| Workflow, job | Runs on | Secrets later in the job |
|---|---|---|
| `test-and-deploy-staging.yml`, `backend` | every PR, push to staging | none (only the token itself; included so every checkout in the file follows one rule) |
| `test-and-deploy-staging.yml`, `client` | every PR, push to staging | none (as above) |
| `test-and-deploy-staging.yml`, `deploy_staging` | push to staging, by hand | staging Firebase service account, JWT secret, database, Turnstile, worker key, Groq, Cloudflare (written to `.env`, then `firebase deploy`) |
| `test-and-deploy-staging.yml`, `qawolf` (sparse: `.github/scripts`) | after a staging deploy | QA Wolf key, test-login key |
| `qawolf-pr-preview.yml`, `qawolf_preview` (sparse: `.github/scripts`) | every PR (acts only with the `qa-wolf` label, outside quiet hours) | QA Wolf key, test-login key |

Fix: `persist-credentials: false` under each of the five checkouts' `with:`
(a new `with:` for the three full checkouts; one more line for the two that
already have `sparse-checkout`), with a one-line comment above each step, as
in #459 and #462.

Checked before planning (on staging at 9af9ece):
- The only `git` in either file is `git ls-remote` against the public repo
  URL, in "Still the newest merge?" (a job with no checkout) and "Stop if a
  newer merge is on staging" (before `deploy_staging`'s checkout). Neither
  uses a stored login ("No login needed: the repository is public").
- `google-github-actions/auth`, `firebase deploy` and
  `qawolf/notify-qawolf-on-deploy-action` take their credentials from their
  own inputs and env, not git's stored login.
- Nothing in `backend`, `client/src`, `client/vite.config.ts` or
  `.github/scripts` starts `git`.
- No git dependencies in either lockfile, so `npm ci` needs no git login.
- No existing test reads these two files' checkout steps.

How we'll know it worked: the PR's own CI runs `test-and-deploy-staging.yml`'s
`backend` and `client` jobs with the new checkouts, so those two are proven
before merge. `deploy_staging` and `qawolf` run after the merge, on the push
to staging: the check after merge is that run's "Deploy backend to staging"
and "Test staging with QA Wolf" jobs. `qawolf-pr-preview.yml` acts only on a
PR with the `qa-wolf` label outside quiet hours (CLAUDE.md). The owner
chooses whether Claude labels this PR outside quiet hours to prove that job
before merge (one QA Wolf run), or the next labeled PR is the check.

## What changes

- `test-and-deploy-staging.yml` (4 checkouts) and `qawolf-pr-preview.yml`
  (1): per checkout, a comment above the step, then `with:` (if new) and
  `persist-credentials: false`. `actions/checkout@v7`, `sparse-checkout` and
  everything else stay.
- New `backend/tests/pipelineCheckouts.test.ts`, test first: in both files,
  every step that uses `actions/checkout` uses `@v7` and sets
  `persist-credentials: false`; their number equals the number of
  `actions/checkout` lines in the file; and the two script checkouts keep
  `sparse-checkout: .github/scripts`. A separate file so it can't conflict
  with #462 or part 1 (folding the near-copy test files into one is an
  optional follow-up once all are merged).

## Not in this change (older)

`measure-small-models.yml` and `score-decider.yml` (2 checkouts) also keep the
token on disk, but no step there holds a secret. `sense-words.yml` and
`promote-production.yml` push with it, so they keep it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Each checkout gets the same code (`sparse-checkout` kept; no `ref` or `fetch-depth` change; `actions/checkout@v7` pin kept) | Diff adds only a comment, `with:` (where new) and `persist-credentials: false`; new test || ✅ diff (no `ref`/`fetch-depth`; `@v7` kept); test: `persist-credentials` on all 5, sparse count 1 per file |
| Job and step names (QA Wolf and branch protection may key on "Backend tests", "Client checks", "Deploy backend to staging", "Test staging with QA Wolf", "Test PR preview with QA Wolf"), order, triggers, `needs`, `if`, concurrency, permissions, timeouts | Diff touches only checkout steps || ✅ diff touches only checkout steps |
| The "newest merge" checks still read staging's tip | Their steps are untouched and run without a checkout (diff) || ✅ untouched; run before or without a checkout (diff) |
| The deploy's credentials (Google auth, `.env`) | Their steps are untouched (diff) || ✅ untouched (diff) |
| QA Wolf quiet hours and labels | `qawolf-pr-preview.yml`'s "Quiet hours?" step and `if:` untouched; no label added || ✅ "Quiet hours?" and `if:` untouched; the label is the owner's choice |
| Which secrets each step holds | Diff touches no `env:` || ✅ no `env:` touched |
| Backend and client CI | The PR's own "Backend tests" and "Client checks" pass with the new checkouts || (the PR's CI) |

## Tools

| Job | Tool |
|---|---|
| Check | No screen. The PR's own CI exercises `backend` and `client`; the deploy and QA Wolf jobs are checked after merge |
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
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 4 nits / 1 older | Taken: (1) the test also checks the two script checkouts keep `sparse-checkout`; (3) the later fold into one test file noted. For the owner: (2) label this PR `qa-wolf` outside quiet hours to prove the preview job before merge. Already true: (4) the two no-secret workflows listed |
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 2 nits / 1 older | (1) Fixed: the sparse check counts script-only checkouts per file (it could pass on none). (2) List ticked; the `ref`/`fetch-depth` row's proof is the diff. Also from part 1's Audit C: steps are split at every `- `, so an unnamed step's lines never count for a checkout. Older: "re-labelling" (British) in a `qawolf-pr-preview.yml` comment this PR doesn't touch |

## The owner's OKs

- The change, in two PRs (this is part 2): Dec 14, 2026, in the chat ("two PRs as you suggested")
- Plan: Dec 14, 2026, in the chat ("OK both, scan, label"). The `qa-wolf` label on this PR, outside quiet hours: yes ("label").
- Security scan ("scan changes", low): Dec 14, 2026, in the chat ("scan")
- Mockup: none (no screen)
