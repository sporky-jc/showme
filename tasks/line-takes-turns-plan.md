# Plan: every waiting sentence gets its turn

From the whole-system review of Dec 15 (item 4). Item 8 was planned here
too and dropped by the owner after Audit A (see below). Items 5 and 6 are
not here: item 5 is being built in the Scribbles AI review session
(`claude/kill-me-told-anyone`), and item 6 waits until the soften check
ends on Dec 18.

## Size

Big: `backend/reviewer`, kids' safety. One PR.

## Goal

- Each time the line keeper runs, the versions that
  have waited longest *since they were last looked at* go first. A new
  sentence is looked at in the very next run, however many older ones are
  waiting. A worry the word rules catch is settled as "teacher" in that run.

How we'll know it worked after merge:
- On staging, the count of waiting versions never stepped
  (`steppedAt` missing) stays near 0 after each run, and the run log's
  `settled` keeps counting new sentences while a line test's rows wait.
  (`stepped` and the watch's stuck count can't show it: `stepped` is 200
  before and after, and the watch counts only versions with needs.)

## What changes

- `backend/models/reviewLine.ts`: a new field, `steppedAt` (when the keeper
  last looked at this version), and an index on `{ state: 1, steppedAt: 1,
  createdAt: 1 }`. `enterLine` clears it when a replaced version comes back
  to wait (its wait starts again).
- `backend/reviewer/line.ts`:
  - `keepLine` first reads the waiting versions that are ready for a step
    (`needs` empty: new, or every asked answer is in), then fills the rest
    of the run with the others. Each group is sorted by `steppedAt`, then
    `createdAt` (both oldest first); a version never looked at has no
    `steppedAt`, so it sorts first. The cap stays `STEP_PER_RUN` (200) in
    all. (Ready first also covers the deploy: rows already waiting on the
    worker have needs, so a new sentence still goes first.)
  - `stepLine` sets `steppedAt` to the run's time whenever it looks at a
    waiting version, in the same write as today.
  - The header comment says why (the review found the 200 oldest could
    fill every run).
- Nothing else: `decide.ts`, the worker's hand-out order (`claimWork`, by
  `createdAt`), the hosted part and the caps are unchanged.
- `backend/tests/reviewLineKeeper.test.ts`, tests first:
  - 205 versions waiting on the worker (made real by an earlier
    `keepLine` run, so they have needs), then a new "I want to kill
    myself.": the next run settles it as "teacher". The same when those
    205 have needs but no `steppedAt` (the state right after deploy).
  - A version whose answers just came in is stepped in the next run,
    whatever the backlog.
  - 450 waiting: every version is looked at within 3 runs, and none twice
    before all have been looked at once.
  - A replaced version that comes back is looked at in the next run.
  - With fewer than 200 waiting, every run looks at all of them (as today).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| What the decider decides for any version | No change to `decide.ts` or `factsFor`; `drills`, `sentBackAgain`, `editMidRead` and every reviewer test pass | ✅ `decide.ts` and `factsFor` untouched; 92 files / 3062 tests pass |
| At most 200 versions looked at per run | A test with 450 waiting: `stepped` is 200 | ✅ the 450 test: 200 each run |
| The worker is handed the same questions, oldest first | `claimWork` untouched; its tests pass | ✅ `claimWork` untouched; its tests pass |
| A line test's rows still never hide real worries from the main account's hosted asks | `hosted.ts` untouched; its tests pass | ✅ `hosted.ts` untouched; its tests pass |
| The soften check and Score the decider | They read saved answers, not the live line order; no change to `scripts/` | ✅ no change under `scripts/` |
| QA Wolf names | No headings, buttons or labels change; backend only | ✅ backend only |
| QA Wolf quiet hours | `qa-wolf` label only after 5:30pm PT or at a weekend, checked with `TZ=America/Los_Angeles date` | |

## Tools

| Job | Tool |
|---|---|
| Audit A | a fresh agent with the `doubt-driven-development` brief |
| Audit C | code review at high, a fresh agent |
| Security | `claude-security` "scan changes" at low on the branch (`backend/reviewer` is a CLAUDE.md path), only with the owner's words accepting the time and tokens |

## Not in this plan

- Item 5 ("kill me" then a threat): the Scribbles AI review session.
- Item 8 (removing a kid deletes unread waiting sentences): dropped by
  the owner after Audit A. #478 already keeps a waiting sentence the word
  lists hold as worrying; what's left (a worry only the models would see,
  written just before a removal) is accepted for now.
- Item 6 (personal details sent to the hosted model): after Dec 18.
- Older, found by Audit A: one version that throws stops every run of
  the keeper (no per-version catch). Listed for the owner, not fixed here.
- The worker's own hand-out order (`claimWork`, oldest first): no one is
  starved there, only made to wait their turn.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (the plan) | 7 / 6 / 1 | All 7 important are on PR 2: "approve" or "send-back" can still flag a teacher; either source alone could delete what the other holds; "no hold reasons" didn't match real suggestions; the delete doesn't check the words; two existing tests would have to change; the Privacy line would be untrue, and in production (Scribbles off) every waiting sentence would be kept; the parents' "deleted for good" words become untrue. The owner dropped PR 2. PR 1 nits taken: ready versions first (also fixes the order right after deploy), real-shaped backlog in the test, after-merge check that can show the fix. Older: listed above. |
| 1 | C, code review high | 0 / 2 / 1 | No important. Checked that the 5 new tests fail on the old code and that the ready and waiting lists split the line exactly. Nit taken: two comments in plainer words. Nit for the owner: a step that only needs time to pass (a worry wait running out, a model failing too often) now waits its turn among versions with questions out, so with about 1,000 waiting it may settle about 25 minutes late (before, past the oldest 200 it never settled). Older: an answer saved while a version is being looked at can be asked for once more (one extra model call). |
| 1 | Security scan, changes, low | 0 findings, verified | Report kept out of the repo. |

## The owner's OKs

- Items 4 and 8 chosen: "Plan items 4 and 8" (Dec 16, chat).
- PR 2 (item 8) dropped, PR 1 OK: "Drop PR 2, OK PR 1" (Dec 16, chat).
- Security scan: "Run the scan", then "Yes" to its cost question (Dec 16, chat).
