# Plan: the class-week gap check counts only the class week's own lines

## Size

Big: the file is under `backend/reviewer` (`eval/classWeekReport.ts`), and the
playbook puts anything there in Big. It changes how a report measures, not any
decision Scribbles makes.

## The problem

The class-week gate "the worker never goes quiet for 30 minutes" is measured by
`workerGaps` (`classWeekReport.ts:141`). It reads **every** review line in the
week, line-test lines included.

On Mon Dec 7 it showed a 33-minute gap at 8:43pm PT. The midweek line test's
20 sentences went in at 8:34pm. Their answers were deleted when the set was put
again at 9:18pm, so the check saw the class sentences waiting while the
worker's answers to the test had been deleted
(`tasks/stage4-verdicts.md:41-45`). Clearing a test set can make more false gaps
appear after the fact.

## Goal

The gap check reads only the class week's own lines: the sentences the made-up
kids wrote (`ClassWeekRow.sentence`). Both the waiting and the answers come from
those lines. So another test sharing the worker, or a test set being cleared,
can't make or hide a gap. The owner OK'd this on Dec 7
(`tasks/stage4-verdicts.md:65`).

**Honest consequence:** the Dec 7 gap would still count. The class-week
sentences really did wait about 33 minutes behind the line test
(`stage4-verdicts.md:43`). That is a real wait for the kids. What goes away is
the false gaps from deleted answers.

How we'll know it worked: the next class week's report. Until then, the tests
below.

## What changes

- `classWeekReport.ts`:
  - `workerGaps(from, to, sentences)` takes the class week's sentence ids
    and reads only their lines (first and second tries: a rewrite keeps the
    same sentence id). `classWeekReport` already works those ids out
    (`classSentences`, about line 189) and passes them.
  - **What a gap means, said truly** (Audit A): a gap is now "a class
    sentence waited over 30 minutes with no worker answer". It may be the
    worker busy with other work, which the watch alert rightly doesn't email
    about, not only an outage.
    - The `WORKER_GAP_MIN` comment changes to say so.
    - So does the report line: "Class sentences waiting over 30 min with no
      worker answer: N". The "(did the alert email you? ...)" question goes;
      the times stay.
  - **A sentence waiting only on the big helper isn't a worker gap**
    (Audit A): a still-waiting line counts only while it still needs a local
    reader (its `needs`), not when only "hosted" is left. Today other lines'
    answers often hide this; with class lines only, it would show.
- `backend/tests/classWeekReport.test.ts`, tests first:
  - a line-test line with no answers doesn't make a gap;
  - a line-test line's answers don't hide a class-week gap;
  - a second try (same sentence, new `showHash`) waiting with no answer
    counts;
  - a line waiting only on the big helper isn't a gap;
  - through `classWeekReport`: it passes the class week's sentences, and the
    report line has the new wording;
  - the three existing cases still pass with the class week's lines.

  A "replaced" line (an older version a kid edited) stays left out, with its
  answers, as today. It can't invent a gap, and second tries come after the
  first is decided, so it's rare (Audit A: older).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A class-week sentence waiting over 30 minutes with no answer is a gap | The existing tests, now with class-week lines | |
| The report says truly what a gap is, with no "did the alert email you?" | A test of the report line | |
| A quiet worker with nothing to read isn't a gap | The existing test | |
| The other gates (worry within an hour, no wrong approvals) | Untouched; `git diff --stat` | |
| No decision Scribbles makes changes | Only the report file and its test change | |
| Backend tests pass | `npx vitest run` | |

## Build check

- `classWeekReport.ts`:
  - `workerGaps(from, to, sentences)` reads only the class week's lines;
  - a line still waiting only on the big helper (every `need` is "hosted")
    isn't a gap;
  - the comment and the report line now say "Times class sentences waited
    over 30 min with no worker answer", with no "did the alert email you?".
- `classWeekReport.test.ts`: 11 tests (8 before).
  - New: another test's waiting lines don't make a gap; its answers don't
    hide one; a second try waiting counts; a big-helper-only wait doesn't
    count, while a line owed a local answer does; the report's new wording.
  - The second-try case passed before too, since every line counted then.
- All 2,872 backend tests pass; the typecheck is clean. No other file used
  the old wording.

## Tools

Defaults (Big): Audit A, then the owner's OK; tests first; Audit C at high.
Security scan: the path is on CLAUDE.md's list, but this is a report, not one
of the reviewer's safety checks. Recommended: no scan. The owner answers yes or
no with the plan OK.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| A1 | plan audit | 2 important (the size is Big: it's under `backend/reviewer`; a gap could now come while the worker answers other work, but the report still says "the alert should have emailed" and asks "did the alert email you?"), 3 nits (a line waiting only on the big helper reads as a worker gap, more often with class lines only; tests for a second try, for the report passing the sentences, for a replaced line; ask the owner yes or no on the scan), 1 older (replaced lines and their answers are left out) | Big, Audit C at high; the comment and report line say truly what a gap is, with a test; a line waiting only on the big helper isn't a gap; the tests added; the scan asked; the older one written down |
| C1 | code review (high) | 0 important; 3 nits (the line counted stretches but said "sentences"; no test proved the report passes the class week's sentences; the second-try test marked the first line "replaced", which a rewrite doesn't do), 2 older (a line sent back after the local worker kept failing hides its wait; lines a teacher decided meanwhile drop out, as logged) | "Times class sentences waited..."; a report-level test with another test's waiting line (dropping the filter makes it fail, tried); the second try's first line stays decided. The older ones stay listed |

## The owner's OKs

- Start: "Start item 1" (Dec 13), item 1 of `tasks/after-week-plan.md`.
- Plan: "OK plan, no scan" (Dec 13). Security scan: no (the owner).
