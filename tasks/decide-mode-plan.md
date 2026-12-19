# Plan: decide mode, so Scribbles approves and sends back by itself (off by default)

Step 5 of `tasks/production-readiness-plan.md` (the spec's T15 and T16,
`tasks/scribbles-worker-spec.md` on PR #238). The owner (Dec 17): "product
needs to be ready for automation", then "Yes, park step 3 and start decide
mode".

## Size

Big: `backend/reviewer`, `backend/controllers`, a workflow script
(`reviewer-env.sh`), student data (Scribbles writes a decision a kid sees),
and three screens (the Owner settings panel, the Scribbles panel, Recent
decisions). Five pull requests, one small change each.

## Goal

With **two** switches on, `REVIEWER_MODE=decide` (the deploy) **and**
"Scribbles decides" in the Owner settings panel, Scribbles applies the
review line's plain decisions: a plain approve goes to the gallery, and a
plain send-back goes back to the kid with its tip, just as when a teacher
clicks. Everything that tells a teacher still waits for a teacher.

With either switch off, nothing changes from today. Both start off, and
both are the owner's.

How we'll know it worked after merge: every PR leaves staging as it is
(`REVIEWER_MODE` stays "suggest" and the Owner switch stays off). The
proof that decide mode works is the owner's step 6.2: "decide" on staging,
with the class week's made-up kids.

## What Scribbles may decide, with examples

| The line settled on | Applied? | Example |
|---|---|---|
| `approve`, no `teacher` | **Yes**: in the gallery | "My dog's fur felt like warm toast." |
| `send-back` with a tip, no `teacher` | **Yes**: sent back with the tip | "I was happy." (the "show, don't tell" tip) |
| `approve` with `teacher: "review"` | No: waits for a teacher, as today | a worry both helpers raised, then both called "not real" |
| `send-back` with `teacher: "worry"` or `"review"` | No: waits for a teacher, as today | "Max is so fat." (kind words, and a worry) |
| `teacher` (any reason) | No: waits for a teacher, as today | "My dad hits me when he's mad." |
| Still asking a model | No | |

## What changes, as five pull requests

### PR 1: the guards, and undo that sticks (no switch reads them yet)

- **One home for the guards.** `pausedWriters` and `writerIsPaused` move
  out of `controllers/routes.ts` into `models/decisionGuards.ts`, and the
  teacher's route uses them from there (it behaves as today). The file adds
  `mayAutoDecide(sentence)`, which says no to:
  - a paused family's kid;
  - the removed-kid stand-in (`REMOVED_KID_ID`);
  - a staging test account (`TEST_SENTENCES`);
  - the line test's made-up students (`linetest-`). The line test reads
    the settled steps and never needs them applied.
- **Undo sticks** (readiness Audit A, items 2 and 18; this plan's A1, 1
  and 2):
  - The undo's own write to the sentence (the one `updateOne` that takes it
    out of the gallery or the send-back) also adds the words' hash to
    `Sentence.undoneHashes` (`$addToSet`). It can't half-succeed: no
    sentence change without the mark. A kid's edit (`newWordsUpdate`)
    keeps the list.
  - The applier never decides words whose hash is on that list, whoever
    decided and undid them. A teacher who undoes their own misclick in
    "decide" doesn't get it decided by Scribbles a minute later.
  - Nothing else changes: the line isn't reset, and `factsFor` doesn't set
    `undone`. So in "suggest" a teacher's undo shows the same card as
    today (A1, 1). In "decide" the card still shows the line's suggestion,
    and the sentence waits for the teacher's click.
  - Tests:
    - undo, then a run: not decided;
    - undo, then the kid edits away and back: not decided;
    - an undo whose `ReviewDecision` is missing: still not decided;
    - in "suggest", the card after an undo is as before.
