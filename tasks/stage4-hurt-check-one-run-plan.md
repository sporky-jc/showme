# Plan: run the whole hurt-split check once, on the test account

> **Changed Dec 12 (the owner):** "It's a separate account, use the test
> account." The run uses `CLOUDFLARE_TEST_*`, a separate Cloudflare account
> that nothing else uses while the sense keys are set (the tagger measure
> and the sense-set judge only fall back to it if they're missing), not the
> main account (`CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_AI_TOKEN`, the AI
> reviewer's on staging and production). So the production check, the
> main-account workflow list and the owner's call (a) are no longer needed:
> nothing real competes for the test account. Read "main" below as the
> earlier design; the code and the workflow say "test".

Branch `claude/stage4-hurt-check-one-run`, off staging after #422.

## Size

Big, because it changes a workflow's secrets (`.github/workflows/
ask-hosted-split.yml`: which Cloudflare account it may use) and the check's
guards (`backend/reviewer/eval/hurtSplit.ts`, the script).

## Goal

The owner wants the quiet-signs check (#422) done in one go, not over two
UTC days (Dec 12: "use the other one, and do all today right now since no
one is using it"). Today the check runs one part a UTC day, never on a
Sunday (UTC), on the sense account only, at most 40 asks: so day 1 is
Sunday 4:05pm PT and day 2 Monday 4:05pm PT.

After this: one run, both parts in order (hurt, then put-down with the
baseline), on the **main** Cloudflare account, at most 80 asks, on a day of
the owner's choosing, with guards that keep real worry checks safe.

How we'll know it worked: one run's summary with both parts, read against
#422's bars.

## Who uses the main account (from the code, A1; superseded: the run uses the test account)

- **The backends' 10-minute job** (`backend/index.ts`), staging and
  production, only when that backend's `REVIEWER_MODE` is "suggest": the
  old reviewer (10 sentences a run, about 90 Neurons each, no daily cap)
  and the review line's big-helper asks (`HOSTED_PER_DAY`, default 100 over
  a rolling 24 hours, counted in each backend's own database). With
  "off", a backend makes no main-account asks. **Production is off**
  (`stage4-summary.md`; the owner, Dec 12), so today the only competition
  is staging's practice data, and only while `STAGING_REVIEWER_MODE` is
  "suggest".
- **Class week** on staging feeds made-up kids into staging's line and old
  reviewer, which ask on main; a tick does nothing unless a week is
  planned (the Stage 4 kids were cleared Dec 10).
- **Workflows, all run by hand:** `measure-reviewer`, `seed-staging`,
  `sense-words` (its Sunday schedule is off). `judge-sense-sets` and
  `measure-tagger` only if the sense secrets are missing. The tagger and
  line-test sentences never use main. No scheduled workflow uses main.
- Running out: the run stops at the first "out of Neurons"; a real worry
  that can't be asked waits an hour and reaches the teacher unconfirmed.

Budget: main's free 10,000 Neurons a day (reset at midnight UTC); the run
needs about 72 asks (6,500), capped at 80 (7,200), leaving about 2,800 for
staging that UTC day.

## What changes

1. **The workflow** (`ask-hosted-split.yml`):
   - inputs `account` (`sense`, the default, or `main`) and `part`
     (`hurt`, `put-down`, or `both`, which is allowed only with `main`);
   - `run-name: Hurt-split (${{ inputs.account }}, ${{ inputs.part }})`;
   - two `Ask` steps, each with an `if:` on `inputs.account`, each passing
     only its own account's two secrets at step level (never job level, no
     `&&`/`||` secret expressions);
   - still staging only, first attempt only, `permissions: contents: read,
     actions: read`;
   - with `main`: refuses if `vars.PRODUCTION_REVIEWER_MODE` (passed as an
     env var, tested in bash) is anything but unset or exactly `off`; if
     this check ran at all this UTC day; or if `measure-reviewer.yml`,
     `seed-staging.yml` or `sense-words.yml` ran this UTC day. No Sunday
     rule for `main` (it protects the sense account's Sunday tagger
     measure; if `sense-words` turns its Sunday schedule back on, bring it
     back for `main`);
   - with `sense`: as today.
2. **`runSettings` / the script:** the account from a fixed list; reads
   `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_AI_TOKEN` only for `main`, the
   sense pair only for `sense` (A2: no refusal of both pairs; a test that
   both pairs plus "main" gives the main keys); `both` only with `main`;
   the cap 80 for `main`, 40 for `sense`.
3. **`runHurtSplit`:** `both` runs the hurt rows, then the put-down rows,
   then the "danger" baseline last, under one cap, so a cap or a stop can
   only take baseline asks; the report shows each part's bars on its own
   lines.

## The owner's call (superseded: the test account needs no production check)

(a), chosen Dec 12: the owner's word that production's big helper isn't in
use, and the workflow's check of `PRODUCTION_REVIEWER_MODE`. The variable is
copied into production only at promote time, so it can differ from what
production is running: the owner's word stands beside it. (b), the staging
database, is dropped: it says nothing about production and would add a
database login next to the main token. Before the run: no class week
planned on staging.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The default run (sense account, one part, cap 40, the guards) | `runSettings` tests unchanged in meaning; the workflow's default inputs | ✅ |
| The main account (the AI reviewer's) never used | no main keys in the workflow; a test that "main" is refused and the main keys alone don't start a test run | ✅ |
| One account's keys only, per run | two steps with `if:`, each with its own pair (read in review); a `runSettings` test with all three pairs | ✅ |
| The test account is its own | the guard refuses unless the test id is set and isn't the sense one (true/false only) | ✅ |
| What's asked, the report, the bars | the runner's tests | ✅ |
| No database access | the workflow passes no database secret | ✅ |
| Nothing live changes | the check code is imported only by its script and its tests | ✅ |

## Tools

| Job | Tool |
|---|---|
| Security | "scan changes" (low), in the owner's words (`.github/workflows`, `backend/reviewer`) |

## Build check (Dec 12)

- `runSettings(part, env, now, account = "sense")`: the default and its
  tests unchanged in meaning; "test" reads only `CLOUDFLARE_TEST_*`, allows
  "both" and any day, cap 80; "main" is refused.
- `runHurtSplit("both")`: hurt, then put-down and the baseline, one cap; a
  stop in the hurt rows leaves the rest "not asked" (tests); the report has
  both parts under their own headings.
- The workflow: `account` and `part` inputs, `run-name`, inputs checked
  first, the test account checked to be set and not the sense one, two Ask
  steps each with only its own account's keys and `HURT_SPLIT_ACCOUNT`.
  The guard tried with a fake GitHub: test + both runs; refused for main,
  sense + both, the test account unset or the sense one, another branch, a
  re-run, a failed listing, and a second test run that day.
- The check code is imported only by its script and its tests: nothing live
  changes. All 2,835 backend tests pass; type check clean.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 1 important (who uses main was wrong: each backend's line is capped on its own, the old reviewer has no cap; class week asks on main), 6 nits (the variable is right but only copied at promote time; drop (b); the guard can't tell which account an earlier run used; keep the accounts' secrets apart and test it; `both` only with main; no Sunday rule for main), notes (budget; a simpler sense-account run; timing; an older risk: any pushed branch can dispatch an edited workflow that reads repository secrets, for a GitHub Environment later; the scan is required) | Rewritten from the code; (b) dropped; `run-name` plus "ran at all today" for main; two steps with `if:`, step-level secrets, a refusal and a test for both pairs; `both` only with main, the baseline last; no Sunday rule for main, with the note to bring it back |
| A2 | fixes check | 1 important (refusing "both pairs present" clashed with a deliberate test and couldn't catch the real risk), nits (how the script learns the account; the Sunday rule lives in `runSettings`; where `PRODUCTION_REVIEWER_MODE` is defined; staging's old reviewer has no cap; one wrong dispatch burned the day), notes (`run-name` is valid; step-level secrets are sound; a stop can land anywhere, only a cap is limited to the baseline; more must-not-change rows) | Refusal dropped: `runSettings` reads only the told account's pair (test: both pairs plus "main" gives the main keys; the old test kept); `HURT_SPLIT_ACCOUNT` fixed in each step's own `env:`; the Sunday rule only for sense in `runSettings` (test); inputs checked first in the guard step; an earlier run counts only if its Ask step for that account ran (a refused run spent nothing), so a sense run doesn't block main and back; where the variable is defined couldn't be checked from here (GitHub blocks it): unset reads as off, beside the owner's word; staging's reviewer left to the stop on "out of Neurons" (no kids waiting since Dec 10) |
| C1 | code review (high) | 2 important (a failed runs listing let a second main run through; a re-run hid the earlier attempt that asked), nits (steps of a queued job, a cancelled-before-start step; where the variable lives; the Sunday comment; the other main workflows don't check for this one; a stale comment and test title; the shared cap, a stop in the put-down rows and the both report untested; stale plan rows; the plan's OK before merge) | The runs listing failing stops the step; jobs read with `filter=all`; only a step that started counts; queued jobs read safely; comments and titles fixed; tests for the shared cap, a stop in the put-down rows and the both report's words; plan rows fixed. For the PR: where the variable lives couldn't be checked; don't run the other main workflows that day. The owner's OK on the plan is still needed before merge |
| C2 | fixes check | 0 important; nits (the stop test loose; the tagger measure's fallback is sense, then test, then main; plan wording) | The stop test pins where it stopped; the comment; plan wording |
| — | the owner's change | "use the test account" (Dec 12) | `account` is `sense` or `test`; the test step passes only `CLOUDFLARE_TEST_*`; no main keys anywhere in the workflow; the production check and the main-account workflow list removed; a test that "main" is refused and the main keys alone don't start a test run; the guard tried with a fake GitHub (test + both runs; main, sense + both, a second test run that day, a failed listing are refused) |
| C3 | the switch's check | 1 important (the repo's comments said the test account is the sense one under an older name; if so, a test run would skip the sense guards), nits (the fallback workflows; the plan's live sections still said main) | The owner says they're separate; the guard now checks it on every test run (only "true"/"false", never an id) and refuses if the test id is unset; the two workflows' "earlier name" comments corrected (comments only); a line on the fallback workflows; the plan's sections updated or marked superseded |
| Scan | Claude Security "scan changes" (low) at 77cbbe3: 7 files, 440 lines | 0 findings, verified (one researcher, no candidates for the panel) | Nothing to fix |

## The owner's OKs

- Start: "start that pull request" (Dec 12).
- The call: "Go with option a, production isn't using it" (Dec 12): the
  owner's word that production's big helper isn't in use; the workflow
  refuses unless production's reviewer setting says it's off.
- Plan: "OK the one-run plan" (Dec 12), with the test account.
- Security scan: "Scan the one-run change, I understand it may take a while
  and use tokens" (Dec 12).
