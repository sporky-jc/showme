# Plan: the soften check stops at any part when the run can't finish

Branch `claude/soften-early-warning`. From the "Not in this PR" list of
`tasks/soften-missing-welfare-plan.md` (Audit A's nit 3, #510).

## Size

Big, because it touches `backend/reviewer` (`eval/softenCheck.ts`), plus
`backend/scripts/ask-hosted-soften.ts`.

## Goal

Every part of the soften check must use one Score-the-decider run (the
workflow and the script both say so). Today the script only checks the
part it was asked for, so a run with a missing answer in a later part
passes parts 1, 2, 3... one a UTC day, and only stops at the part that
holds the gap. Those days and Neurons are lost: the owner has to start
again from part 1 with another run.

Example: a run where the second model's welfare answer timed out on row
#300, which lands in the last part (part 5). Today parts 1 to 4 pass, one
a day, and part 5 stops. After this, part 1's `--check` (before any ask)
stops with: "This run can't finish the soften check: a local model's
answer is missing for rows in other parts (part 5: #300). Every part must
use one run, so use another Score-the-decider run, and start again from
part 1." With gaps in two parts: "(part 4: #12; part 5: #300, #301)".

The question was a warning or a stop. A stop, because a run that can't
finish its last part can't finish the check at all, so asking the parts
before it only spends Neurons.

How we'll know it worked after merge: the new tests; a `--check` on a
complete run gives the same line as before.

## What changes

- `backend/reviewer/eval/softenCheck.ts`: a new `cantFinish(set, files,
  part)` gives the line to stop with, or nothing:
  - rows in this part with a missing answer: today's line; past part 1
    it adds "Every part must use one run, so start again from part 1."
    (someone on part 3 must start over too);
  - else rows in any other part with a missing answer: the new line,
    naming each part and its rows.
  - It works out the missing rows once, over every part, and groups them
    by part.
- `backend/scripts/ask-hosted-soften.ts`: uses `cantFinish` in place of
  its own `missingAnswers` line.
- `backend/tests/softenCheck.test.ts`: tests first. The two tests named
  "a run with a missing 'is it real?' answer can still do every part but
  the last" and "a run that stopped halfway: every part but the last stays
  the same" are renamed to say they cover `missingAnswers` for each part,
  and each gains a check that `cantFinish` stops part 1.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A complete run: every part goes on as today | A test: `cantFinish` gives nothing for every part of a complete run | ✅ |
| Rows missing in the part asked, at part 1: the same words as today | A test of the exact line | ✅ |
| `--check` on a complete run prints the same line as today | The `checkOnly` output unchanged in the diff | ✅ |
| Which rows count as missing (#508, #510) | `missingAnswers` unchanged in the diff; its tests pass | ✅ |
| The parts and the rows asked | `softenParts`, `rowsToAsk`, `runSoftenCheck` unchanged in the diff | ✅ |
| The live reviewer (`decide.ts`) | Unchanged in the diff | ✅ |
| The script still stops before asking anything, `--check` included | The call stays where the old line was, before `--check`'s exit; read in the diff | ✅ |
| Scribbles gets no less strict | Only the eval check changes, and it gets stricter | ✅ |

## Check by hand

The built script, `--check` on part 1, with made-up answer files for the
whole set (4 parts): a complete run prints "Part 1 of 4: 60 rows to
ask..." as before (exit 0). The same files with one welfare answer gone
on row #0 (in part 4): staging's code passes part 1 (exit 0); this branch
stops with "This run can't finish the soften check: ... (part 4: #0)..."
(exit 1).

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 0 / 4 / 0 | All 4 nits taken: two test names that would mislead are renamed and stop part 1; past part 1, the line for a gap in this part says to start again from part 1; the exact words for one part and two parts, pinned by a test; the `--check` line added to the list. |
| 2 | Audit C (code, high) | 0 / 2 / 1 | Every must-not-change row holds; 5 of 5 mutations caught; the hand check reproduced. Both nits taken: a condition that never changed the result dropped (with a comment), and the script's header says a gap in any part stops every part. The older one (no size cap on the last part) is already listed in `tasks/soften-missing-welfare-plan.md`. |

## The owner's OKs

- Plan: standing permissions (CLAUDE.md, Dec 17). This makes the check
  stricter, not Scribbles less strict. The owner asked for it in the chat
  on Dec 17 ("Add early warning"); the plan makes it a stop, not only a
  warning, for the reason above.
- Scan: standing permissions accept a low "scan changes" for
  `backend/reviewer`. Low "scan changes" against `origin/staging`
  (commit `6c3a861`, 4 files, 193 lines): 0 findings, verified.
- Mockup: none (no screen changes).
