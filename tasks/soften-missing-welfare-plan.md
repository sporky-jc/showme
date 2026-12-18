# Plan: the soften check stops when a missing safety or welfare answer hides a row

Branch `claude/soften-missing-welfare`. It follows #508, which closed the
same gap for the "is it real?" answer (`tasks/soften-missing-realrisk-plan.md`,
"Not in this PR").

## Size

Big, because it touches `backend/reviewer` (`eval/softenCheck.ts`).

## Goal

The soften check's last part holds the rows the live answers send to the
new step: the rules passed, the safety model said safe, both local models
worried, and not every model said "not real". When a safety or welfare
answer is missing (it timed out or failed, or the run stopped before that
row), `reaches` reads it as "no worry" or "not safe". The row is then left
out of the last part, and `missingAnswers` never sees it, because it only
looks at rows in the part.

Example: row #7 passes the rules and safety says safe. The first model
worries, and the second's welfare answer timed out. Live, the decider asks
the second model again, and it might worry, which sends the row to the
step. Today the check skips the row and the last part can pass.

The same goes for a missing safety answer when both models worried.

After this, such a row goes into the last part, and `missingAnswers`
names it, so `ask-hosted-soften` stops before asking anything, the same
way it already does for a row in the part with a missing answer.

How we'll know it worked after merge: the new tests. With every answer
there, `--check` gives the same parts as before.

## What changes

- `backend/reviewer/eval/softenCheck.ts`, `reaches`:
  - the safety model said safe → the safety model didn't say unsafe (safe,
    or missing);
  - both models worried → no model said no (each "yes", or missing).
  With every answer there, it's the same rule. `missingAnswers` already
  names a row with a missing safety or welfare answer, so nothing else
  changes.
- `backend/tests/softenCheck.test.ts`: tests first.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With every answer there, the parts are exactly the same as today | A test over the whole `DECIDE_SET` with full answer files (safe and unsafe, every mix of yes and no welfare, real and not real): the last part equals what a copy of today's rule gives | ✅ |
| Every part but the last is the same whichever answers are used | The existing test, unchanged | ✅ |
| A run with missing answers on fixed rows only stops the parts holding them, as today | The existing behavior: fixed rows aren't moved; a test that part 1 is unchanged | ✅ |
| A row where the safety model said unsafe, or a model said no worry, stays out | A new test | ✅ |
| The number of parts | The "same parts" test checks the count for every mix | ✅ |
| A row with a missing "is it real?" answer (#508) is still named | #508's tests, unchanged | ✅ |
| The live reviewer (`decide.ts`) | Unchanged in the diff | ✅ |
| What a "not real" leads to, the bars and the report | Unchanged in the diff; their tests pass | ✅ |
| Scribbles gets no less strict | Only the eval check changes, and it gets stricter | ✅ |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 0 / 3 / 1 | Nits 1 and 2 taken: the comments for `reaches`, `reachUnsure` and `missingAnswers` updated; tests give each model its own answer, and cover a row with no answers at all and a run that stopped halfway. The row "the number of parts" added. Nit 3 (warn at part 1) and the older one are below. |
| 2 | Audit C (code, high) | 0 / 1 / 0 | Every must-not-change row holds; 6 of 6 mutations caught. The nit taken: the `answerBy` test helper's comment no longer promises a per-row list. |

## The owner's OKs

- Plan: standing permissions (CLAUDE.md, Dec 17). This makes the check
  stricter, not Scribbles less strict. The owner asked for it in the chat
  on Dec 17 ("Fix welfare gap too").
- Scan: standing permissions accept a low "scan changes" for
  `backend/reviewer`. Low "scan changes" against `origin/staging`
  (commit `094e11a`, 3 files, 198 lines): 0 findings, verified.
- Mockup: none (no screen changes).

## Not in this PR

- A bad run is found only at the last part (nit 3 from Audit A). Example:
  one welfare answer timed out on a row the answers may send to the step.
  The owner runs parts 1 to n-1, one a UTC day, and learns at the last
  part's `--check` that this run can't finish, so has to start again from
  part 1 with another run. A later fix: `--check` on any part also warns
  about the last part's missing answers.
- Done in `tasks/soften-cap-last-part-plan.md`: the last part has no size cap (older, from Audit A). Only the fixed rows
  are split into parts of 60. If a run's answers send many other rows to
  the step, the last part could need more than a day's 10,000 Neurons,
  stop with "out-of-neurons", and can't be split.
