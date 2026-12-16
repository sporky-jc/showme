# Plan: "Promote to production" runs only from staging

## Size

Big, because it changes a file in `.github/workflows` (the one that moves
`main` and deploys the production backend).

## Goal

"Promote to production" can only be run from the `staging` branch. Run from
any other branch, it stops at its first step, with a plain message, before it
asks for approval, deploys anything or moves `main`.

Why: GitHub's "Run workflow" button has a branch drop-down. The branch picked
there decides which copy of the workflow file (and its scripts) runs. The
commit that gets promoted is still picked from staging, but the steps that
pick and check it come from whichever branch was chosen. Since November 16 it
has been run from `main` 5 times (November 20). That worked only because
`main`'s copy was close to staging's then. An older or changed copy could
skip checks that staging's copy has.

Two locks:

1. **In the file (this PR):** the first step of the "QA Wolf greenlight" job
   stops the run (red) unless `$GITHUB_REF` is `refs/heads/staging`, the way
   `check-cloudflare-keys.yml` already checks its branch. "Promote" needs
   that job, so it never starts. "Promote" also gets a one-line job `if:` on
   the same branch, so it stays safe if the first step is ever moved. This
   catches the honest mistake: leaving `main` picked in the drop-down.
2. **In settings (the owner, not code):** Settings > Environments >
   production > Deployment branches and tags > "Selected branches and tags"
   > add a rule of type **Branch** named `staging` (not a tag rule). Then
   GitHub itself refuses the "production" approval-and-deploy job from any
   other branch, including `main`'s older copy of the file. Do it at merge,
   not later: `main` only gets the new check in its own copy after this is
   merged and then promoted, so until then this setting is the only cover
   for a run from `main`. Claude can't read or change this setting from here.

What these two locks don't cover (a separate follow-up, not this PR): both
depend on the workflow file as written on staging. Whether the production
secrets are saved on the "production" environment (good) or on the whole
repo, and whether `main` has a rule that only the workflow may move it, are
settings the owner checks. Claude can't read either from here.

How we'll know it worked after merge:
- The owner runs "Promote to production" from `staging` as usual and it
  works the same as before (the next real promotion).
- With the owner's OK, one run from this PR's branch, before merge, shows
  the stop. It promotes nothing: it ends at the first step of the first job.
- After the settings change: the production environment page lists `staging`
  under Deployment branches.

## What changes

- `.github/workflows/promote-production.yml`:
  - one new first step in the "QA Wolf greenlight" job, "Only from the
    staging branch", that stops with `::error::` and a line saying to choose
    `staging` in the drop-down;
  - `if: github.ref == 'refs/heads/staging'` on the "Promote" job;
  - one line in the comment at the top: run it from `staging`.

Nothing else. `main`'s own copy of the file gets the check the next time it's
promoted (promotion moves `main` to a staging commit). Until then, the
settings lock is what covers a run from `main`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A run from `staging` behaves as today: same commit chosen, same QA Wolf check, same approval, same deploy | Diff shows only the added step and comment; the step's condition is true on `refs/heads/staging` (checked by running the step's shell line with that value and with `refs/heads/main`) | ✅ staging passes; `refs/heads/main`, `refs/tags/staging`, `refs/heads/staging-x` stop; Promote's `if:` keeps the implicit success() |
| Rollback (typing an earlier commit) still works from staging | The new step doesn't read `inputs.commit`; diff review | ✅ |
| "Skip QA Wolf check" still works from staging, and does NOT skip the branch check | The new step has no `if:` on `skip-qawolf-check` | ✅ |
| From any other branch, nothing is approved, deployed or moved | Proof run from this PR's branch (with the owner's OK): greenlight red at its first step, Promote skipped. If it ever reached the approval, the owner rejects it | Proof run not OK'd; shown by the shell check and Audit C instead |
| No secrets or new permissions in the new step; nothing from inputs put into a shell line | Diff review; the step reads only `$GITHUB_REF`, which every step already has | ✅ |
| The workflow file is valid | `actionlint` (or a YAML parse if it isn't available) | ✅ actionlint passes |
| No other workflow changes | `git diff --stat` shows one workflow file and this plan | ✅ `.github/workflows/promote-production.yml` +15/-1, and this plan |

## Tools

| Job | Tool |
|---|---|
| Security scan | `claude-security` "scan changes" at `low` (CLAUDE.md: `.github/workflows`), only with the owner's words |
| Proof run from the PR branch | Only with the owner's OK (it's the production workflow, even though it stops first) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 1 / 5 / 1 | Important: the plan said the settings lock covers more than it does; reworded, and the secrets and `main` rule questions moved to a follow-up for the owner. Nits all taken: Branch rule type, change the setting at merge, proof run named as the check, job `if:` on Promote, plain `$GITHUB_REF`. Older: the follow-up above |
| 2 | Audit C (code, high) | 0 / 1 / 1 | Nit taken: the comment's reason for keeping the check in this job reworded. Older: `main`'s copy has no check until this is promoted, so the settings change is due at merge (already in the plan) |
| 3 | Claude Security, scan changes, low | 0 findings (verified) | Nothing to fix |

## The owner's OKs

- Plan: Dec 16, in chat ("Plan OK scan OK")
- Proof run from the PR branch: not given (skipped)
- Scan: Dec 16, in chat ("Plan OK scan OK")
- Settings change (done by the owner, at merge): staging as a Branch rule
- Owner checks (follow-up): production secrets on the environment; a rule on `main`