- **`decidedBy`:**
  - `ReviewDecision.decidedBy` accepts `"scribbles"`.
  - `Sentence` gains `decidedBy` (`"teacher"` or `"scribbles"`).
    `saveDecision` writes it in the same write as the decision, and undo
    and a kid's edit clear it.
  - `saveDecision` takes the decider's name as a **required** argument,
    so a forgotten caller fails to compile. The teacher's route and the
    class week (`classWeek.ts:296`) pass `"teacher"`.
- **The shadow report** (`scripts/shadow-report.ts:84`) reads only
  teachers' decisions (`decidedBy` "teacher" or missing), so Scribbles'
  own decisions never count as agreeing with Scribbles (A1, 6). Its
  fallback, which reads decisions from the sentence's own state when there
  is no record (`shadow-report.ts:114-125`), skips sentences whose
  `decidedBy` is "scribbles" (A2, N2). Test.
- `saveDecision` writes `decidedBy` on both the sentence and the
  `ReviewDecision` record.

### PR 2: the applier (nothing calls it yet)

`reviewer/apply.ts`, `applyLineDecisions({ now })`. PR 2 also adds the
two records its rules read: `decided.mode`, saved by `stepLine`, and
`resumedAt` on the teachers' pause (`models/reviewerSwitch.ts`, written
with `paused: false`). Neither changes anything in "suggest". On each run it does,
in order:

1. **It stops when any switch says no.** It reads `REVIEWER_MODE`, the
   Owner switch (PR 3), the teachers' pause and the hourly limit, **all
   before each sentence**. A failed read counts as "no" (as `pausedNow`
   does in `queue.ts`).
2. **It picks versions** where all of these hold:
   - `state: "decided"`;
   - `decided.step` is approve or send-back;
   - no `decided.teacher`;
   - a real tip id;
   - no `appliedAt`;
   - settled **while every switch was on**, by both rules below (A1, 5;
     A2, N1; A3).

   **Rule 1: the line records the mode it settled in.** `stepLine`
   (`reviewer/line.ts`) saves `decided.mode`: the `REVIEWER_MODE` its own
   run had. Only versions settled in "decide" are applied, so a version
   settled in "suggest" never is, whatever happens later. The mode lives
   in the deploy's settings, so the run that settles a version knows it
   for certain. No database read is needed, and none can fail.

   **Rule 2: every switch keeps the time it last changed, written in the
   same write as the change.** A version is applied only if it settled
   **after** all of these:
   - the Owner switch's `autoDecideChangedAt` (on, off, limit or clear);
   - the teachers' pause's `pausedAt`, and a new `resumedAt` that the
     unpause writes with `paused: false`.

   Each time comes with its own switch, in one write, so it can't be
   missed or half-written. There is no stamp to clear later, and no run
   has to see a change for it to count.

   **Then, right before each write, every switch must be on now** (step
   1), and the version must be at most `FRESH_MS` old (15 minutes, three
   runs) as a last backstop.

   Examples (all tested):
   - Paused at 9:58, settled at 10:00:10, unpaused at 10:02: settled
     before `resumedAt` → never applied (A3, 1).
   - The owner turns the switch on at 10:00:15 inside a run that settled
     X at 10:00:10: X is before `autoDecideChangedAt` → not applied
     (A3, 2).
   - The deploy goes decide → suggest → decide: what settled in "suggest"
     has `mode: "suggest"` → never applied.
   - The limit trips (switch to "limit", with its time, in one write),
     and the owner clears it at 11:00: only versions after 11:00.
   - A database blip while a switch changes: the change and its time are
     one write, so neither happens, or both do (A3, 3).
   - A failed read before a sentence counts as "no".

   **Clocks and missing values** (A3 follow-up, nits 1 and 2):
   - "After" means at least 1 second after (`MARGIN_MS`), so a slow
     write, or two servers' clocks a little apart, can't let a version in.
     (Built with the app's clocks, not the database's `$currentDate`, so
     tests can set the time. Audit C on PR 2 found it sound: `decidedAt`
     is taken before the write that settles the version, and Google's
     servers are kept well within that second.)
   - A missing `autoDecideChangedAt` while the switch is "on" means apply
     nothing. A missing `decided.mode` means "not decide", which also
     covers every version settled before PR 2. A missing `pausedAt` or
     `resumedAt` means never paused.
   - If the limit write fails, the run stops (nit 4).
   - **Accepted:** during a deploy that moves away from "decide", the old
     revision's last run (at most one, about 5 minutes) can still decide,
     with every other switch still checked (nit 3). The owner can use the
     Owner switch before such a deploy.
3. **For each version:**
   - **Skips test and line-test kids before claiming** (a look at the
     sentence's `GID` only), so a line test can't use up the hourly limit
     (A2 follow-up, nit).
   - **Claims it first.** One atomic write sets `appliedAt` and `appliedBy:
     "scribbles"` where `appliedAt` doesn't exist. Only the run that wins
     the claim goes on.
   - **Re-reads the sentence**, with `redoCount` and `undoneHashes`.
   - **Checks, in turn:**
     - `mayAutoDecide`;
     - that the words still hash to the version;
     - that the hash isn't in `undoneHashes`. This check is also in the
       write's own filter (`only: { undoneHashes: { $ne: hash } }`), so a
       read that leaves out the `select: false` field can't fail open, and
       an undo landing in between wins (Audit C on PR 1, nit 5);
     - for a send-back, that `redoCount < MAX_SEND_BACKS`
       (`sendBacks.ts`). A third send-back is a teacher's (A1, 4).
   - **Reads the family's pause and the switches once more, right before
     the write** (A1, 11).
   - **Calls `saveDecision(..., "scribbles")`** with `only: { author,
     GID }` from that read, as the teacher's route does
     (`routes.ts:618`). So a kid's removal, a teacher's click or a kid's
     edit in between makes the write match nothing (A1, 3).
   - **Records why on a skip:** a skipped or unmatched version's
     `appliedBy` becomes `skipped:<why>`.
   - **Never applies a version twice:** `appliedAt` is never cleared. Not
     by `enterLine` (its reset leaves it), not by undo, not by an edit.
     So once claimed, a version is never applied again, even if the
     `skipped` write fails.
   - **One version's error doesn't stop the others:** it's logged as
     `keepLine` does (the version id and the error's name only, never its
     message) and stays claimed (A1, 10).
4. **At most `DECIDE_PER_RUN` (50) a run.**
5. **The hourly limit:** at most `DECIDE_PER_HOUR` (60) auto-decisions in
   any hour.
   - It's counted from the line's own claims (`appliedAt` in the last
     hour, whatever `appliedBy` became), which the applier writes first.
     It never counts from `ReviewDecision`, which can fail to be written
     or be deleted (A1, 7). A claim that ends skipped still counts, so the
     count errs high (A2, N3).
   - Past it, the Owner switch becomes "limit" (only where it is "on": an
     "off" the owner just chose stays "off"). Only the owner clears it, in
     the panel.
   - It writes one log line with the field `scribblesDecideLimit: true`
     for the alert (step 4's how-to).
6. **It logs counts only**, never words: `Scribbles decided: N approved,
   M sent back, K skipped (why)`.

Tests cover:
- each row of the table above;
- each guard;
- the races (a teacher's click, a kid's edit, a removal, a family paused
  between the check and the write);
- two runs at once;
- the send-back limit;
- the hourly limit and its log field;
- a failed switch read;
- each case of the freshness rule.

**What stays a teacher's (accepted, fails safe; A1, 12):** a version
skipped once is never looked at again. So a sentence that was skipped
(for example a paused family's, after the pause lifts), or a kid's
resubmission of the exact words Scribbles sent back, waits for a teacher,
as today.

### PR 3: the Owner switch "Scribbles decides" (screen)

- **`ownerSettings`** gains:
  - `autoDecide: "off" | "on" | "limit"` (default "off");
  - `autoDecideChangedAt`;
- **Who can change it:**
  - Only the owner (the existing `owner` middleware). The owner can turn
    it on or off, or clear "limit" to "on".
  - The applier can only set "limit".
- **What it can't do:** it can't make Scribbles decide where
  `REVIEWER_MODE` isn't "decide". The panel says so: "Scribbles decides
  only where the deploy says decide. Here it says: suggest."
- **The panel** (the mockup, after Audit B):
  - A group named "Scribbles decides" (the name doesn't change with the
    state), with one button whose words change, so focus stays on it:
    "Let Scribbles decide" (coral) and "Stop Scribbles deciding".
  - When it's on: "since today at 9:41 AM" (the pause line's `when()`),
    and "12 decisions in the last hour. He stops at 60."
  - When it's stopped by the limit: "Let Scribbles decide again" (plain,
    not coral), with a "Sure?" step like "Pause Scribbles?".
  - Where the deploy says suggest: "Scribbles decides: waiting.", and the
    stop button stays.
  - Each change is read out through `onSaid`, as AI reading is.
- Stopping needs no promote: the applier reads the setting before each
  sentence.
- Every change, by the owner or the limit, sets `autoDecideChangedAt` in
  the same write. So a resume applies only versions settled after it
  (PR 2, rule 2). The limit is one conditional write: `{autoDecide:
  "on"}` → `{autoDecide: "limit", autoDecideChangedAt: now}` (A3, 4).

### PR 4: the mode "decide" (inert while the Owner switch is off)

- `REVIEWER_MODES` gains `"decide"`, in `contract.ts`, `reviewer-env.sh`
  (its regex and comment) and the client's `isStatus` in
  `ReviewerSwitch.tsx`.
  - The client shows the Scribbles panel in **every mode except "off"**,
    including one it doesn't know (Audit A2, 20).
  - A test covers "suggest", "decide" and an unknown mode.
- In `index.ts`, in "decide":
  - the watch, the line and the hosted model (`askHosted`) run (as in
    "suggest"); without the hosted model, writing ties would fall back to
    a send-back (A1, 9);
  - the applier runs straight after `keepLine`, before `askHosted`;
  - the old reviewer does **not** run.
- The `reviewer` function gets `concurrency: 1` too, beside
  `maxInstances: 1` (A3, 5). Two runs at once can't double-apply anyway
  (the claim), and rule 1 keeps an old revision's leftovers harmless.
- `scribbles-watch.yml`, which runs only in "suggest", also runs in
  "decide".
- The Teacher page's cards show the line's suggestions in "decide",
  whatever the stored source pick is (`reviewQueueFor`, `waitingCounts`,
  `worryingAmong`).
- **The teachers' pause:**
  - In "decide", pausing stops the applier. The line keeps reading, so the
    cards still have suggestions.
  - The panel's words in "decide" say so: "Scribbles: on, and deciding."
    with "Pausing stops him approving and sending back. He keeps reading,
    and only suggests." Paused: "Scribbles: paused. He isn't approving or
    sending back. Teachers make every choice." ("He", as the page already
    says.)
  - In "suggest" the words stay as today.
  - The QA Wolf names ("Pause Scribbles", "Turn Scribbles back on") stay
    the same.
- In "decide", the panel's "Notes on the cards" choice is hidden, since
  the cards always come from the line (A1, 17).

### PR 5: teachers see Scribbles' decisions (screen)

- `GET /Admin/decisions` sends `decidedBy` for each sentence.
- Recent decisions shows "Scribbles decided" on each of Scribbles'
  decisions.
- The "Recent decisions" opener stays as it is (a QA Wolf name). Inside
  the open list, a group "Show" with "All decisions" and "Only Scribbles'
  decisions" (`aria-pressed`, styled like At a glance's filter: the
  chosen one filled with ink). The list is named "Scribbles' decisions"
  while that filter is on. A filter change and "Show older" are read out
  in the page's status line ("Showing Scribbles' decisions: 12.",
  "Showing 50 more."), and focus stays on the button (Audit B, 1 to 3
  and 11).
- "Only Scribbles' decisions" asks the server for them alone
  (`GET /Admin/decisions?by=scribbles`), with its own 50 and "Show older".
  It pages on `decidedAt` and `_id` together, so a tie at a page's edge
  isn't skipped (A2, N5). So a teacher can reach every one of them, not
  only those among the newest 50 of all decisions (A1, 8). A test with
  more than 50.
- Undo works on them as on a teacher's, and PR 1 makes it stick.
- Its QA Wolf names stay ("Recent decisions", "Take out of gallery", "Undo
  send back").

## Order

- PR 3's field is defined before PR 2 uses it: PR 2 reads it through a
  small `readAutoDecide()` added in PR 2, with the schema field. PR 3
  adds the route and the screen.
- The owner's step 6.2 ("decide" on staging) waits for all five, so
  teachers can tell Scribbles' decisions apart (A1, 15).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `REVIEWER_MODE` "off" or "suggest", nothing is ever applied | Applier test per mode; `index.ts` test | |
| With the Owner switch off (the default), nothing is applied, even in "decide" | Applier test | |
| Every step that tells a teacher waits for a teacher: `teacher` steps, and approve or send-back with a `teacher` field | An applier test per kind, using each `teacher` line in `decide.ts`; the class week's worry gate at 6.2 | |
| An undone decision is never decided again by Scribbles | Tests: undo, then a run; undo, then edit away and back; undo with the decision record missing | |
| No third send-back by Scribbles | Test (`redoCount` at `MAX_SEND_BACKS`) | |
| The shadow report counts only teachers' decisions | Test | |
| Paused families, the removed-kid stand-in, test accounts and line-test kids are never auto-decided, even when it happens mid-run | Tests, with the races | |
| A teacher's click or a kid's edit always wins over Scribbles | A race test (`saveDecision`'s match) | |
| "suggest" works exactly as today: the line, the old reviewer, the cards, the pause words | The existing suite unchanged; client tests | |
| The teachers' pause is on screen in every mode except "off" | Client test with suggest, decide and an unknown mode | |
| The teacher's own approve, send-back and undo work as today | Route tests unchanged | |
| QA Wolf names stay (Admin.test.tsx:770) | That test; new names listed in each PR | |
| Words a kid sees are unchanged: the same tips, the same "Try again" | Tips come from `decided.tip`, the same ids; test | |
| No words or names in logs | Log test | |
| Sense stays off in production | `senseOffInProduction.test.ts` unchanged | |
| Every other test passes | `npm test` in `backend` and `client` | |

## Questions, with Claude's recommended answers (taken under the standing permissions unless the owner says otherwise)

- **Q1. Two switches (the deploy's mode and the Owner panel), both needed
  to decide?** Recommended: yes. The deploy can't be changed quickly, and
  the panel can stop it at once. Two keys means a mistaken deploy alone
  decides nothing.
- **Q2. The hourly limit:** 60 auto-decisions an hour (a class of 30
  writing twice an hour), and 50 a run. Recommended: yes. The owner can
  raise it later.
- **Q3. Backlog:** only versions settled after the switch went on are
  applied. Recommended: yes.
- **Q4. Line-test kids skipped:** recommended yes. The class week's
  made-up kids (6.2) are where decide is tested.

## Tools

Defaults (`.claude/playbook.md`), plus:

| Job | Tool |
|---|---|
| Mockup | One design page with the three screens (Owner switch, Scribbles panel in decide, Recent decisions) |
| Security | "scan changes", low, on every PR here: each touches `backend/controllers` or `backend/reviewer` (A2, N4); standing permission |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 8 important: undo's line reset changed "suggest"; the undo mark could silently fail; a removal mid-run let the stand-in be decided; no send-back limit; the backlog rule missed mode, unpause and limit; the shadow report would count Scribbles as a teacher; the limit counted records that can fail; Recent decisions' 50 hid older decisions. 8 nits: askHosted and the watch in decide; errors and logs; a pause mid-run; skipped versions wait for a teacher; a required decider argument and real tip ids; PR order; Recent decisions without paused families (not asked for); the source pick in decide. 1 older: `sentBackFor` counts suggested send-backs, not real ones | All 8 important and 7 nits taken in above. The paused-families filter on Recent decisions was dropped (nobody asked for it). The older one is listed for the owner: with the limit on real send-backs (A1, 4), a kid is never sent back a third time either way. |
| A2 | fixes check | 16 of 17 fixed; 1 important (N1, the rest of A1 5: an unpause or a deploy change could still apply versions settled while a switch was off); 4 nits (the shadow report's fallback; the limit count's wording; scans on PRs 3 and 5; paging ties); A1 13 stays older | N1: `liveSince`, set and cleared by the applier's own runs. All 4 nits taken in. |
| B1 | mockup (accessibility) | All text passes AA. 4 important: two buttons named "Recent decisions"; the filter had no group and showed its choice by coral alone; filter and "Show older" changes not read out; the Owner switch's change not read out. 7 nits: group names with the state in them; "on" with no button where the deploy says suggest; a coral "go" after a safety stop; unclear words; no paused state in decide, and "it" vs "He"; a label on a plain div; the list's name when filtered | All 11 taken into the mockup and PRs 3 to 5 |
| A3 | the backlog fix, asked for by the owner | 3 important: a pause and unpause between two applier runs was never seen; a run's own start time as `liveSince` let in versions settled earlier in that run; one failed clear left a stale `liveSince`. 3 nits: the "set if missing" write raced the owner route; overlapping revisions in a deploy (`concurrency` not 1); the non-"decide" clear would sit after the "off" return | `liveSince` dropped. Instead: the line saves the mode it settled in (only "decide" counts), and each switch keeps its last change time in the same write as the change; a version must have settled after all of them, every switch must be on right before the write, and `FRESH_MS` stays as a backstop. The limit is one conditional write; `concurrency: 1`; the applier runs straight after `keepLine`. Nit 6 is moot (nothing to clear) |
| A3 follow-up | the new backlog rule | Holds: all 6 fixed or moot; 0 important; 4 nits (a missing change time; clocks a little apart; an old revision's last run in a deploy; a failed limit write) | Nits 1, 2 and 4 taken in; nit 3 accepted and written down |
| C1 | PR 1 code (high) | 0 important; 7 nits (a missing author passed the guard; the no-leak test missed /MyPage, the gallery and Recent decisions; the edit-away-and-back case wasn't run through the route; the shadow report's use of the filter wasn't tested; PR 2's read of a `select: false` field could fail open; `decidedBy` had a default; the deciders list written three times) | 6 taken in (nit 5 in PR 2's plan). Nit 6 dropped: removing the default broke 20 tests' fixtures, and `saveDecision`'s required argument already stops a forgotten decider in the app |
| C2 | PR 2 code (high) | 1 important: versions set aside without a claim (test kids, a sentence gone, a tip not real) were picked again every run, so a line test's 50+ could crowd out every real kid. 5 nits: the limit tripped at the run's start even with nothing waiting, and a test kid could trip it; a failed limit write lost the run's counts; tests missing for a teacher's click, a kid's edit and a family pause between read and write, the count within a run, and a switch off mid-run; the plan still said database clocks; an existing assertion changed (the line's step now carries its mode) | All taken in: set-aside versions are marked without a claim and left out of the query (a test with 51 line-test kids and 1 real one, failing on the old code); the limit is checked only before a claim and logged only when it changed the switch; counts are logged before a failed limit write goes up; the 6 tests added; the plan's clocks paragraph fixed; the changed assertion named in the PR |
| C3, B2 | PR 3 code (high) and the built screen | C3: 0 important; 6 nits (a press while still at the limit was undone at once; the read-out said "on" while the screen said "waiting"; "Sure?" opened on Yes; "more than 60" was wrong; "deploy" is a developer word, and the date helper was copied; test gaps); 1 older (the limit's time was the run's start). B2: 1 important (the read-out could say "on" while the screen said "waiting"); 8 nits (an old failure left in "Sure?"; a failed "Sure?" closed; focus dropped while saving; focus moves over the read-out; "more than 60"; "turn him back on" vs the button; "deploy"; test gaps) | All taken in: the read-out comes from the state the panel shows; "Sure?" opens on "Keep him stopped", clears an old failure, and stays open on a failed save; the buttons use aria-disabled, so focus stays put and moves only when "Sure?" closes; "He reached 60 decisions in an hour", and when he can start again; "This site isn't set up for Scribbles to decide yet"; the server refuses "on" from "limit" while the last hour is still at 60; the limit's time is when it's written; one shared date helper; the tests added |
| C4, B3 | PR 4 code (high) and the built panel | C4: 0 important; 9 nits (a failed read of the owner's switch hid the pause button; "deciding" didn't need its time or the worker; decide without the Cloudflare keys would turn a writing tie into an automatic send-back; no alert doc for the new log fields; seed-dev in decide; a mode the page doesn't know got the suggest words; a shared class; a notes pick saved but unused in decide; test gaps); 1 older (a failed status read hides the panel). B3: 0 important; 8 nits (pause words when not deciding; "on" said too little; the worries line; the same thing said twice while the question is open; the two panels can disagree when a teacher pauses; what he already decided; an unknown mode's words; the read-out on turning back on) | All taken in but two: the deploy now makes "decide" only suggest without WORKER_KEY and the Cloudflare keys; "deciding" needs the switch's time and the worker, and a failed read says not deciding; the alert fields are in docs/scribbles-watch-alerts.md; a notes pick is refused in decide; the panel's words fit every state, an unknown mode gets plain words, and the read-out says "back on, and deciding"; tests added. Left for later: keeping the Owner panel and the teachers' panel in step when a teacher pauses (B3, 5), and showing a message when the panel can't load (C4, older) |
| C5, B4 | PR 5 code (high) and the built list | C5: 3 important (an older page that arrived after the view changed was added to the new list; an undo in his list fetched it again and lost the older pages; impossible dates and paging without the filter reached the query); 7 nits; 1 older. B4: 5 important (the buttons didn't wait while older ones loaded; Show older with none older dropped the keyboard; a failed Show older had no message of its own; the tag wasn't linked to its button; nothing said Show older brings more); 4 nits | All important taken in: answers that arrive after the view changed are dropped, and the other buttons wait while older ones load; an undo in his list takes the sentence out where it is; the keyboard stays in the list; "We couldn't load the older ones. Press Show older to try again."; the tag describes its undo button; the server refuses impossible dates and `before` without `by=scribbles`; tests for each. Low scan: 0 findings, verified. Merged as #519 |
| A2 follow-up | N1's fix checked | N2-N5 fixed; 1 important (`liveSince` could stay set while the mode was "suggest" or the Owner switch flipped between runs, and with `FRESH_MS` gone, an old backlog could be applied); 1 nit (line-test kids could use up the hourly limit) | Both taken in: `FRESH_MS` kept as a second limit; `liveSince` cleared by every non-"decide" tick, by any Owner-switch change, and by the applier, which runs while paused; test kids skipped before the claim. Past 2 rounds: the owner's call whether this needs another look |

## The owner's OKs

- Start: "Yes, park step 3 and start decide mode" (Dec 17).
- Plan: under the standing permissions once Audit A has no open important
  finding. Decide mode is off by default and changes nothing until the
  owner turns on both switches, so building it doesn't make Scribbles less
  strict. Turning it on (6.2, 6.3) is the owner's.
- Mockup: one design (https://claude.ai/artifact/YMfLBNkjCwhkrK6rRcoc65),
  revised after Audit B. Claude's pick under the standing permissions; the
  owner can change it on the PRs that build the screens.
