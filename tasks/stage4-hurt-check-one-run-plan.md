# Plan: run the whole hurt-split check once, on the main account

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

## Who uses the main account

The staging and production backends (`test-and-deploy-staging.yml`,
`promote-production.yml`), for the big helper's real asks (the review line,
about 100 a day at most, `HOSTED_PER_DAY`) and the reviewer; and
`measure-reviewer.yml`, `seed-staging.yml`, `sense-words.yml`,
`judge-sense-sets.yml`, `measure-tagger.yml` (some only as a fallback). Its
free allowance is 10,000 Neurons a day (about 110 asks). The check needs
about 72 (about 6,500 Neurons).

## What changes

1. **The workflow** gets an `account` choice: `sense` (default, as today)
   or `main`, and a part `both`.
   - `main` passes `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_AI_TOKEN` and
     nothing of the sense account; `sense` as today.
   - Still staging only, no re-runs, `permissions: contents: read,
     actions: read`.
   - With `main`: refuses if `measure-reviewer.yml`, `seed-staging.yml`
     or `sense-words.yml` ran this UTC day, or this check ran on `main`
     this UTC day. The Sunday rule is for the sense account (the weekly
     tagger measure) and doesn't apply to `main` unless a main-account
     workflow runs Sundays (to check).
2. **The script / `runSettings`:** accepts `both`; with `main`, a cap of
   80; reads `CLOUDFLARE_ACCOUNT_ID` / `CLOUDFLARE_AI_TOKEN` only when told
   `main`. `runHurtSplit` runs `hurt` then `put-down` in one call, one cap
   across both, and the report shows both.
3. **A guard for real worry checks (owner's call, below).**

## The owner's call

- **Is production's big helper asking anything today?** The production
  backend has the main account's keys. If its review line is on, a real
  child's worry could need the big helper while this run uses the day's
  allowance; that worry would wait an hour and reach the teacher
  unconfirmed. Options:
  - (a) the owner's word that production's review line is off (recorded
    in the plan), and the workflow refuses unless `PRODUCTION_REVIEWER_MODE`
    is unset or "off" (to check what turns the line on);
  - (b) also check staging's own hosted asks in the last hour through the
    staging database (needs `STAGING_DATABASE_ACCESS` in this workflow: a
    new secret here).
  Suggested: (a), and the run stops at the first "out of Neurons" as
  today.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The default run (sense account, one part, cap 40, the guards) | `runSettings` tests unchanged; the workflow's default inputs | |
| The sense account never mixed with main | the workflow passes one account's keys only; a test of `runSettings` | |
| What's asked, the report, the bars | the runner's tests | |
| No database access unless the owner picks (b) | the workflow's secrets | |

## Tools

| Job | Tool |
|---|---|
| Security | "scan changes" (low), in the owner's words (`.github/workflows`, `backend/reviewer`) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Start: "start that pull request" (Dec 12).
- The call: "Go with option a, production isn't using it" (Dec 12): the
  owner's word that production's big helper isn't in use; the workflow
  refuses unless production's reviewer setting says it's off.
- (pending) the plan, after its audits.
