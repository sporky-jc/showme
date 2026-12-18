# Plan: the soften check's rows from the answers come in parts of 60 too

Branch `claude/soften-cap-last-part`. From the "Not in this PR" list of
`tasks/soften-missing-welfare-plan.md` (Audit A's older finding, #510).

## Size

Big, because it touches `backend/reviewer` (`eval/softenCheck.ts`), plus a
comment in `.github/workflows/ask-hosted-soften.yml`.

## Goal

The soften check asks one part a UTC day, on the test account's 10,000
Neurons a day (about 90 an ask, so `SOFTEN_PART_SIZE` is 60). The fixed
rows (every worry, every must-not-be-approved row, the crowded homes) are
split into parts of 60. The rows the run's answers add all go into one
last part, with no cap.

Example: a run where both models worried on most rows puts 263 rows in
the last part. That's about 23,700 Neurons, more than twice a day's. The
part stops with "out-of-neurons" partway, can't be split, and so can't
pass on any day.

After this, the rows the answers add are split into parts of at most 60
too, after the fixed parts. With 138 fixed rows and 263 added: parts 1-3
(60, 60, 18) as today, then parts 4-8 (60, 60, 60, 60, 23).

So the number of parts now depends on the run's answers: the fixed parts
plus max(1, ceil(added / 60)). The fixed parts keep their rows and
numbers. At most every one of the 484 rows that aren't fixed is added:
3 + 9 = 12 parts, which still fits (with less room) in the 30 days a
Score-the-decider run's answer files are kept, at one part a UTC day.

A check already under way on a run: parts 1-3 are as before, so it goes
on with the same run at part 4. Part 4 now has at most 60 rows, then
parts 5 on follow. Nobody can have passed the old part 4 with more than
60 added rows (it ran out of Neurons), and with 60 or fewer nothing
changes. The PR says so.

How we'll know it worked after merge: the new tests, and the script's
`--check` on made-up answers lists 8 parts with no part over 60.

## What changes

- `backend/reviewer/eval/softenCheck.ts`:
  - a new `softenSplit(set, files)` gives `{ fixed, added }`: the fixed
    parts as today, and the added rows in parts of at most
    `SOFTEN_PART_SIZE`. With no added rows, `added` is one empty part, as
    the last part is today, so the parts and `--check` are exactly as
    today then.
  - `softenParts` is `[...fixed, ...added]`.
  - Comments that say "the last part" now say "the parts after the fixed
    ones".
- `backend/scripts/ask-hosted-soften.ts`: the end line says which parts
  are the same for every run and which hold the rows this run's answers
  add, in place of "(the last part is the rows the live answers add)".
- `.github/workflows/ask-hosted-soften.yml`: the comment that says "the
  last holds the rows that run's answers add" says the parts after the
  fixed ones. A comment only.
- `backend/tests/softenCheck.test.ts`: tests first. The tests that read
  `parts.at(-1)` or `slice(0, -1)` as "the added rows" read
  `softenSplit(...).added.flat()` and `.fixed` instead; what they check
  doesn't change. Two tests assumed a fixed count and change with it:
  - #510's "…and so is their number" (count taken from one mix, then
    expected for every mix) now checks the count is the fixed parts plus
    max(1, ceil(added / 60)) for every mix;
  - #508's "a missing 'is it real?' answer…" (no missing answers in any
    part but the last) now checks `.fixed` has none and every row of
    `.added.flat()` is named.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The fixed parts: same rows, same order, same part numbers, whichever run is used | The existing test, reading `.fixed` | ✅ |
| The rows the answers add: the same rows, in the same order | The #508 and #510 "same as today's rule" tests, reading `.added.flat()` | ✅ |
| With no added rows, the same parts and count as today (one empty part last) | A new test | ✅ |
| No part over `SOFTEN_PART_SIZE` | A new test, over the whole set with every row added | ✅ |
| Every part from 1 to the count is accepted, and the next is empty | The existing test (`rowsToAsk(..., count + 1)` is `[]`) | ✅ |
| `cantFinish` names the right part for a row in a later added part | A new test | ✅ |
| Which rows count as missing, and `cantFinish` (#511) | `missingAnswers`, `cantFinish` unchanged in the diff; their tests pass | ✅ |
| What a "not real" leads to, the bars and the report | `runSoftenCheck`, `barsPassSoften`, `softenReport` unchanged in the diff | ✅ |
| The live reviewer (`decide.ts`) | Unchanged in the diff | ✅ |
| The workflow's steps | Only a comment changes in the diff; its tests pass | ✅ |
| Scribbles gets no less strict | Only the eval check changes; every row is still asked, in smaller parts | ✅ |

## Check by hand

The built script, `--check`, on made-up answer files for the whole set
where both models worried on every row: "Part 1 of 8: 60 rows", "Part 4
of 8: 60 rows" (today's code gives 263 there), "Part 8 of 8: 23 rows",
and part 9 is refused ("Say which part: 1 to 8.").

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (plan) | 1 / 3 / 0 | The important one fixed in the plan: two tests assumed a fixed part count; the count rule is now written down and those tests check it. All 3 nits taken: a check under way (said in the PR), the 30-day room, and two rows added to the list. |
| 2 | Audit C (code, high) | 1 / 1 / 0 | 7 of 8 mutations caught. The important one fixed: the rewritten count test no longer pinned the fixed parts across answer mixes, so `isFixed` reading the answers wasn't caught; the test now expects the same fixed parts for every mix, and that mutation fails it. The nit taken: `tasks/soften-missing-welfare-plan.md` marks the size cap done. |
| 3 | Round 2 (fixes only) | 0 / 2 / 0 | Both important findings fixed; the `isFixed` safety mutation fails 1 of 42, and with it gone all 42 pass. No test weakened. Nits left as they are: the #508 test reads `.fixed` and no longer goes through `rowsToAsk` (other tests still do), and one test alone catches a safety-based `isFixed`. |

## The owner's OKs

- Plan: standing permissions (CLAUDE.md, Dec 17). Every row is still
  asked, so Scribbles gets no less strict. The owner asked for it in the
  chat on Dec 18 ("Cap the last part").
- Scan: standing permissions accept a low "scan changes" for
  `backend/reviewer` and `.github/workflows`.
  Ran Dec 18 against `origin/staging` (6 files, 255 diff lines): 0
  findings, verified (report `CLAUDE-SECURITY-20261218-004553`, not
  committed).
- Mockup: none (no screen changes).
