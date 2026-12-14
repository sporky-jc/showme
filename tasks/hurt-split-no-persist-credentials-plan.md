# Plan: the hurt-split check's checkout keeps no token on disk

Branch `claude/hurt-split-no-persist-credentials`, off staging at f57b9cc
(#457). Separate from #458 (`npx tsx` → built script), one problem per pull
request; the two touch different lines.

## Size

Big, because it changes `.github/workflows/ask-hosted-split.yml`, the job
whose steps hold Cloudflare keys.

## Goal

`actions/checkout` in the ask job stops keeping the job's `GITHUB_TOKEN` on
disk for later git commands, so the keyed steps ("Ask (sense account)", "Ask
(test account)") can't read it there.

Why: checkout's default `persist-credentials: true` keeps the token in the
checkout's git config (or a file it points to) for the rest of the job, so
later `git` commands can use it.
Code run by the keyed steps (the script, its dependencies) could read that
token alongside the Cloudflare keys. The token is read-only here
(`contents: read`, `actions: read`), so the risk is small, but nothing needs
it. Found by Audit C on #458 ("older").

Fix: `with: persist-credentials: false` on the "Checkout Repository" step, as
`check-cloudflare-keys.yml` and `scan-plugins.yml` already do.

Checked before planning: no step after checkout runs `git` (the guard step
runs before checkout and uses `gh api` with `GH_TOKEN` in its own `env`, not
git's stored credentials); `backend/package-lock.json` has no git
dependencies, so `npm ci` needs no git login; the script and
`backend/reviewer` start no other programs. `actions/setup-node`'s npm cache
doesn't use git's stored token.

How we'll know it worked after merge: the next run (the monthly one on Jan 3,
or a hand run if the owner chooses) gets through "Install Dependencies" and
the ask step as before. Not run by Claude: a run spends Cloudflare Neurons.

## What changes

- `.github/workflows/ask-hosted-split.yml`: two lines under "Checkout
  Repository": `with:` and `persist-credentials: false`.
- `backend/tests/hurtSplit.test.ts` ("the monthly run's workflow"), test
  first: inside the step that starts `Checkout Repository` (split by
  `- name:`), match `with:` then `persist-credentials: false`. Placed right
  after "runs on the 3rd of each month", away from where #458 inserts its
  test (before "never uses the main account"), so the two don't conflict.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The checkout still gets the whole repo at the same commit (no `sparse-checkout`, no `ref`, no `fetch-depth` change), with `uses: actions/checkout@v7` unchanged | Diff: only `with:` and `persist-credentials: false` added || ✅ diff: comment, `with:`, `persist-credentials: false` only; test |
| Step names and order (the once-a-day guard counts "Ask (sense account)" / "Ask (test account)" by name) | Diff; existing tests || ✅ diff; existing tests |
| Each account's keys only in its own step; the guard, inputs, schedule, permissions, timeouts and report job | Diff touches only the checkout step; existing workflow tests pass || ✅ diff touches only the checkout step; workflow tests pass |
| Nothing after checkout needs git's stored token | Read every later step (none runs `git`); no git dependencies in `backend/package-lock.json` || ✅ read every later step; no git dependencies; Audit A and C agree |
| Never the main account | Existing test || ✅ test passes |
| Backend tests and typecheck green | `npm test`, `npm run typecheck` in `backend`; CI on the pull request || ✅ 2985/2985, typecheck clean; CI on the PR |

## Tools

| Job | Tool |
|---|---|
| Check | No screen. The workflow is not run (it spends Neurons); the tests and a read of every later step stand in |
| Security | `claude-security` "scan changes", low, on the branch (the owner said yes, Dec 14) |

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
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 3 nits / 0 older | All 3 taken into the plan: (1) the test's place is named, away from #458's insertion; (2) the test checks inside the checkout step, and the goal says "on disk", not `.git/config` (newer checkout versions may keep the token in a file the config points to); (3) the action pin `actions/checkout@v7` is on the must-not-change list |
| 1 | Security: `claude-security` "scan changes", low, at 83a0aa8 vs `origin/staging` | 0 findings (verified; 1 of 1 researchers returned) | Nothing to fix |
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 2 nits / 2 older | Nit 4 fixed: the test checks each line inside the checkout step, so another `with:` key above it won't break it. Nit 3 left: "nothing after checkout runs git" stays a by-hand row (a later git step would fail loudly on auth). Older: #458's `npx tsx` (fixed there); `measure-tagger.yml`, `judge-sense-sets.yml` and `line-test.yml` also keep checkout's token on disk next to secrets, each its own small PR |

## The owner's OKs

- The change, its own pull request on this branch: Dec 14, 2026, in the chat
- Security scan ("scan changes", low): Dec 14, 2026, in the chat ("Yes, scan it")
- Plan: Dec 14, 2026, in the chat ("yes ok the plan")
- Mockup: none (no screen)
