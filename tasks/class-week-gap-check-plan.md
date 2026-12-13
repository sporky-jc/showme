# Plan: the class-week gap check counts only the class week's own lines

## Size

Normal: it changes how a report measures (`backend/reviewer/eval/classWeekReport.ts`).
It changes no decision Scribbles makes.

## The problem

The class-week gate "the worker never goes quiet for 30 minutes" is measured by
`workerGaps` (`classWeekReport.ts:141`). It reads **every** review line in the
week, line-test lines included.

On Mon Dec 7 it showed a 33-minute gap at 8:43pm PT. The midweek line test's
20 sentences went in at 8:34pm. Their answers were deleted when the set was put
again at 9:18pm, so the check saw sentences waiting with no answers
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

- `classWeekReport.ts`: `workerGaps(from, to, sentences)` takes the class
  week's sentence ids and reads only their lines. `classWeekReport` already
  works those ids out (`classSentences`, about line 189) and passes them.
- `backend/tests/classWeekReport.test.ts`, tests first:
  - a line-test line with no answers doesn't make a gap;
  - a line-test line's answers don't hide a class-week gap;
  - the three existing cases still pass with the class week's lines.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A class-week sentence waiting over 30 minutes with no answer is a gap | The existing tests, now with class-week lines | |
| A quiet worker with nothing to read isn't a gap | The existing test | |
| The other gates (worry within an hour, no wrong approvals) | Untouched; `git diff --stat` | |
| No decision Scribbles makes changes | Only the report file and its test change | |
| Backend tests pass | `npx vitest run` | |

## Tools

Defaults (Normal): Audit A, then the owner's OK; tests first; Audit C at medium.
A security scan isn't required: it's a report, not one of the reviewer's
safety checks. It's the owner's call if they want one.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Start: "Start item 1" (Dec 13), item 1 of `tasks/after-week-plan.md`.
- Plan:
