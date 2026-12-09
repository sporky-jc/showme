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
  one's, so the staging site and backend were from different commits. The
  deploy's queue orders runs by when they arrive, not by commit.
- **What:** in `test-and-deploy-staging.yml`, a small new job runs before
  "Deploy backend to staging" and outside its queue. It checks that the
  run's commit is still the tip of `staging`. If a newer merge is there,
  the deploy and the QA Wolf jobs are skipped (real skipped jobs, through
  the new job's output), and the summary says "a newer merge is on
  staging; its run deploys if its checks pass". An old run so never enters
  the queue, where it could push a newer one out.
- A run started by hand on `staging` gets the same check (it always is the
  tip). A run started by hand on another branch deploys that branch as
  today. The comment about re-running on staging is updated: re-running an
  old run now skips.
- Known and accepted: if the newer merge's checks fail, nothing deploys
  until it is fixed (today the older one would deploy). Promotion is safe
  either way: it refuses a commit staging doesn't run.
- The deploy's queue name comes from the new job's answer (`staging-deploy`
  for the newest, a throwaway name otherwise), so a skipped job can't
  touch the real queue whatever GitHub does with skipped jobs. A small
  window stays: a merge landing between the check and the deploy's start
  is handled by the queue as today (older first, then newer).
- **Check after merge:** two merges close together; the older run shows
  the two jobs skipped, `/version` shows the newer commit, and the newer
  run's QA Wolf job was not cancelled by the older run's skipped one.

### 2. A failed script fails its run

- **Why:** in `line-test.yml` a step pipes a script into `tee`, so the
  step passes even when the script fails: the step's shell doesn't watch
  the first half of the pipe. (`class-week.yml` had the same and is already
  fixed on `staging`.)
- **What:** `shell: bash` on that step, with the comment `class-week.yml`
  uses. `scribbles-watch.yml` is left alone: its pipe starts with `grep`,
  which may rightly find nothing, and the line before already fails the
  step.
- **Check:** a small shell proof of the pattern, before and after, in the
  pull request. No scan: it touches no token.

### 3. Quiet hours hold by themselves (two pull requests)

- **Why:** the rule "no QA Wolf pull request runs on weekdays from 8:30am
  to 5:30pm Pacific" rests on people and agents reading it.
- **3a, the workflow:** `qawolf-pr-preview.yml` checks the Pacific time
  (`TZ=America/Los_Angeles`, so daylight saving is right) just before it
  tells QA Wolf, not at the job's start, and compares the time as text. In
  quiet hours it tells QA Wolf nothing, and the summary says "quiet hours:
  re-run this job after 5:30pm Pacific". Nothing re-runs it by itself.
  - The owner's lift: adding the label `qa-wolf-now` starts one run at
    once, only when the one who added it is the repository's owner
    (`github.event.sender.login == github.repository_owner`, read from the
    labeling event itself). It counts for that one run: a later push in
    quiet hours is skipped again. The `if` changes in one place: a
    `labeled` event counts for `qa-wolf` or `qa-wolf-now`. The fork and
    Dependabot clauses stay as they are. The pull request needs both
    labels. A re-run of the lifted run doesn't count (first attempt only).
  - Spelled out in the pull request: Monday to Friday; 8:30am counts as
    quiet, 5:30pm doesn't; a quiet-hours skip shows a green check that
    tested nothing, and its summary says so.
  - CLAUDE.md's QA Wolf section gets two lines in the same pull request:
    agents never add `qa-wolf-now`, and what a push in quiet hours now
    does. That file is the owner's to OK.
- **3b, the allow list:** `.claude/settings.json` loses the bare
  `mcp__QA_Wolf` line, so only the listed QA Wolf tools run without
  asking. The scheduled tasks' own QA Wolf calls are checked against the
  list first, so none stalls. The listed tools still include ones that
  start a run, so a run by hand in quiet hours still rests on the rule;
  this only narrows what runs unasked.
- **Staging merges (D7):** see the owner's choices. The plan's default is
  No: nothing changes for staging.
- **QA Wolf names:** none change.
- **Check:** the time test runs as a small script with made-up times
  (both edges, a weekend, summer and winter) in the pull request. No push
  in quiet hours is made to try it. The lift is tried by the owner when
  they first need it.

### 4. A failed tagger measure is seen

- **Why:** a weekly measure run failed ("named 0 words in all") and nobody
  was told.
- **What:** `measure-tagger.yml` opens an issue when it fails or can't
  run, updates the same issue on the next failure and closes it on a pass,
  the way `scribbles-watch.yml` does. The step runs unless the run was
  cancelled, so an earlier failed step is covered too. The workflow's permissions become
  `contents: read`, `actions: write` (kept: the last step switches the
  schedule back on) and `issues: write`.
- **Also (a look, no code yet):** why the llama model named nothing, since
  it is Scribbles' default, and who GitHub mails when this schedule fails.
  What is found goes in the pull request; a fix is its own change.
- **Check after merge:** a run by hand; if it fails, the issue appears,
  and "Keep the weekly schedule on" still passes.

### 5. Pin the tools that hold credentials

- **Why:** `google-github-actions/auth@v3`,
  `qawolf/notify-qawolf-on-deploy-action@v3` and `firebase-tools@15` can
  change without a commit here.
- **What:** the two actions are pinned to a full commit id with the exact
  tag in a comment (`# v3.x.y`), so Dependabot's existing github-actions
  entry keeps proposing updates. `firebase-tools` gets one exact version
  in the three places it is named. Dependabot can't see it there, so the
  pull request and a comment say its updates are by hand.
- The same strings go in the staging, promotion and pull request preview
  workflows (the preview one also uses the QA Wolf action).
  Promotion's lines are only proven at the next promotion; a bad pin fails
  before any deploy.
- **Check after merge:** the staging deploy and the QA Wolf step run as
  before.

### 6. Safety headers on the site (Normal)

- **Why:** the site sends no frame, sniff, referrer or permissions header.
- **What:** in `client/netlify.toml`, one block for every page:
  `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: strict-origin-when-cross-origin` (Google sign-in needs
  the origin), and a `Permissions-Policy` that turns camera, microphone and
  location off. No content security policy yet: that needs a test of
  Google sign-in first and is its own pull request.
- **Check after merge:** the staging site's headers, the cache headers
  still there; sign-in, a film and the gallery still work on staging (QA
  Wolf's staging run).

### 7. The API only answers its own site, and takes only JSON for a sentence

- **Why:** the site calls the API through its own address, so the API has
  no need to tell browsers that other sites may read it. And the two routes
  that save a sentence accept form posts. The login cookie already stays
  home on a post from another site, so this is a second layer, for old
  browsers.
- **What:** remove `cors()` from `backend/app.ts` (and the package). A
  small middleware on `POST` and `PATCH /MyPage` answers 415 to a body
  that isn't JSON, as `/auth` already does. Other routes are left as they
  are.
- **Check after merge:** writing and editing a sentence on staging (QA
  Wolf's staging run); a preview still works, since it also calls `/api`
  on its own address. Not known from the code: whether any QA Wolf flow
  calls the backend's own address from a page; the staging run shows it.

## Order

2, 5 and 6 first (small and apart), then 1, then 3a, 3b and 4, then 7. 1
and 5 both touch `test-and-deploy-staging.yml`, and 5 and 3a both touch
`qawolf-pr-preview.yml`; the later one is rebased on the earlier.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The newest merge into `staging` still deploys the backend and then tells QA Wolf, once | A read of the workflow by the code audit; the first merge after pull request 1 | |
| Production only changes through "Promote to production" | `promote-production.yml` is touched only by pull request 5, and only its two pinned lines | |
| Production's flags stay empty | `promote-production.yml`'s flags step untouched | |
| A pull request with the `qa-wolf` label is still tested outside quiet hours | The workflow's condition, tried with both times in a small script | |
| Forks and Dependabot pushes still get no QA Wolf key | The fork and Dependabot clauses of the `if` are kept | |
| No workflow gets more permissions than it needs | Each changed `permissions` block is listed in its pull request | |
| The site still signs in, plays films and shows the gallery | QA Wolf's staging run after pull requests 6 and 7 | |
| A preview still talks to the staging API | `use-staging-api.js` untouched; a preview opened after pull request 7 | |
| Headings, "Start showing", "Ask Scribbles", sense buttons, labels | No client words change in this phase | |
| Promotion still refuses a commit staging never deployed or tested | `promote-production.yml`'s checks untouched | |
| A run by hand on another branch still deploys that branch | A read of the new job's condition by the code audit | |
| `measure-tagger.yml`'s "Keep the weekly schedule on" still works | `actions: write` kept; the run by hand after merge | |
| `line-test.yml` still writes its summary | The `tee` stays | |
| Local dev still reaches the API | Vite's proxy untouched | |
| The site's cache headers still apply | The staging site's headers after pull request 6 | |
| Other routes' form refusals, and `/Logout`, stay as they are | Their tests stay green | |

## Tools

The playbook's defaults: plan here; Audit A by a fresh agent with the
doubt-driven brief; build with tests first and `ponytail` at `lite`; Audit
C by a fresh agent (code review at high; medium for 6); `claude-security`
"scan changes" at low for 1, 3a, 4, 5 and 7 (they change a workflow's
tokens or permissions, or add a middleware). 2, 3b and 6 need no scan.

## The owner's choices

- **D7: do staging merges in quiet hours count?**
  - No (the plan's default): only pull request runs wait. Merges test
    staging at once, as today.
  - Yes: the staging test waits too, and a run by the clock after 5:30pm
    Pacific tells QA Wolf about the tip. GitHub's clock is late here by
    hours at times (the watch and the refresh workflows say so), so a
    merge could stay untested for a long time and promotion would refuse
    it until then.
- **Lifting quiet hours for one pull request:** the `qa-wolf-now` label,
  as in 3a.
- **3b:** narrowing `.claude/settings.json` is the owner's to OK.
- **Scans:** five at low (1, 3a, 4, 5, 7). Each needs the owner's words
  that the time and tokens are fine.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan | 5 important: (1) the tip check inside the deploy's queue lets an old run push a newer one out; (3) the lift label could start nothing with the `if` kept; (3, if D7 is Yes) the clock is unreliable here; (4) a job-level permissions block would drop `actions: write`; (5) Dependabot can't see `firebase-tools`. 16 nits, 2 older | Plan rewritten: the check is its own job outside the queue; the `if` change and who may lift are spelled out; D7's default is No, with the clock's weakness said; permissions listed in full; `firebase-tools` updates are by hand, said so. Nits taken: 2 is only `line-test.yml`; header values named; 7's cause reworded and 415 picked; 3 split in two; fewer scans; more must-not-change rows. Older, for the owner: `actions/checkout` and `setup-node` are not pinned to commits; GitHub mails a schedule's failures to whoever last switched it on, here the bot |

| A2 | The plan, round 2 (fixes only) | 4 of 5 fixed; the fifth (D7) is fixed for "No" only: "Yes" has no design yet and would need its own audit. 7 nits | Nits taken: the queue name comes from the check's answer; the lift needs both labels and a first attempt; 3a is proven by a script, not by a push in quiet hours; CLAUDE.md gets two lines with 3a (the owner's OK); 5 also covers the preview workflow; the issue step skips cancelled runs; two rows reworded. `sporky-jc` is a user account, so the owner check works |
| C2 | Code, line-test (#381) | 0 important | — |
| C5 | Code, pins (#382) | 0 important; the commit ids match the tags | — |
| C6 | Code, headers (#383) | 0 important | One comment added |
| C3b | Code, allow list (#386) | 0 important | — |
| C1 | Code, newest merge (#384), 2 rounds | R1: 1 important ("Re-run failed jobs" on an old run could deploy the old commit). R2: fixed | The deploy asks again itself; comments say which re-run to use; a clear message when the tip can't be read |
| C4 | Code, tagger issue (#387), 2 rounds | R1: 2 important (wrong "switched off" text; a hung measure opened no issue). R2: fixed | Both fixed; the weekly run always counts as the default branch |
| C3a | Code, quiet hours (#385), 2 rounds | R1: no bug; 1 important for the owner: GitHub can't tell the owner from a tool using the owner's login. R2: nits taken, nothing broken | The limits are named in the workflow, CLAUDE.md and the pull request. The owner decides: accept, a deny rule, or drop the lift |
| C7 | Code, API (#388) | 0 important | Tests made stronger |

## Where it stands (9 December)

- All eight are merged into `staging` on the owner's ask ("merge all eight
  into staging"): #381, #382, #383, #384, #386, #387, #388, then #385.
  Nothing is promoted to production.
- Scans at low for #384, #385, #387, #382 and #388: 0 findings each,
  verified. #385 then took a merge of `staging` (one line, kept both: the
  quiet-hours `if` and #382's pinned tool); its checks passed again.
- Seen on staging after the merges: the last merge's run deployed and its
  QA Wolf test passed; the two older runs skipped their deploy ("Still the
  newest merge?" did its job). The four new headers are on the staging
  site.
- Still to do: run "measure tagger" by hand to see #387 work and to learn
  why the llama model named no words on 7 December.
- No `qa-wolf` label was used.

## The owner's OKs

9 December 2026, in the chat ("Plan OK; No on staging merges; yes to the
rest"):

- Plan: OK.
- D7: No. Staging merges in quiet hours don't count; a merge tests staging
  at once, as today.
- Lifting quiet hours with `qa-wolf-now`: yes.
- 3b (the allow list): yes.
- 3a's two lines in CLAUDE.md: yes.
- Scans: yes to five at low. The scan tool still wants the owner's own
  words on time and tokens, or its Yes/No, when the scans start.

9 December 2026, later in the chat ("accept qa-wolf-now as built; merge all
eight into staging"):

- `qa-wolf-now`: accepted as built. GitHub can't tell an agent's login from
  the owner's; the rule in CLAUDE.md is what stops an agent.
- Merge all eight into `staging`: yes.
