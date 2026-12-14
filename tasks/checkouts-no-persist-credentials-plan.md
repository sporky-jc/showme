# Plan: three more checkouts keep no token on disk

Branch `claude/checkouts-no-persist-credentials`, off staging at f57b9cc
(#457). The same fix as #459 (the hurt-split check), for three of the
workflows whose later steps hold secrets: `measure-tagger.yml`,
`judge-sense-sets.yml` and `line-test.yml` (the three Audit C on #459 named). One problem (checkout keeps the
token next to secrets), one pull request; it touches none of #458's or
#459's lines.

## Size

Big, because it changes three files in `.github/workflows`, in jobs whose
steps hold Cloudflare keys or the staging database login.

## Goal

In each of the three jobs, `actions/checkout` stops keeping the job's
`GITHUB_TOKEN` on disk for later git commands, so the steps that hold secrets
can't read it there.

Why, per workflow (found by Audit C on #459):

| Workflow | The token can | Steps that run beside it on disk |
|---|---|---|
| `measure-tagger.yml` | read code, **write** actions and issues | "Measure" (Cloudflare keys, `npx tsx` from `client/`), "Switch AI highlights for kids off in staging" (`STAGING_DATABASE_ACCESS`) |
| `judge-sense-sets.yml` | read code | "Judge" (Cloudflare keys, `npx tsx` from `client/`) |
| `line-test.yml` | read code | "Run" (`STAGING_DATABASE_ACCESS`, `node lib/scripts/line-test.js`) |

`measure-tagger.yml` matters most: its token can open and close issues and
switch workflows on, and it sits on disk while code runs with the Cloudflare
keys and the staging database login.

Fix: `with: persist-credentials: false` on each "Checkout Repository" step,
as in #459, `check-cloudflare-keys.yml` and `scan-plugins.yml`.

Checked before planning (on staging at f57b9cc):
- No step after checkout runs `git` in any of the three.
- `measure-tagger.yml`'s `gh` steps ("Open, update or close the issue",
  "Keep the weekly schedule on") pass the token in their own
  `GH_TOKEN: ${{ github.token }}`; `gh` doesn't read git's stored login, so
  they still work.
- No script these three workflows run starts another program (none of them
  imports `child_process`).
- Neither `client/package-lock.json` nor `backend/package-lock.json` has git
  dependencies, so `npm ci` needs no git login.
- `actions/setup-node`'s npm cache doesn't use git's stored token.

How we'll know it worked after merge: each workflow's next run gets past
"Install Dependencies" and its main step as before, and measure-tagger's
issue and schedule steps still work. The next runs are measure-tagger's
weekly one (Sundays, 19:41 UTC) and any hand run the owner chooses. Not run
by Claude: they spend Cloudflare Neurons or touch the staging database.

## What changes

- `.github/workflows/measure-tagger.yml`, `judge-sense-sets.yml`,
  `line-test.yml`: under "Checkout Repository", a one-line comment above the
  step, then `with:` and `persist-credentials: false`.
- New `backend/tests/workflowCheckouts.test.ts`, test first: for each of the
  three files, read as text, the step that starts `Checkout Repository` uses
  `actions/checkout@v7` and sets `persist-credentials: false` (each line
  checked on its own, as in #459). A new file, so it can't conflict with
  #458's or #459's edits to `backend/tests/hurtSplit.test.ts`.

## Not in this change (older, listed for the owner)

Other workflows that also keep checkout's token on disk while later steps
hold secrets: `class-week.yml`, `scribbles-watch.yml`, `shadow-report.yml`
(database logins); `measure-reviewer.yml` (Cloudflare, Groq);
`seed-staging.yml` (database, Cloudflare); `qawolf-pr-preview.yml`,
`refresh-qawolf-test-pass.yml` (QA Wolf, test login); and the deploy
pipeline `test-and-deploy-staging.yml` (many secrets, four checkouts). Each
can be a later small PR. Left as they are: `sense-words.yml` and
`promote-production.yml` run `git push`, so they need the stored token.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Each checkout gets the same code (no `ref`, `sparse-checkout` or `fetch-depth` change), with the `actions/checkout@v7` pin kept | Diff adds only a comment, `with:` and `persist-credentials: false` per file; new test || ✅ diff: a comment, `with:`, `persist-credentials: false` per file; new test |
| Step names, order, triggers, schedules, permissions, concurrency and timeouts in all three | Diff touches only the checkout steps || ✅ diff touches only the checkout steps |
| `measure-tagger.yml`'s issue and schedule steps still get their token | Their `GH_TOKEN: ${{ github.token }}` lines are unchanged (diff) || ✅ `GH_TOKEN` lines untouched (diff) |
| Nothing after checkout needs git's stored token | Read every later step of all three; no git dependencies in either lockfile; no script starts another program || ✅ every later step read; no git dependencies; Audits A and C agree |
| Which secrets each step holds | Diff touches no `env:` || ✅ no `env:` touched |
| Backend and client tests, typecheck | `npm test` and `npm run typecheck` in `backend`; CI on the pull request || ✅ backend 2987/2987, typecheck clean; client untouched; CI on the PR |

## Tools

| Job | Tool |
|---|---|
| Check | No screen. The workflows aren't run (Neurons, staging data); the tests and a read of every later step stand in |
| Security | `claude-security` "scan changes", low, on the branch: required before asking for a merge (CLAUDE.md); the owner's words say when |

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
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 3 nits / 1 older | All 3 nits taken: (1) the `child_process` claim narrowed to these three workflows; (2) the one-PR choice and #459's "each its own PR" note named in the owner's OK; (3) the scan listed as required before a merge. Older: about 8 more workflows keep the token next to secrets, now listed under "Not in this change" (checked by hand: `git grep` of every workflow) |
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 3 nits / 1 older | Nit 1 fixed: the test checks every checkout step in each file, not only the first (and still fails on staging's `line-test.yml`). Nits 2 and 3: the list is now ticked; the scan waits on the owner's "Yes". Older: the same as Audit A's, already listed |

## The owner's OKs

- The change: Dec 14, 2026, in the chat ("fix the other three persist-credentials workflows too")
- Branch and one pull request for all three: Dec 14, 2026, in the chat ("OK, one PR"). Note: Audit C on
  #459 suggested "each its own small PR"; this plan makes them one, since it's
  one problem (the same setting) in three places.
- Plan: Dec 14, 2026, in the chat ("OK, one PR"). The other workflows: later, each its own PR ("Later, own PRs")
- Security scan ("scan changes", low): Dec 14, 2026, in the chat ("Yes, scan it")
- Mockup: none (no screen)
