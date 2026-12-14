# Plan: the hurt-split check runs its built script, not `npx tsx`

Branch `claude/loving-goodall-gkmbdv`, off staging at d335d08 (#453).

## Size

Big, because it changes `.github/workflows/ask-hosted-split.yml`, in the
steps that hold Cloudflare keys.

## Goal

The two keyed steps of the Hurt-split check ("Ask (sense account)" and "Ask
(test account)") run code that's already in the job, so nothing is fetched
from npm while the keys are in the environment.

Why: today both run `npx tsx scripts/ask-hosted-split.ts "$PART"`. `tsx`
isn't in `backend/package.json`, and the lockfile has it only as an optional
peer of Vite (no `node_modules/tsx` entry), so `npx` downloads the newest
`tsx` from npm at run time and runs it with `CLOUDFLARE_SENSE_*` or
`CLOUDFLARE_TEST_*` set. A bad `tsx` release would get those keys.

The fix, as `score-decider.yml` already does: a "Build" step
(`npm run build --prefix backend`, which writes `backend/lib`) after
"Install Dependencies" and before the ask steps, with no keys; then each ask
step runs `node lib/scripts/ask-hosted-split.js "$PART"` (working directory
`backend`, as now).

Checked before planning: `npm ci && npm run build` in `backend` writes
`lib/scripts/ask-hosted-split.js`, and `node --check` accepts it. The script
imports only `node:fs` and `../reviewer/*.js` (built next to it in `lib/`),
reads no files by path, and takes `$PART` as `process.argv[2]`, so it runs
the same from `lib/`. The build is `tsc -p tsconfig.build.json` with
`noCheck` (types are only removed), so a type error can't stop it here; CI's
typecheck catches those on every pull request.

How we'll know it worked after merge: the next run (the monthly one on Jan 3,
or a hand run if the owner chooses) shows a "Build" step and an ask step
whose log has `node lib/scripts/ask-hosted-split.js`, and no `npx` download.
Not run by Claude: a run spends Cloudflare Neurons.

## What changes

- `.github/workflows/ask-hosted-split.yml`: a "Build" step after "Install
  Dependencies"; both ask steps run `node lib/scripts/ask-hosted-split.js
  "$PART"`. Comments only where they explain the new step.
- `backend/tests/hurtSplit.test.ts` ("the monthly run's workflow"), test
  first: the ask job's step names are exactly the expected list ("Build"
  before both ask steps); both keyed steps run
  `node lib/scripts/ask-hosted-split.js "$PART"`; no non-comment line of the
  ask job runs `npx` or `tsx`; the Build step holds no `secrets.`.

Not in this change (listed for the owner, "older"): `sense-words.yml`,
`judge-sense-sets.yml` and `measure-tagger.yml` also run `npx tsx` (with
keys in at least some of those steps). Each can be its own small pull
request.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Step names "Ask (sense account)" and "Ask (test account)" (the once-a-day guard finds earlier runs by these exact names); the new step is "Build", which the guard never counts | New test: the ask job's step names equal the expected list exactly (no existing test names them) || ✅ test asserts the exact list |
| Each account's keys only in its own step; the Build step has no `env` and no secrets | Diff; new test: the Build step has no `secrets.` || ✅ diff; test: no `secrets.` or `env:` in Build |
| The guard step, inputs, schedule, concurrency, permissions, timeouts and the report job | Diff touches nothing outside the steps between "Install Dependencies" and the ask steps' `run:` lines; existing workflow tests pass || ✅ diff touches only Build and two `run:` lines; workflow tests pass |
| The script's behavior: same argument (`$PART`), same `HURT_SPLIT_ACCOUNT`, same working directory | Diff; `node --check lib/scripts/ask-hosted-split.js`, and importing only the modules it uses (`lib/reviewer/hosted.js`, `lib/reviewer/eval/hurtSplit.js`, `lib/reviewer/eval/hurtSplitSet.js`). Never `node` or `import()` of the script itself: its top level asks Cloudflare || ✅ `node --check` OK; the three modules import with no keys (62 rows) |
| Never the main account | Existing test "never uses the main account" || ✅ test passes |
| Nothing fetched at run time in the keyed steps | New test: no `npx`/`tsx` on a non-comment line of the ask job || ✅ test passes |
| Backend tests and typecheck green | `npm test` and `npm run typecheck` in `backend`; CI on the pull request || ✅ 2985/2985, typecheck clean; CI on the PR |

## Tools

| Job | Tool |
|---|---|
| Check | No "look at the page" (no screen). The workflow is not run (it spends Neurons); the build and the tests stand in |
| Security | `claude-security` "scan changes", low, on the branch (CLAUDE.md: a workflow's tokens), only with the owner's words |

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
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 4 nits / 1 older | Nits all taken into the plan: (1) no existing test names the step names, so the new test checks the exact list; (2) the behavior check never runs or imports the script itself, only the modules it uses; (3) the no-`npx` test skips comment lines; (4) dropped the "no step name starts with Ask" rule for the exact-list test. Older: `sense-words.yml`, `judge-sense-sets.yml`, `measure-tagger.yml` also run unpinned `npx tsx` (already listed) |
| 1 | Security: `claude-security` "scan changes", low, at e14c3fb vs `origin/staging` | 0 findings (verified; 1 of 1 researchers returned) | Nothing to fix |
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 3 nits / 2 older | Nit 1 fixed: the test also checks the Build step has no `env:`. For the owner: nit 2, `npm run build` compiles all of `backend`, so a syntax error in an unrelated file would stop the check (CI's typecheck guards that); nit 3, Build now counts in the 5 minutes before an ask step inside the job's 20 (it takes about 2 seconds). Older: the other three `npx tsx` workflows; `actions/checkout` leaves its token in `.git/config` during the keyed steps (`persist-credentials: false` would fix it) |

## The owner's OKs

- Plan: Dec 14, 2026, in the chat ("OK plan and scan")
- Security scan ("scan changes", low): Dec 14, 2026, in the chat ("OK plan and scan")
- Mockup: none (no screen)
