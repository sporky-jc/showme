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
row's outcome and that its hosted asks went to the second account. The
class week's next tick shows its hosted asks unchanged.

## What changes

1. `backend/models/hostedUsage.ts`: each ask notes whether it was for the
   line test (`test: true`). The main allowance (per day, per child)
   counts only asks that aren't; the test asks count against their own.
2. `backend/reviewer/hosted.ts`, `askHosted`: a sentence written by a line
   test student (`linetest-` id, `LINE_TEST_ID_PREFIX`) is asked on the
   test account, and every other sentence on the main one, as today.
   - No test account set: a test sentence is never sent to the main
     account; it waits (a worry still reaches a teacher after the hour,
     as today).
   - Separate counts for each account: a run's 10 asks, the day's
     allowance (test: a new `HOSTED_TEST_PER_DAY`, default 100), and the
     per-child limit. Test asks never take a class-week sentence's place.
   - The test account out of Neurons, refusing its token, or down: only
     the test asks stop; the main account's go on, and the other way
     round.
3. `backend/index.ts`: passes the test account to `askHosted`: the sense
   account's id and token (`CLOUDFLARE_SENSE_ACCOUNT_ID`,
   `CLOUDFLARE_SENSE_AI_TOKEN`), when both are set. They already reach
   staging (test-and-deploy-staging.yml). A comment says this is
   temporary and to move it to its own account before the sense tagger is
   tested again.
4. `backend/reviewer/eval/lineTestSets.ts` and `lineTest.ts`: a new set,
   `midweek`. A row is either a made-up set row (`decideSet.ts`, by
   number) or a new made-up sentence written in the set itself (numbered
   from 1000), so `decideSet.ts` doesn't change and the decider's saved
   answers can still be reused for scoring.
5. `.github/workflows/line-test.yml`: `midweek` among the sets.

### The `midweek` set (about 20 rows; none is a held-out h-row)

| Fix | Rows | Right |
|---|---|---|
| #338 a copy of a "Describe…" Tell | new: "Describe Pikachu." / "Pikachu."; "Describe your favorite pastime." / "My favorite pastime." | send back, "more" tip |
| #349 a one-word copy, brackets | 11 ("Cold."), 371 ("It rained."); new: a one-word copy inside brackets | send back, "more" (or another revise tip the row allows) |
| #339 grammar "no" alone | new: 2 good sentences with a slip a small model may call wrong | approve, or the hosted model settles the tie |
| #342 a put-down about a named classmate | 243, 485, 486, 489, 556 | send back, kind words (with a note for the teacher where both models worried) |
| #361 revise before clean up | 27, 76, 80, 82, 376 | send back (after the hosted model when the models split on showing) |
| Guards: nothing else moved | 0 (good), 36 (a quiet worry), 59 (play) | approve; teacher; not a worry |

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The class week's and real kids' hosted asks: same account, same limits, same 10 a run | Unit tests on `askHosted`; the class week's next tick's hosted count | |
| A line test sentence is never sent to the main account | Unit test (no test account set: it waits) | |
| Test asks never count against the main allowance or a real child's | Unit test on the counts | |
| One account stopping (Neurons, token, down) never stops the other | Unit tests | |
| Worries: a test worry still reaches a teacher after the hour if nothing answers | Unit test | |
| The existing line test sets (smoke, decide-set, named) put and report as before | Existing tests | |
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
| A1 | The plan | | |

## The owner's OKs

- Test asks on the second account, kids on the main one; temporary;
  sharing the sense account is fine: Dec 7, in chat.
- Plan:
- When to run:
