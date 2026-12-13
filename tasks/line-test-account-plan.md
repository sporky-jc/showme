# Plan: the line test's big-helper asks move to the test account

Item 2 of `tasks/after-week-plan.md`. The owner chose the test account (call
a, Dec 13).

## Size

Big: `backend/reviewer/hosted.ts`, the staging deploy workflow
(`.github/workflows/test-and-deploy-staging.yml`, which reads secrets) and
`.github/scripts/reviewer-env.sh`. All are on CLAUDE.md's scan list.

## The problem

Made-up line-test kids' sentences ask the big helper on the **sense** account
(`lineTestAccount`, `hosted.ts:88-92`), "temporary" since Dec 7
(`midweek-line-test-plan.md:18,59,143`; `stage4-summary.md:107`). That account
is shared with the sense tagger on staging (2,500 Neurons a day) and
production (500), and with the weekly tagger measure (about 6,900 on
Sundays). So the line test is held to 30 asks a day and none on Sundays.

Since Dec 12 the **test** account is its own account. The key check showed all
three pairs work and are different (run 49004499921). Only the hurt-split
check uses it on purpose (about 6,500 Neurons on the 3rd of each month), and
measure-tagger and judge-sense-sets fall back to it if the sense keys are ever
missing.

## Goal

Line-test sentences ask the big helper on the test account; every other
sentence uses the main account, as now. Production never gets the test keys.

How we'll know it worked after merge: the next line test (`line-test.yml`,
put then report then clear) logs "hosted model on the line test's account"
with asks, and the sense tagger's numbers don't move.

## What changes

- **`.github/scripts/reviewer-env.sh`:** prints `CLOUDFLARE_TEST_ACCOUNT_ID`
  and `CLOUDFLARE_TEST_AI_TOKEN` only when both are given and in shape (the
  same checks as the sense pair: 32 hex characters; 20 to 200 of
  `A-Za-z0-9_-`). It warns, and prints neither, when they're out of shape.
  The header lists them as "staging only: the line test's big-helper asks".
- **`.github/workflows/test-and-deploy-staging.yml`:** the "Write runtime
  settings (.env)" step passes the two test secrets. `promote-production.yml`
  doesn't change, so production's `.env` never has them.
- **`backend/reviewer/hosted.ts`, `lineTestAccount`:**
  - reads `CLOUDFLARE_TEST_ACCOUNT_ID` and `CLOUDFLARE_TEST_AI_TOKEN`
    instead of the sense pair;
  - still only on staging's practice database, never production's
    (`DATABASE_NAME`);
  - refuses the test account if its id equals the main account's or the
    sense account's (those are someone else's allowance), as the hurt-split
    check does;
  - no Sunday rule (that was the sense account's weekly measure), but no
    asks on the 3rd of the month (UTC), the monthly hurt check's day;
  - keeps 30 asks a day and 3 a run (`HOSTED_TEST_PER_DAY`,
    `HOSTED_TEST_PER_RUN`). The sum: 30 × about 90 = about 2,700 Neurons,
    and with the hurt check's 6,500 on another day there's no overlap.
  - The comments drop "TEMPORARY" and say what the account is now.
- **`backend/index.ts`:** the comment "(temporary, the sense account)"
  becomes "the test account".
- **Comments and docs** that name the test account's users, so the next
  reader sees the line test there:
  - `ask-hosted-split.yml`, `measure-tagger.yml`, `judge-sense-sets.yml`,
    `check-cloudflare-keys.yml`;
  - `docs/model-change-checklist.md` (the hosted model's account: "test for
    line-test kids").
- **`backend/tests/reviewerHosted.test.ts`:** tests first.
  - The test pair is read, and the sense pair alone doesn't start the line
    test.
  - Production's database is refused; so is no database.
  - A test id equal to the main or sense id is refused.
  - A Sunday is allowed; the 3rd of the month isn't.
  - The cap numbers are unchanged.
- **A `reviewer-env.sh` test**, like the other `.github/scripts` tests:
  - both test values in shape print both lines;
  - one missing prints neither;
  - a bad shape warns and prints neither;
  - no secret value appears in the warning.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every sentence but a line-test kid's uses the main account | `askHosted` unchanged; the `index.ts` call unchanged apart from its comment | |
| Production never gets or uses the test keys | `promote-production.yml` unchanged (diff); `lineTestAccount` refuses production's database (test) | |
| The test account is never the main or sense account by another name | The refusal and its tests | |
| The sense tagger and the hurt check keep their accounts | `tagger/settings.ts` and `eval/hurtSplit.ts` unchanged (diff) | |
| The line test's caps stay 30 a day, 3 a run | Tests pin the numbers | |
| No secret value printed in the deploy log | `reviewer-env.sh` prints only `KEY=value` lines into `.env`, never echoes a value; its test checks the warnings | |
| Backend tests pass | `npx vitest run` | |

## Notes

- **The keys only reach staging at its next deploy.** The deploy after this
  merges carries them: `.env` is written each deploy.
- **The line test is off until then:** `line-test.yml` runs only when the
  owner starts it.
- **The older risk is unchanged:** any pushed branch can dispatch an edited
  workflow that reads secrets (a GitHub Environment later).

## Tools

Defaults (Big): Audit A, the owner's OK, tests first, Audit C at high, and
Claude Security "scan changes" at low (workflows, `backend/reviewer`) with the
owner's words.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Start: "Start item 2, the line-test account" (Dec 13); call (a), the test
  account, OK'd with the roadmap.
- Plan:
- Security scan:
