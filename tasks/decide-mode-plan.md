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
- **Undo sticks** (Audit A on the readiness plan, items 2 and 18):
  - `factsFor` (`reviewer/line.ts`) sets `undone` when a decision on these
    exact words has an `undoneAt` (`ReviewDecision {sentence, show,
    undoneAt}`). The decider already answers `undone` with a teacher
    (`decide.ts:342`); nothing set it until now.
  - The teacher's undo route also puts that line version back to
    "waiting" (with `decided` cleared), so the next run settles it as
    `teacher: "undone"` and the card asks a teacher.
  - Tests: undo, then a step; undo, then the kid's same words entering
    again; an undo with no line record.
- **`decidedBy`:**
  - `ReviewDecision.decidedBy` accepts `"scribbles"`.
  - `Sentence` gains `decidedBy` (`"teacher"` or `"scribbles"`).
    `saveDecision` writes it in the same write as the decision, and undo
    and a kid's edit clear it.
  - `saveDecision` takes the decider's name; the teacher's route passes
    `"teacher"`.

### PR 2: the applier (nothing calls it yet)

`reviewer/apply.ts`, `applyLineDecisions({ now })`. On each run it does,
in order:

1. **It stops when any switch says no.** It reads `REVIEWER_MODE`, the
   Owner switch (PR 3), the teachers' pause and the hourly limit, **all
   before each sentence**. A failed read counts as "no" (as `pausedNow`
   does in `queue.ts`).
2. **It picks versions** where all of these hold:
   - `state: "decided"`;
   - `decided.step` is approve or send-back;
   - no `decided.teacher`;
   - not yet applied;
   - `decidedAt` is at or after the time the Owner switch was turned on.
     So switching on never empties a backlog the teachers were already
     working through (its sentences stay theirs).
3. **For each version:**
   - re-reads the sentence;
   - checks `mayAutoDecide`;
   - checks that the words still hash to the version;
   - checks that no undone decision exists for these words;
   - then calls `saveDecision(..., "scribbles")`. That call already matches
     only a waiting sentence with these exact words, so a teacher's click
     or a kid's edit in between wins.
   - It marks the version `appliedAt` (a new field), applied or not, with
     why when not (`appliedBy: "scribbles" | "skipped:<why>"`). So a
     version is looked at once, and the trail shows why.
4. **At most `DECIDE_PER_RUN` (50) a run.**
5. **The hourly limit:** at most `DECIDE_PER_HOUR` (60) auto-decisions in
   any hour, counted from `ReviewDecision {decidedBy: "scribbles",
   decidedAt}`.
   - Past it, the Owner switch's state becomes "stopped: hourly limit",
     which only the owner clears (in the panel).
   - It writes one log line with the field `scribblesDecideLimit: true`
     for the alert (step 4's how-to).
6. **It logs counts only**, never words: `Scribbles decided: N approved,
   M sent back, K skipped (why)`.

Tests cover each column of the table above, each guard, the
teacher-in-between race, the limit and its log field, a failed switch
read, and the backlog rule.

### PR 3: the Owner switch "Scribbles decides" (screen)

- **`ownerSettings`** gains:
  - `autoDecide: "off" | "on" | "limit"` (default "off");
  - `autoDecideChangedAt`;
  - `autoDecideOnAt`.
- **Who can change it:**
  - Only the owner (the existing `owner` middleware). The owner can turn
    it on or off, or clear "limit" to "on".
  - The applier can only set "limit".
- **What it can't do:** it can't make Scribbles decide where
  `REVIEWER_MODE` isn't "decide". The panel says so: "Scribbles decides
  only where the deploy says decide. Here it says: suggest."
- **The panel:**
  - a group "Scribbles decides" in Owner settings, with "Let Scribbles
    decide" and "Stop Scribbles deciding";
  - the limit's words when it tripped: "Stopped: more than 60 decisions in
    an hour.";
  - the time it was turned on.
- Stopping needs no promote: the applier reads the setting before each
  sentence.

### PR 4: the mode "decide" (inert while the Owner switch is off)

- `REVIEWER_MODES` gains `"decide"`, in `contract.ts`, `reviewer-env.sh`
  (its regex and comment) and the client's `isStatus` in
  `ReviewerSwitch.tsx`.
  - The client shows the Scribbles panel in **every mode except "off"**,
    including one it doesn't know (Audit A2, 20).
  - A test covers "suggest", "decide" and an unknown mode.
- In `index.ts`, in "decide":
  - the watch and the line run (as in "suggest");
  - the applier runs after `keepLine`;
  - the old reviewer does **not** run.
- The Teacher page's cards show the line's suggestions in "decide",
  whatever the stored source pick is (`reviewQueueFor`, `waitingCounts`,
  `worryingAmong`).
- **The teachers' pause:**
  - In "decide", pausing stops the applier. The line keeps reading, so the
    cards still have suggestions.
  - The panel's words in "decide" say so: "Scribbles: on, and deciding."
    and "Pause Scribbles: it stops approving and sending back, and only
    suggests."
  - In "suggest" the words stay as today.
  - The QA Wolf names ("Pause Scribbles", "Turn Scribbles back on") stay
    the same.

### PR 5: teachers see Scribbles' decisions (screen)

- `GET /Admin/decisions` sends `decidedBy` for each sentence.
- Recent decisions shows "Scribbles decided" on each of Scribbles'
  decisions, plus a filter button, "Only Scribbles' decisions", so a
  teacher can check them and undo any.
- Undo works on them as on a teacher's, and PR 1 makes it stick.
- Its QA Wolf names stay ("Recent decisions", "Take out of gallery", "Undo
  send back").
- Recent decisions leaves paused families out, as the queue does (Explore
  found it doesn't today).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `REVIEWER_MODE` "off" or "suggest", nothing is ever applied | Applier test per mode; `index.ts` test | |
| With the Owner switch off (the default), nothing is applied, even in "decide" | Applier test | |
| Every step that tells a teacher waits for a teacher: `teacher` steps, and approve or send-back with a `teacher` field | An applier test per kind, using each `teacher` line in `decide.ts`; the class week's worry gate at 6.2 | |
| An undone decision is never decided again by Scribbles | Tests: undo, then step and apply; undo, then re-entry | |
| Paused families, the removed-kid stand-in, test accounts and line-test kids are never auto-decided | Tests | |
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
| Security | "scan changes", low, on PRs 1, 2 and 4 (`backend/controllers` and `backend/reviewer`, and `.github/scripts`); standing permission |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Start: "Yes, park step 3 and start decide mode" (Dec 17).
- Plan: under the standing permissions once Audit A has no open important
  finding. Decide mode is off by default and changes nothing until the
  owner turns on both switches, so building it doesn't make Scribbles less
  strict. Turning it on (6.2, 6.3) is the owner's.
- Mockup: <date, which one>
