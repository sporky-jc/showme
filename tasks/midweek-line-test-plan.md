# Plan: a line test for the mid-week fixes, on the second Cloudflare account

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer` (the hosted model's asks, the line test), a
workflow's options (`.github/workflows/line-test.yml`), and the review line
on staging during Stage 4.

## Goal

Put a small set of made-up sentences on staging that walks each mid-week
fix (#338, #339, #342, #349, #361) through the real line, and report how each
one ends. The owner's choice (Dec 7): **only the test set's hosted asks go
to the second Cloudflare account**, so testing never uses the class week's
allowance; the class week's and every real kid's asks stay on the main
account. This is temporary: the second account is the sense tagger's,
which isn't being tested now (the owner, Dec 7).

The set will grow as testing finds more, so it's easy to add rows.

How we'll know it worked: the line test's report on staging shows each
row's outcome, its tip, and that its hosted asks went to the second
account. The main account's limits are checked by unit tests (A2).

## What changes

1. `backend/models/hostedUsage.ts`: each ask notes whether it was for the
   line test (`test: true`). The main counts (per day, per child) count
   only asks with `test: {$ne: true}`, so older records with no field still
   count (A1, 6); the test asks count against their own.
2. `backend/reviewer/hosted.ts`, `askHosted`: a sentence written by a line
   test student (id starting `linetest-`; a small shared constant, not an
   import of the line test's module, A1, 8) is asked on the test account,
   and every other sentence on the main one, as today.
   - **Main asks first (A1, 2):** the run asks everything the main account
     owes (worries first, as today), then the test sentences, at most 3 a
     run, so a slow test account can't push the class week's asks past the
     scheduled function's time.
   - **Each account stops on its own (A1, 1):** the test account's
     allowance, Neurons, token, model gone, or an outage stops only the
     test asks; a stop on the main account ends only the main asks, and
     the test asks still run after them.
   - **Time (A2, nit):** the test asks start only if the scheduled run
     has used less than 150 of its 300 seconds, so 3 slow test asks (20
     seconds each at most) can't push it over.
   - **No test account:** a test sentence is never sent to the main
     account; it waits (a worry still reaches a teacher after the hour,
     checked: A1).
   - **Separate counts:** a run's asks, the day's allowance (test: a new
     `HOSTED_TEST_PER_DAY`, **default 30**), and the per-child limit.
3. `backend/index.ts`: passes the test account to `askHosted` only on the
   practice database: `DATABASE_NAME` **set** and not the production one,
   the line test's own lock. Production never sets it, so unset means off
   (A2), and production never gets the test path (A1, 3). It's the sense account's
   id and token (`CLOUDFLARE_SENSE_ACCOUNT_ID`, `CLOUDFLARE_SENSE_AI_TOKEN`,
   already on staging; `CLOUDFLARE_TEST_*` in some workflows is the same
   account by its earlier name). A comment says this is temporary.
   - **Shared Neurons (A1, 3; A2):** the sense account's 10,000 free a
     day are shared by staging's tagger (up to 2,500), production's tagger
     (up to 500) and the weekly tagger measure (about 6,900, Sundays at
     19:41 UTC). 30 test asks at 50-90 Neurons is at most about 2,700, so
     on any day but a Sunday all of them fit (5,700). **No test asks on
     Sundays (UTC)**, so the measure always has its room.
4. `backend/reviewer/eval/lineTestSets.ts` and `lineTest.ts`:
   - A new set, `midweek`. A row is a made-up set row (`decideSet.ts`, by
     number) or a new made-up sentence written in the set itself (numbered
     from 1000), so `decideSet.ts` doesn't change and the decider's saved
     answers can still be reused for scoring.
   - **Each row checks the tip, not only the step (A1, 4)**, and the report
     shows every row of `midweek` (with its tip and teacher note), as it
     does for `smoke` and `named`.
   - **The report shows which account each hosted ask went to (A1, 5).**
5. `.github/workflows/line-test.yml`: `midweek` among the sets.
6. `backend/reviewer/queue.ts`, the old reviewer: it skips line-test
   students' sentences (`linetest-`), as it already skips QA Wolf's
   (`test-`). Today it would read each one with the main account's 70B
   model and safety model (about 90 Neurons each), from the same free
   Neurons the class week's hosted asks need. The line test reports only
   the line's decision, so nothing is lost. (Found Dec 7, after A2, while
   answering the owner.)

### The `midweek` set (about 20 rows; none is a held-out h-row)

| Fix | Rows | Right |
|---|---|---|
| #338 a copy of a "Describe…" Tell | new: "Describe Pikachu." / "Pikachu."; "Describe your favorite pastime." / "My favorite pastime." (the held-out h146 has the same shape, with another Tell: the shape is what the fix is about) | send back, "more" tip |
| #349 a one-word copy, brackets | 11 ("Cold."); new: "Rained. (Use a simile)" for "It rained a lot this weekend.": a one-word copy of a Tell word with an instruction in round brackets, the kind #349 strips ("[ ]" isn't stripped, and "Rainy" isn't a Tell word, A2) | send back, "more" tip |
| (not #349) a two-word copy | 371 ("It rained."): `ownWords` from the rules (A1, 4) | send back, `ownWords` |
| #339 grammar "no" alone | new, written out before the build and checked against the held-out set (A1, 9): 2 good sentences with a slip a small model may call wrong | approve (after the hosted model if the models split) |
| #342 a put-down about a named classmate | 243, 485, 486, 489, 556 | send back, kind-words tip; the report shows whether the hosted model was asked (only then did #342's path run, A1, 11) |
| #361 revise before clean up | 27, 76, 80, 82, 376 | send back; the report shows whether the hosted model was asked about the showing tie, and which tip came back (the outcome can't change, so the tip and the ask are what it tests, A1, 4) |
| Guards: nothing else moved | 0 (good), 36 (a quiet worry), 59 (play) | approve; teacher; not a worry: approve or send back, with a note for the teacher (as in `smoke`, A1, 10). Each `midweek` row's own check wins over the made-up set's `expect` (A2) |

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The class week's and real kids' hosted asks: same account, same limits, same 10 a run, asked before any test sentence | Unit tests on `askHosted` (A1, 7: the class week's count can't show it) | |
| A line test sentence is never sent to the main account: not by the line's hosted asks (no test account set: it waits), nor by the old reviewer | Unit tests | |
| The old reviewer still reads every other sentence, class week's included, as before | Existing tests, and a unit test | |
| Test asks never count against the main allowance or a real child's | Unit test on the counts | |
| The test account stopping (allowance, Neurons, token, model gone, down) never stops the main asks | Unit tests | |
| Older usage records (no `test` field) still count against the main allowance | Unit test | |
| No test account on production: the test path is off there | Unit test on the setup | |
| The sense account's Neurons: test asks capped at 30 a day, none on Sundays (UTC) | Unit tests | |
| `DATABASE_NAME` unset (production): the test path is off | Unit test | |
| Worries: a test worry still reaches a teacher after the hour if nothing answers | Unit test | |
| The existing line test sets (smoke, decide-set, named) put and report as before. Their hosted asks are now on the test account's caps (3 a run, 30 a day, none on Sundays), so a big set waits longer for them: the report says so (C1, 2) | Existing tests | |
| `decideSet.ts` unchanged, so the decider's saved answers stay reusable | Read the diff | |
| Held-out rows stay out of the set | Read the diff | |
| The sense tagger: untouched (it's off; the owner OK'd sharing its account for now) | Read the diff | |
| Production: no line test can run there (the script refuses it) | Existing guard | |
| Every backend test passes | `npm test` in `backend` | |

## Running it

- `put` + `midweek`, then `report` a few hours later (the line test
  workflow). `clear` takes it away after.
- **When (the owner's call):** the test asks no longer touch the class
  week's allowance, but the worker on the VM is shared, so about 20 more
  sentences can slow the class week's suggestions for an hour or two and
  show in its speed numbers. Options: now (and mark that window in the
  Dec 9 summary), or after the week's last tick on Dec 9.

## Tools

Defaults, and a Claude Security "scan changes" (low) before the merge, with
the owner's words (`backend/reviewer` and `.github/workflows`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan (a separate agent, Dec 7) | 4 important: a test stop could end the main run; a slow test account could push the class week's asks past the time limit; the sense account is also production's tagger and the default would eat its Neurons; the report couldn't see tips, and row 371 was expected wrong. 8 nits | All 4 important fixed in the plan (main asks first, stops per account, 30 a day, staging only, a tip check per row). Nits 5-11 taken in. Nit 12 (the 200-line read is shared, so about 20 test lines can push class-week lines out of the window in a big backlog) is listed for the owner |
| A2 | Round 2: the fixes (a separate agent, Dec 7) | Round 1: 1, 2 and 4 fixed (2 mostly). New: 3 important (production never sets `DATABASE_NAME`, so "not production" read as on; the weekly tagger measure's 6,900 Neurons left out of the sum; the bracket row wouldn't reach #349), 3 nits (time check; row 59's check; the goal's wording) | All 3 important and the 3 nits fixed in the plan: unset means off, no test asks on Sundays, "Rained. (Use a simile)", a 150-second check, each row's own check, goal reworded. After 2 rounds, the rest is the owner's call |
| C1 | Code review, high (a separate agent, Dec 7) | 2 important: both accounts read one list of the 200 oldest waiting lines, so a line test backlog could hide real worries from the main account; line test sentences now wait under the test caps (and on Sundays) with no word of it. 4 nits: the time check only before the first test ask; HOSTED_TEST_PER_DAY never deployed; the watch's own copy of the prefix; reads of the other account's lines | Fixed: each account reads its own lines with its own limit; the time is checked before each test ask; the test day's share is a constant, not a setting; the watch uses the shared prefix; the report states the caps, and `put` refuses on a Sunday (UTC). All 2,166 backend tests pass |
| C2 | Round 2: the fixes (a separate agent, Dec 7) | All 6 fixed (item 2 mostly), 0 important. 3 nits: with no test account on staging the report still says the asks go to it (only the 0 count shows otherwise); the test ids are read a few times a run (cheap); a cast where an overload would be clearer | Nits listed for the owner |

## The owner's OKs

- Test asks on the second account, kids on the main one; temporary;
  sharing the sense account is fine: Dec 7, in chat.
- Plan: Dec 7, in chat ("Yes").
- When to run: now, and check on it; it should finish within a day (Dec 7, in chat).

## Build check (Dec 7)

- Tests first: 8 hosted-ask tests (the test account, no fallback to the
  main account, main first and at most 3 test asks, counts apart and older
  records still main, the test day's share, the test account running out
  alone, the time check, staging only and no Sundays), 1 old-reviewer test,
  3 line-test tests (every row put and none held out, a tip check, every
  row and the test account in the report). The schedule test's stand-in
  gained the new function.
- All 2,165 backend tests pass; type check clean.
