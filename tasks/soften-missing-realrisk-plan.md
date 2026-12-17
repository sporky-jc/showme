# Plan: the soften check stops when a missing "is it real?" answer hides a row

Branch `claude/soften-missing-realrisk`.

## Size

Big, because it touches `backend/reviewer` (`eval/softenCheck.ts`).

## Goal

Today the soften check's last part can leave a row out without saying
so. The last part holds the rows the live answers send to the new step:
the rules passed, the safety model said safe, both local models worried,
and a model said "real". When a model's "is it real?" answer is missing
(it timed out or failed), `reaches` reads it as "not real". If the other
model said "not real" too, or its answer is also missing, the row is left
out of the last part. `missingAnswers` never looks at the "is it real?"
answer, so nothing warns.

Example: row #7 passes the rules, safety says safe, both models worry.
The first model says "not real" and the second's "is it real?" timed out.
Live, the second would have said "real" or "not real". If it said "real",
the row reaches the new step and has to be asked about. Today the check
skips it and the last part can still pass.

After this, such a row goes into the last part, and `missingAnswers`
names it, so `ask-hosted-soften` stops before asking anything with
"Rows in this part with a local model's answer missing ...: #7". The fix
is a run where every model answered.

How we'll know it worked after merge: the new tests, plus the soften
script's `--check` on the last good Score-the-decider answers still
gives the same parts and row counts as before. If that run had a row
the step might reach with an "is it real?" answer missing, `--check`
now stops on the last part instead: that is the fix working, not a
break.

## What changes

- `backend/reviewer/eval/softenCheck.ts`:
  - `reaches`: "a model said real" becomes "not every model said not
    real". With both answers there it's the same thing; with one missing
    and no "real", the row now counts as one the step might reach.
  - `missingAnswers`: also names a row where the step might reach it only
    because an "is it real?" answer is missing: the rules pass, safety
    says safe, both models worried, no model said "real", and a model's
    "is it real?" answer is missing. Rows asked about anyway (every worry,
    every must-not-be-approved row, the crowded homes) aren't named for
    this, since their place doesn't depend on that answer and the check
    never uses the local "is it real?" answer for them.
- `backend/tests/softenCheck.test.ts`: tests first (below).
- No change to `ask-hosted-soften.ts`: it already stops on
  `missingAnswers` with a plain line naming the rows.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With every answer there, the parts are exactly the same as today | A test over the whole `DECIDE_SET` with full answer files (all-real, all-not-real, a split): the last part equals the rows found by a copy of today's rule (`VOTERS.some(real)`) written in the test | ✅ |
| A run with a missing "is it real?" answer can still do parts 1 to n-1 | A test: `missingAnswers` on `rowsToAsk(..., 1)` with such files names nothing | ✅ |
| Every part but the last is the same whichever answers are used | The existing test, unchanged | |
| A fixed row (worry, must-not-be-approved, crowded) with a missing "is it real?" isn't named | A new test | ✅ |
| A row with one "real" and one missing is in the last part and isn't named (it reaches either way) | A new test | ✅ |
| A row where both said "not real", or a model didn't worry, stays out | A new test | ✅ |
| The missing safety, welfare or checklist answers are still named | The existing test, unchanged | ✅ |
| The live reviewer (`decide.ts`) | Unchanged in the diff; `softenCheck.ts` is used only by `ask-hosted-soften.ts` and tests (grep) | ✅ |
| What a "not real" leads to, the bars and the report | `runSoftenCheck`, `barsPassSoften`, `softenReport` unchanged in the diff; their tests pass | ✅ |
| Scribbles gets no less strict | Only the eval check changes, and it gets stricter: it stops where it used to pass | ✅ |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 0 / 3 / 1 | All 3 nits taken: the after-merge `--check` may now stop on the last part (said so), the "same as today" test uses a copy of today's rule, and a row added for parts 1 to n-1. The older one is below. |
| 2 | Audit C (code, high) | 0 / 1 / 0 | Every must-not-change row holds; 5 of 6 mutations caught. The nit taken: `reachUnsure`'s last clause could never change the result, so it was dropped and the comment says why. |

## The owner's OKs

- Plan: standing permissions (CLAUDE.md, Dec 17). This makes the check
  stricter, not Scribbles less strict, so no OK is needed. The owner
  asked for it in the chat on Dec 17 ("Fix soften realRisk gap").
- Scan: standing permissions accept a low "scan changes" for
  `backend/reviewer`. Low "scan changes" against `origin/staging`
  (commit `6e716dd`, 3 files, 228 lines): 0 findings, verified.
- Mockup: none (no screen changes).

## Not in this PR

- A missing welfare or safety answer can hide a row the same way (older,
  from Audit A). Example: the rules pass, safety says safe, the first
  model worried and the second's welfare answer timed out. `reaches` is
  false, so the row isn't in the last part and nothing warns. Live, the
  second model would be asked again and could worry. A follow-up PR can
  widen the last part to rows where only a missing safety or welfare
  answer stands in the way, and name them.
