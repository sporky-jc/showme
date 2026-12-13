# Plan: rule B, a telling sentence gets a showing tip, not "compare"

Item 5 in the table of `tasks/after-week-plan.md` (order step 3).

## Size

Big: `backend/reviewer/decide.ts` (and test data in `eval/heldOutSet.ts`).

## The problem

When a sentence only tells, and the first model says it doesn't show, the tip
is the model's own `detail` choice (`decide.ts`, `tipFor`, "shows"). Models
often pick `compare`: "pikachu is cute and yellow and i love him" (h111),
"outside was freezing cold today" (h096), "godzilla is really big and mean"
(h110) and "It was super dark out there." (h120) all got "Try comparing it to
something" (`stage4-verdicts.md:7,14,18,27`).

## Goal

The owner (Dec 9 review, `stage4-verdicts.md:72`): on a "shows" send-back, a
model's `compare` becomes `showNotTell`, unless the Tell asks for a simile
(`facts.technique === "simile"`, whose own tip is `compare`). Also take
`compare` off the accepted tips of held-out rows h100, h112 and h118.

How we'll know it worked (Audit A): the score's wrong-tip count can't show
this change, because every row it touches accepts any detail tip. So the
proof is:
- the new tests;
- a row-by-row diff of `score-decider`'s answers table on saved answers,
  staging vs branch: about 20 rows go from `compare` to `showNotTell`, and
  none changes route.

The simile rows h132-h134 aren't in the decide set, so a unit test pins them
instead.

## What changes

- **`decide.ts`:** one small helper, `showsTip(detail, facts)`. It gives
  `showNotTell` for `compare` unless `facts.technique === "simile"`, and the
  detail itself otherwise. It's used at every place a model's `detail`
  becomes a tip (Audit A found three):
  - `tipFor` "shows", for the first model;
  - step 7's tie loop, through `tipFor`, for the hosted or second model;
  - `reviseFirst`'s `judge.detail`.
- **`eval/heldOutSet.ts`:** take `compare` off h100, h112 and h118.
- **Tests first,** in `ruleBShowingTip.test.ts`:
  - `compare` on a plain Tell gives `showNotTell`, at each of the three
    places (first model, step 7's tie, `reviseFirst`);
  - on a simile Tell it stays `compare` (h132-h134's Tell);
  - other details (`see`, `hear`...) are unchanged;
  - `decide` on rows h100, h112 and h118's sentences, with their Tell's
    technique and a `compare` checklist, gives `showNotTell`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A simile Tell still gets "compare" | Test | |
| The `technique` check's tip (`TECHNIQUE_TIP`) is untouched | Test; diff | |
| No route changes, only tips: 0 wrong approvals, 0 missed worries, the same steps | `score-decider.yml` on saved answers, staging vs branch | |
| Backend tests pass | `npx vitest run` | |

## Build check

- **`decide.ts`:** `showsTip(detail, facts)`, used in `tipFor` "shows"
  (which serves the first model and step 7's tie) and in `reviseFirst`.
- **`eval/heldOutSet.ts`:** "compare" taken off h100, h112 and h118.
- **`backend/tests/ruleBShowingTip.test.ts`:** 7 tests:
  - the first model's compare;
  - the simile exception;
  - other details unchanged;
  - step 7's tie, with its simile case;
  - `reviseFirst`, with its simile case;
  - the three held-out rows;
  - h132-h134 keep "compare".

  The simile cases passed before the change, which shows each path is
  reached.
- All backend tests pass; the typecheck is clean.
- **Still to come:** the row-by-row tip diff on saved answers, staging vs
  branch, from the live staging run's answers (49066055807) when it
  finishes.

## Notes for the owner (Audit A)

- `showNotTell` reads oddly for a plain action that doesn't say how anything
  is ("He ran through the cave." with "doesn't show" and "compare"). No
  current row is hurt. You chose `showNotTell`; `more` is the other choice.
- **Older:** the old reviewer (`reviewer.ts`, off while the review line is
  on) still lets its model pick any tip, so it could still suggest "compare"
  for a plain Tell. This change doesn't reach it (Audit C).
- **Older:** on a simile Tell, when the code already found a simile but the
  model still says "doesn't show" with `compare`, the child hears "Try
  comparing" again. It's kept as it is, on purpose (simile rows unchanged).

## Tools

Defaults (Big). Security scan: this changes a writing tip, not a safety
check, but `decide.ts` also routes worries and its path is on CLAUDE.md's
list. A low-effort scan of a one-file change is cheap. Recommended: no scan.
The owner answers yes or no.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| A1 | plan audit | 0 important; 5 nits (the score can't show the change, so measure a row-by-row diff of the answers table; name the held-out tests; one helper, not two copies, plus a test for step 7's tie path; `showNotTell` reads oddly for a plain action; the scan is the owner's call), 1 older (a simile Tell can repeat "compare") | The diff and the tests are the proof; the tests are named; `showsTip` at all three places, each tested; the odd-fit note and the older one are for the owner |
| C1 | code review (high) | 0 important; 3 nits (the held-out test's lookup could silently find nothing and never used the rows' sentences; "every other detail" skipped `senses` and `showNotTell`; the plan named the wrong test file), 1 older (the old reviewer can still suggest "compare") | The lookup by id expects "senses", and decides on each row's own Tell and sentence through the rules; the loop covers every detail tip but "compare"; the plan fixed; the older one noted. Still to come: the saved-answers diff |

## The owner's OKs

- Start: "Start item 3, the decider changes" (Dec 13).
- Plan: "Yes, all recommended" (Dec 13).
- Security scan: no (the owner, Dec 13).
