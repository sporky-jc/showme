# Plan: previews that always run the newest commit

## Size

Big, because it adds a workflow with a token (`.github/workflows`).

## Goal

A pull request's Netlify preview runs its newest commit without anyone
retrying it by hand.

How we'll know it worked after merge: the "Fix stale preview" runs in
Actions say when they built a preview again, and no preview needs a hand
retry.

## The cause (Dec 21, from Netlify's own answers)

Netlify builds a pull request from GitHub's `pull/<number>/head` pointer.
GitHub sometimes updates it late.

- #548, #549 and #550: the first build failed with "git ref pull/N/head does
  not exist".
- #549: a build labeled `fca19e5` held the commit before it, `9d17a41`, and
  Netlify called it ready. QA Wolf's job waited 10 minutes and failed, twice.
- Asking Netlify to build again once the pointer was right fixed it in about
  10 seconds (`POST /deploys/<id>/retry`).

## What changes

- `.github/scripts/fix-stale-preview.mjs`: waits for the pointer, then builds
  again (3 times at most). Leaves a build that failed for another reason.
- `.github/workflows/fix-stale-preview.yml`: runs it each time Netlify
  reports a finished preview build.
- `backend/tests/fixStalePreview.test.ts`.
- The owner, **before the merge, in this order**: make the environment
  `netlify-previews` in GitHub, limit it to the `staging` branch, then add the
  secret `NETLIFY_TOKEN` (with an expiry date) to that environment.

Out of scope: the staging and production sites. Netlify builds them from
branches, not from the pull request pointer, and nothing shows the same delay
there.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| QA Wolf's quiet hours and label rules | `qawolf-pr-preview.yml` is untouched | yes |
| QA Wolf never tests old code | Its own wait for the right commit is untouched | yes |
| A pull request can't reach the token | The `status` event runs only staging's copy; no pull request code is checked out; the environment allows only `staging` | |
| Broken code still shows as failed | Test: "doesn't build broken code again" | yes |

## Tools

| Job | Tool |
|---|---|
| all | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Plan, code and token (fresh agent) | 4 important: `pull_request_target` may be blocked by GitHub's defaults; it could judge an older push's build; the environment made in the wrong order leaves the token open; no secret turns every pull request red / 4 nits / 1 older: staging and production not covered | Now starts from Netlify's own report (`status`), which shows nothing on pull requests; looks only at this commit's builds; the setup order is written above; rebuilds are always counted, a refused token always stops it, messages are one line |
| 2 | The fixes (same agent) | 0 important / 3 nits: a hand retry or another push's newest build can count toward the 4; an outdated commit waits 10 minutes before it ends quietly; no test for the count across two jobs | Test added; the other two left (they only make it stop sooner, or wait longer without harm). To confirm on the first real run: GitHub gives the job staging's copy and the environment |
| Scan | Claude Security "scan changes", low (Dec 21) | 0 findings, verified | |
| Live run | The script, run by hand on #551 (Dec 21) | Its first preview failed with "git ref pull/551/head does not exist"; one rebuild fixed it. The preview's address can't be opened from Claude's machine, so staging's stood in for it | The job on GitHub is still untested until the merge |

## The owner's OKs

- The ask: "Fix this for good" (Dec 21, in the chat).
- The token in GitHub: asked Dec 21, not answered yet. Don't merge before the
  environment, its `staging` limit and the secret are there.
