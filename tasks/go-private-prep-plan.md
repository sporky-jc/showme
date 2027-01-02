# Plan: get ready for a private repo

The owner's ask (Jan 1, Pacific): "Build the prep fixes now". The repo stays
public for now. These land first, so nothing breaks on the day it goes
private. Four small pull requests, each merged by itself.

## Size

Big, because 1 to 3 change `.github/workflows`. (4 is docs: Tiny.)

## Goal

On the day the repo goes private, staging still deploys, no long AI run
starts (and costs money) by itself, a production job can't start by
accident, and the VM can still get its code.

How we'll know it worked after merge: staging's own run deploys and QA Wolf
tests it (1). The other parts are only fully tried later: a promote with the
wrong word stops before anything deploys (2, the owner), no scoring run
starts on a pull request (3), and `git fetch` works on the VM (4, the owner).

## What changes

1. **The staging deploy signs in to read staging's newest commit.**
   `test-and-deploy-staging.yml`, both "newest merge" checks: the same
   `git ls-remote`, with the run's own read-only token, given to that one
   command (as `sense-words.yml` does for its push). Not the REST API: it
   could answer late, and an old answer skips a deploy.
2. **The production jobs ask for a typed word.** Once the repo is private,
   GitHub's approval click stops working (Free, Pro and Team plans).
   - `promote-production.yml`: a new input, `confirm`. The first job's first
     step stops the run unless it is exactly `PROMOTE`. Rollbacks and
     `skip-qawolf-check` runs need it too.
   - `shadow-report.yml`: the same kind of input, `PRODUCTION`, only for the
     production report, which also now runs only from `staging`. Both are
     checked in a small job of their own, before the job that holds the
     database's address.
   - `docs/what-to-do-when.md` says so.
   - Both production jobs refuse a re-run: re-running only that job would
     skip the word and deploy the old commit again.
   - It stops accidents, not a person or a Claude session who types the word.
     And other branches, `main` included, still have old copies with no word.
     Only the owner's setting stops those (see "Before the switch").
     `environment: production` stays.
3. **The long AI runs start only by hand.** `score-decider.yml` and
   `measure-small-models.yml` lose their `pull_request` trigger: free today,
   about $5 a run on a private repo, and Dependabot started many. A pull
   request that changes the questions or how the models are asked must start
   one by hand: `docs/model-change-checklist.md`, both files' top comments
   and the playbook's "Check" stop say so.
4. **Docs: getting the code once it's private.** `worker/README.md`: a
   read-only deploy key for the VM, and how to move the folders already
   there. `docs/backups.md`: sign in before the clone.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Only the newest merge deploys; if the tip can't be read, nothing deploys, with today's error | A test runs both steps' own script with a stand-in `git`: newest, older, no answer | |
| The token is never printed or kept on disk, and the jobs' permissions don't grow | The same test reads the output; the diff; the security scan; `checkoutsKeepNoToken.test.ts` | |
| Today's production approval, QA Wolf's greenlight, staging-only, sense off in production | The diff; `senseOffInProduction.test.ts` | |
| The staging shadow report needs no word | A test | |
| Starting a scoring run by hand, its inputs and its limits | `collectTimeLimits.test.ts`, `softenCheck.test.ts`; the diff | |
| The model names kept in `score-decider.yml` (`inputs.X || 'model'`) | `softenCheck.test.ts` | |
| The required checks' names ("Backend tests", "Client checks") and QA Wolf's calls | The diff | |
| The VM's steps work while the repo is still public | A deploy key works on a public repo too; the owner tries it | |

## Before the switch (the owner)

- **Must do:** GitHub Pro, and the `production` environment (Settings →
  Environments) limited to the `staging` branch, with production's secrets
  kept there. Without it, on the day the repo goes private, "Run workflow"
  from an old branch promotes with no word and no approval. Free plans don't
  have this setting on private repos.
- **Must do:** GitHub lets a run be re-run for 30 days, with its own old
  file, so runs from before these checks have no guard, and the limit to
  `staging` doesn't stop them. Go private more than 30 days after the last
  such promote and production report (both Dec 18, so after Jan 17), or
  delete those old runs first.
- Finish model scoring first, or plan for it: private runners have half the
  CPUs and memory, and the slowest reader already takes over 4 of its 5 hours
  and 20 minutes. Splitting it into more parts is a later change.
- Netlify may hold previews of commits whose author it doesn't know ("Pending
  approval"): check on the first pull request after the switch.

## Not in this plan

The owner's settings (plan, budget, environment, rules, visibility), a
replacement for CodeQL and secret scanning, and comments that say "the repo
is public": after the switch.

## Tools

Defaults. One Audit C and one security scan cover pull requests 1 to 3
together, before the first is opened.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 3 important: a re-run skips the word; old branches have no word check; a scoring run may not finish on a private runner. 7 nits. 1 older: an automatic scoring run never failed on a bad score | Re-runs refused; the environment limit is now a must-do; the checklist says so. Nits: all taken |
| 1 | C: the code, parts 1 to 4 | 0 important. 7 nits: old runs can be re-run for 30 days; tests missed some ways to switch a check off; clean-up steps for the key and the sign-in; two lines on the old approval; "or this file". 1 older: the files that call for scoring leave out `tips.ts`, `picks.ts` and `contract.ts` | All nits taken, except `measure-tagger.yml`'s comment, which waits for the switch. Older: left |
| 1 | Security scan, low, parts 1 to 4 | 0 findings | |

## The owner's OKs

- Plan: "Build the prep fixes now" (Jan 1, in chat), for the list in that
  chat: fix the staging deploy, stop scoring from starting by itself, add the
  confirm step to both production jobs, update the server guide.
