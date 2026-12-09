# Plan: Phase 3, the pipeline

Phase 3 of the system review's plan (the owner said "start phase 3" on 9
December 2026). Seven small pull requests into `staging`, each on its own
branch. This file is kept on `claude/pensive-dirac-a2lman`.

## Size

Big, because six of the seven touch `.github/workflows`,
`backend/middlewares` or the backend's app set-up. Pull request 6 (headers)
is Normal: it only changes `client/netlify.toml`.

## Goal

The pipeline does what its comments say: staging always runs the newest
merge, a failed script fails its run, quiet hours hold by themselves, a
failed measure is seen, the tools that hold credentials can't change under
us, and the site and the API send the usual safety headers and settings.

How we'll know it worked after merge: each pull request names its own check
below.

## The seven pull requests

### 1. Staging deploys only the newest merge

- **Why:** on 4 December an older merge's backend deployed after a newer
  one's, so the staging site and backend were from different commits.
- **What:** in `test-and-deploy-staging.yml`, "Deploy backend to staging"
  first checks that its commit is still the tip of `staging`. If a newer
  merge is there, it deploys nothing and says so in the summary; the newer
  merge's own run deploys. "Test staging with QA Wolf" only runs when the
  deploy really happened.
- A run started by hand on `staging` gets the same check. A run started by
  hand on another branch deploys that branch as today (that is what it is
  for).
- **Check after merge:** two merges close together; the older run says
  "skipped, a newer merge is on staging", and `/version` shows the newer
  commit.

### 2. A failed script fails its run

- **Why:** steps that pipe a script into `tee` pass even when the script
  fails, because the step's shell doesn't watch the first half of the pipe.
- **What:** `shell: bash` on those steps in `line-test.yml` and
  `class-week.yml` (the same pattern). `scribbles-watch.yml` pipes `grep`
  into `tee`; it is looked at and left alone if its exit code doesn't
  matter there, with a comment saying why.
- **Check after merge:** none needed beyond the pull request's own proof
  (a small shell test of the pattern, before and after).

### 3. Quiet hours hold by themselves

- **Why:** the rule "no QA Wolf pull request runs on weekdays from 8:30am
  to 5:30pm Pacific" rests on people and agents reading it.
- **What:**
  - `qawolf-pr-preview.yml` checks the Pacific time first. In quiet hours
    it tells QA Wolf nothing and says so in the summary. The owner lifts it
    for one pull request with a second label (see the owner's choices).
  - `.claude/settings.json` loses the bare `mcp__QA_Wolf` allow line, so
    only the listed QA Wolf tools run without asking.
  - If the owner says staging merges count too: "Test staging with QA
    Wolf" also waits in quiet hours (see the owner's choices for how the
    test then happens).
- **QA Wolf names:** none change.
- **Check after merge:** a labeled pull request pushed in quiet hours shows
  the step skipped with its reason.

### 4. A failed tagger measure is seen

- **Why:** a weekly measure run failed ("named 0 words in all") and nobody
  was told.
- **What:** `measure-tagger.yml` opens an issue when it fails, updates the
  same issue on the next failure and closes it on a pass, the way
  `scribbles-watch.yml` does. Its own job gets `issues: write`, nothing
  else.
- **Also (a look, no code yet):** why the llama model named nothing, since
  it is Scribbles' default. What is found goes in the pull request; a fix
  is its own change.
- **Check after merge:** a run by hand; if it fails, the issue appears.

### 5. Pin the tools that hold credentials

- **Why:** `google-github-actions/auth@v3`,
  `qawolf/notify-qawolf-on-deploy-action@v3` and `firebase-tools@15` can
  change without a commit here.
- **What:** the two actions are pinned to a full commit id, with the
  version in a comment; `firebase-tools` to one exact version. Dependabot
  keeps proposing updates (its config is checked, and changed only if it
  can't see pinned commits).
- **Check after merge:** the staging deploy and the QA Wolf step run as
  before.

### 6. Safety headers on the site (Normal)

- **Why:** the site sends no frame, sniff, referrer or permissions header.
- **What:** in `client/netlify.toml`, for every page: no framing by other
  sites, no type sniffing, a short referrer, and camera, microphone and
  location off. No content security policy yet: that needs a test of
  Google sign-in first and is its own pull request.
- **Check after merge:** the staging site's headers; sign-in, a film and
  the gallery still work on staging (QA Wolf's staging run).

### 7. The API only answers its own site, and takes only JSON for a sentence

- **Why:** the site calls the API through its own address, so the API has
  no need to tell browsers that other sites may read it; and the two routes
  that save a sentence accept form posts, which a page on another site can
  send.
- **What:** remove `cors()` from `backend/app.ts` (and the package);
  `POST` and `PATCH /MyPage` refuse a body that isn't JSON.
- **Check after merge:** writing and editing a sentence on staging (QA
  Wolf's staging run); a preview still works, since it also calls `/api`
  on its own address.

## Order

2, 5 and 6 first (small and apart), then 1, then 3 and 4, then 7. 1 and 5
both touch `test-and-deploy-staging.yml`; the second one is rebased on the
first.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A merge into `staging` still deploys the backend and then tells QA Wolf, once | A read of the workflow by the code audit; the first merge after pull request 1 | |
| Production only changes through "Promote to production" | `promote-production.yml` is touched only by pull request 5, and only its two pinned lines | |
| Production's flags stay empty | `promote-production.yml`'s flags step untouched | |
| A pull request with the `qa-wolf` label is still tested outside quiet hours | The workflow's condition, tried with both times in a small script | |
| Forks and Dependabot pushes still get no QA Wolf key | The existing `if` is kept as it is | |
| No workflow gets more permissions than it needs | Each changed `permissions` block is listed in its pull request | |
| The site still signs in, plays films and shows the gallery | QA Wolf's staging run after pull requests 6 and 7 | |
| A preview still talks to the staging API | `use-staging-api.js` untouched; a preview opened after pull request 7 | |
| Headings, "Start showing", "Ask Scribbles", sense buttons, labels | No client words change in this phase | |

## Tools

Defaults. Each of 1, 2, 3, 4, 5 and 7 gets a "scan changes" at low before
it leaves draft; 6 doesn't need one.

## The owner's choices

- **D7: do staging merges in quiet hours count?** (pull request 3)
  - No: only pull request runs wait. Merges test staging at once, as today.
  - Yes: the staging test waits too. Then a run by the clock after 5:30pm
    Pacific on weekdays tests the tip of `staging` if it wasn't tested.
- **How the owner lifts quiet hours for one pull request:** proposed: a
  second label, `qa-wolf-now`, that only counts when the owner added it.
- **Scans:** six scans at low, one per pull request. Each needs the owner's
  words that the time and tokens are fine.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- D7:
- Lifting quiet hours:
- Scans:
