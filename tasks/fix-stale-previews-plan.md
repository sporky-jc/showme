# Plan: previews that always run the newest commit

## Size

Big, because it adds a workflow with a token (`.github/workflows`).

## Goal

A pull request's Netlify preview runs its newest commit without anyone
retrying it by hand.

How we'll know it worked after merge: the next pull requests' "Preview runs
the latest commit" job is green, and its log says when it had to build again.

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
- `.github/workflows/fix-stale-preview.yml`: runs it for each pull request.
- `backend/tests/fixStalePreview.test.ts`.
- The owner, once, in GitHub: an environment `netlify-previews` that only
  `staging` may use, with the secret `NETLIFY_TOKEN`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| QA Wolf's quiet hours and label rules | `qawolf-pr-preview.yml` is untouched | yes |
| QA Wolf never tests old code | Its own wait for the right commit is untouched | yes |
| A pull request can't reach the token | `pull_request_target` runs staging's copy and never checks out the pull request; the environment allows only `staging` | |
| Broken code still shows as failed | Test: "doesn't build broken code again" | yes |

## Tools

| Job | Tool |
|---|---|
| all | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- The ask: "Fix this for good" (Dec 21, in the chat).
- The token in GitHub: not yet.
