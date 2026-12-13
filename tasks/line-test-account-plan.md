# Plan: the line test's big-helper asks move to the test account

Item 3 in the table of `tasks/after-week-plan.md` (step 2 of its order),
added to this branch so it's in the repo. The owner chose the test account
there (call a, "OK the order", Dec 13).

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
    `HOSTED_TEST_PER_RUN`): about 2,700 Neurons at most (about 3,000 at 100
    an ask). The count lives in `HostedUsage`, keyed on `test: true` over a
    rolling 24 hours, so the switch day stays within 30 too (Audit A).
  - **Sharing the account with the hurt check** (Audit A): the hurt check
    can also be run by hand on test, any day, up to 80 asks (about 7,200).
    The two together could pass 10,000 in one UTC day. Then whichever asks
    second stops with "out of Neurons", and a hurt check stopped that way
    fails its bars. Neither can see the other's asks: the hurt check's
    once-a-day guard counts only its own runs. So the rule is written where
    each is run: **don't run a line test and a hurt check on the test account
    on the same UTC day.** It goes in the headers of `ask-hosted-split.yml`
    and `line-test.yml`, and in the model-change checklist (its steps 2 and 3).
    The 3rd stays automatic: the line test makes no asks that day.
  - The comments drop "TEMPORARY" and say what the account is now.
- **`backend/index.ts`:** the comment "(temporary, the sense account)"
  becomes "the test account".
- **Comments and docs** that name the test account's users, so the next
  reader sees the line test there:
  - `ask-hosted-split.yml`, `measure-tagger.yml`, `judge-sense-sets.yml`,
    `check-cloudflare-keys.yml`;
  - `docs/model-change-checklist.md`:
    - the hosted model's account: "test for line-test kids";
    - step 3 (the line test) no longer says "the sense account ... none on
      Sundays", and adds "not the same UTC day as a hurt check on test";
    - the reference to `hosted.ts:69-77` becomes the names
      `HOSTED_TEST_PER_DAY` and `HOSTED_TEST_PER_RUN`, since line numbers move
      (Audit A);
  - `docs/ai-reviewer-setup.md`: the secrets table and the list of what the
    deploys write into `.env` name the test pair (staging only).
- **`backend/tests/reviewerHosted.test.ts`:** tests first.
  - The test pair is read, and the sense pair alone doesn't start the line
    test.
  - Production's database is refused; so is no database.
  - A test id equal to the main or sense id is refused.
  - A Sunday is allowed; the 3rd of the month isn't.
  - The cap numbers are unchanged.
- **`backend/tests/deployEnv.test.ts`** (it already runs `reviewer-env.sh`
  and checks stderr never holds a value), extended:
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
| The sense tagger and the hurt check keep their accounts | `tagger/settings.ts` unchanged; `eval/hurtSplit.ts` comments only (diff) | |
| The line test's caps stay 30 a day, 3 a run | Tests pin the numbers | |
| No secret value printed in the deploy log | `reviewer-env.sh` prints only `KEY=value` lines into `.env`, never echoes a value; its test checks the warnings | |
| Backend tests pass | `npx vitest run` | |

## Notes

- **The keys only reach staging at its next deploy.** The deploy after this
  merges carries them: `.env` is written each deploy.
- **Nothing waits to be asked when the keys arrive:** the scheduled backend
  run asks for any waiting line-test sentence, not only when `line-test.yml`
  runs (Audit A). The line test was cleared on Dec 11 (run 48932571833).
  Before the merge, a `line-test.yml` report confirms none is waiting.
- **The older risk is unchanged:** any pushed branch can dispatch an edited
  workflow that reads secrets (a GitHub Environment later). The staging deploy
  can also be started from another branch, and that branch's backend would
  now get the test pair in staging's `.env` too (Audit A: older). Also older:
  nothing guards measure-tagger's or judge-sense-sets' fallback to the test
  account.

## Build check

- **Changed as planned:** `hosted.ts` (`lineTestAccount` reads the test
  pair, refuses the main or sense id, no asks on the 3rd UTC; comments),
  `index.ts` (comment), `reviewer-env.sh` (the test pair, shape-checked,
  staging's deploy only), `test-and-deploy-staging.yml` (passes the pair),
  and the comments and docs listed.
- **Found while building and also changed:**
  - `backend/scripts/line-test.ts` refused to put a line test on Sundays.
    It now refuses on the 3rd UTC.
  - `eval/lineTest.ts`'s report line said "none on Sundays". It now says
    "none on the 3rd ... not on a day a hurt check ran on the test account".
- **Tests:**
  - `reviewerHosted.test.ts`: the old sense-account test is replaced by four:
    - the test pair, staging's database only, and the sense pair alone
      doesn't start it;
    - the main or sense id is refused;
    - a Sunday is allowed and the 3rd isn't, at both ends of the day;
    - the caps stay 30 and 3.
  - `deployEnv.test.ts`, 6 new tests:
    - both values in shape are written;
    - neither given (production): nothing written and no warning;
    - one missing, a bad id, or a quote in the token: nothing written, a
      warning, and no value in the log.
- **Unchanged (`git diff`):** `promote-production.yml`, `backend/tagger/`
  and `eval/hurtSplit.ts`.
- **Results:** all 2,882 backend tests pass; the typecheck is clean; the
  workflows parse.

- **Before merge:** the `line-test.yml` report on staging (run 49074686103,
  Dec 13) shows 0 sentences, 0 waiting. Nothing will be asked when the keys
  arrive.

## Tools

Defaults (Big): Audit A, the owner's OK, tests first, Audit C at high, and
Claude Security "scan changes" at low (workflows, `backend/reviewer`) with the
owner's words.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| A1 | plan audit | 2 important (the "no overlap" sum is wrong: the hurt check can be hand-run on test any day, up to 80 asks, and the model-change checklist runs it right before the line test; the checklist's line-test step would still say "sense account, none on Sundays", and cites line numbers that move), 4 nits (`docs/ai-reviewer-setup.md` missing; extend `deployEnv.test.ts`; waiting line-test sentences are asked by the scheduled run, not only by `line-test.yml`; the roadmap file wasn't in the repo), 1 older (the staging deploy from another branch would now get the test pair; the fallbacks are unguarded); checked: production can't get the keys, and the per-day count is safe across the switch | The same-day rule written in both workflows' headers and the checklist, with the 3rd kept automatic; the checklist's step 3 and its reference fixed; `ai-reviewer-setup.md` added; `deployEnv.test.ts` extended; a line-test report before the merge; the roadmap file added to this branch; the older ones noted |
| C1 | code review (high) | 0 important; 5 nits (the report stated the same-day rule as if the code kept it; the rule was tied to the day a line test is put, but it asks every day its sentences wait; the checklist's step 2 lacked the rule; four comments still said the sense account is shared with the line test, or that the test account is used by nothing else; a refused test account logs nothing), 1 older (the measure-tagger and judge fallbacks are unguarded) | The report says plainly that nothing stops both; the rule says "while the line test still has sentences waiting", in both workflows and steps 2 and 3; the four comments fixed (`hurtSplit.ts` and `ask-hosted-split.ts`: comments only); the silent refusal and the older one go in the pull request |
| Scan | Claude Security "scan changes" (low) at 53c0ec9: 19 files, 446 lines | 0 findings, verified (one researcher, no candidates for the panel) | Nothing to fix |

## The owner's OKs

- Start: "Start item 2, the line-test account" (Dec 13); call (a), the test
  account, OK'd with the roadmap.
- Plan: "OK the plan" (Dec 13).
- Security scan: "Scan the line-test account change, I understand it may take a while and use tokens" (Dec 13).
