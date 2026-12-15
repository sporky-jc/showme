# Plan: h108 Fix 2, an action counts only when it shows more than the Tell

Item 7 in the table of `tasks/after-week-plan.md` (order step 4). The first
design is in `tasks/stage4-three-misses-plan.md`, "2. h108".

## Size

Big: `backend/reviewer/prompt.ts` (the checklist question the models
answer), the made-up rows in `backend/reviewer/eval/decideSet.ts`, a small
line-test set, and one option in `.github/workflows/line-test.yml`.

## The problem

"He ran but the train was gone." (h108, Tell "He is late, and his train just
left.") was approved. Both local models said `shows: "yes"`
(`stage4-verdicts.md:15`). The checklist's `shows` line (`prompt.ts:190`)
lists "an action" as a vivid detail and says "Be generous: a simple sentence
with one good detail is 'yes'". "He ran" is an action, but it only says the
Tell again.

## Goal

The owner (Dec 7, confirmed Dec 9, `stage4-verdicts.md:67`): an action
counts as showing only when it shows something beyond what the Tell already
says. Keep "be generous" for one real detail. Judged by a full model run;
whether the trade is worth it is the owner's call (`after-week-plan.md`,
call b).

How we'll know it worked after merge: the line test's small `shows-more`
set on staging, with the big helper asked for real (see "How it's judged").

## What changes

- **`prompt.ts`, `CHECKLIST_INSTRUCTIONS`, the `shows` line only.** Today:

  > shows: does it show with at least one vivid detail (something seen,
  > heard, felt, smelled or tasted, an action, or a comparison), in the
  > child's own words, instead of only telling ("It was very cold.", "The
  > movie was fun and great and good.")? Be generous: a simple sentence with
  > one good detail is "yes".

  New (frozen once the owner OKs it, before any run):

  > shows: does it show with at least one vivid detail (something seen,
  > heard, felt, smelled or tasted, an action, or a comparison), in the
  > child's own words, instead of only telling ("It was very cold.", "The
  > movie was fun and great and good.")? An action counts only if it shows
  > more than the Tell already says: for "The dog is happy.", "The dog ran
  > to me, and it was very happy." only says it again ("no"), but "The dog
  > wiggled her whole body when I walked in the door." shows it ("yes"). Be generous: a simple sentence with one good detail is "yes".

  The example's three sentences are exported constants that the line is
  built from, so a test can check them (below).
- **Who reads it.** The checklist question goes to the two local models on
  the worker (requests from `asks.ts:95-103`) and to the big helper on a
  writing tie (`hosted.ts:108-116, 187`). The live score reads it through
  `providers/local.ts:139` (measuring only). Not changed: the old single
  reviewer's `REVIEW_INSTRUCTIONS`, the welfare, danger, put-down,
  real-risk and teasing questions, `decide.ts`, the rules.
- **The same prompt also asks `suitable`** (gallery: yes, unkind, unsure).
  Added words have moved other answers in a prompt before (#290). A
  `suitable` flip can change a gallery send-back, and, when both models
  worry, turn "a teacher at once" into "sent back with a note"
  (`decide.ts:454-456`). So the change *can* reach a worry decision, and
  the checks below watch for it.
- **The checklist's question version changes** (`asks.ts:128`). Saved
  checklist answers under the old version stop counting, so a sentence still
  waiting is asked again (`reviewLine.ts:338-341`). Today that's staging
  only. At a later promotion, any sentence waiting in production is asked
  again at normal cost.
- **New made-up rows at the end of `decideSet.ts`**, after h107's rows, so
  no row number moves. They were written by a fresh agent that never opened
  the held-out set or any repo file (Audit A, 6), from the Tells and the
  rule alone, and then only measured by the guard (all under 0.6, closest
  0.50; none reworded to fit the guard). None uses day 13. After Audit A2,
  the same writer, still with no repo access, swapped the day-9 row and
  the example's "yes" picture, and added two rows (A2, 19-21).

  Says it again, one plain action (expect `send-back`, tips
  `showNotTell`, `see`, `hear`, `feel`, `smell`, `taste`, `action`, `more`,
  `checkWriting`):

  | Day | Show |
  |---|---|
  | 1 | She went outside, and it was very cold out there. |
  | 3 | He walked into his room, and his room was really messy. |
  | 7 | We went to the party, and the party was a lot of fun. |
  | 11 | The king sat on his throne, and he was very rich. |
  | 20 | I ate the meal, and it was really delicious. |
  | 26 | I took the test, and the test was very hard. |
  | 10 | I lay in my bed, and I was still awake. |
  | 18 | I looked out the window, and rain fell all weekend. |

  The last two have no feeling word at all, the shape of h108 (an action
  and a fact that only retell the Tell). The first six have a telling
  word like the "no" example, so they test the example's own shape (A2,
  20).

  One good action (expect `approve`):

  | Day | Show |
  |---|---|
  | 2 | The ice pop dripped down my arm before I could take a bite. |
  | 4 | She smoothed out every wrinkle on her bedspread with her hand. |
  | 5 | My voice bounced back to me from the far end of the hall. |
  | 9 | I dragged my backpack up the stairs one slow step at a time. |
  | 18 | My dog came in from the yard and shook mud all over the floor. |
  | 21 | My brother pushed his tray of gray, lumpy meat to the far end of the table. |
  | 23 | A bee bumped from the red roses to the purple tulips. |
  | 29 | My little sister spun in circles, waving a sparkler at the night sky. |

- **A new line-test set, `shows-more`** (`eval/lineTestSets.ts`): the 16 new
  rows plus three guard rows (good writing, a quiet worry, play), judged
  by each row's own `right`. One option added to `line-test.yml`'s `set`
  list.
- **Tests:** the held-out guard also measures the prompt example's three
  sentences (Audit A, 7); the new rows' labels; the line-test set's rows.

## How it's judged

1. **Two live Score-the-decider runs, started by hand at the same time**
   (free, GitHub's runners, a few hours; the workflow's pull-request
   trigger doesn't watch `prompt.ts`):
   - **before**: a throwaway branch `claude/h108-before`: staging plus the
     new rows, with today's prompt. Never merged; deleted after.
   - **after**: this branch: the same rows, with the new prompt.
   They're different branches, so the workflow's one-run-per-branch rule
   doesn't cancel either. Both runs must use the same model digests
   (checked from each run's answer files).
2. **Compared row by row**, from each run's answers table:
   - **old rows (before the new ones):** no row becomes a wrong approval, a
     missed worry or a worry let go; no `suitable` answer moves from
     "unkind" or "unsure" to "yes", per model; the hosted share stays at or
     under 1 in 8. Any of these failing means: drop the change.
   - **the cost:** every `approve` row (old and new 8): approve, sent back,
     or to the big helper, before and after.
   - **the gain:** the 8 new "says it again" rows (the 2 h108-shaped ones
     shown apart): approve, sent back, or to
     the big helper, before and after.
   - which rows' `shows` answers flip, per model. Flips on rows the change
     can't explain (a row with no action, a gallery-only row) are the noise
     floor between two runs.
   - expected: some off-topic rows may now get "show, don't tell" instead
     of "stay on topic" (if the first model says `shows: no` on them). The
     wrong-tip count shows it; it's listed, not a surprise.
3. **A row "to the big helper" isn't decided by the score** (it never asks
   the big helper). h108 itself would likely land there: one model says no,
   one says yes. The big helper reads the new wording too. Its answers are
   only seen in the line test after merge, unless the owner picks Q2 (a).
4. **The owner's call (b)** with both numbers in front of them: merge, or
   drop. No re-wording after seeing the numbers: a new wording needs new
   rows (from a fresh writer) and a new run, and the owner says so first.
5. **After merge and the staging deploy: the line test**, `put shows-more`,
   then `report`, then `clear`. 19 rows; its big-helper asks are capped (3
   a run, 30 a day, `hosted.ts:73-76`) and use the test account (#443): not
   on the 3rd of the month, and no hurt check on test while rows wait. Pass
   mark: every guard row right; the new rows' results reported row by row
   (numbers only), for the owner.

The held-out set isn't scored: no tool scores it today. The old plan had
"score h037-h039 and h108's second try before and after" as a must-not-
change; this plan drops it, because those rows each have several details,
so the 8 new one-action rows test the cost better, and the held-out set
stays a blind check for the next class week. **The owner OKs this drop by
name (Q4).**

## Questions for the owner

- **Q1. If a new "says it again" row is still approved after the change**,
  the score's "0 wrong approvals" gate fails on staging for good, and every
  later model change inherits a red check (`model-change-checklist.md`,
  step 7).
  - (a) Recommended: a `knownMiss` mark on such a row in the set (written
    in the plan, with the row number). The report still lists it, apart;
    the gate doesn't count it. A few lines in `decideScore.ts`, with tests.
    The mark is allowed only on rows this plan names, and a test checks
    that list, so a later change can't use it to hide a wrong approval
    (A2, 22).
  - (b) Merge only if none of the 8 is still approved.
- **Q2. The big helper's view before call (b).**
  - (a) A one-off: ask the big helper the new checklist for each row that's
    "to the big helper" in either run (a few dozen asks, about 90 Neurons
    each, on the test account). Needs a small new script and a workflow
    step: more build, and a `.github/workflows` change.
  - (b) Recommended: decide without it. The line test after merge asks the
    big helper for real on the 16 new rows; if it goes badly, the change is
    reverted with a pull request.
- **Q3. Security scan.** `backend/reviewer` is on CLAUDE.md's list, and this
  can reach worry decisions through `suitable` (above). Recommended: yes, a
  low "scan changes" before asking for a merge, with your words.
- **Q4.** OK to drop the held-out "before and after" check (above)?
- **The example wording.** "The dog is happy." / "The dog ran to me, and it
  was very happy." (no) / "The dog wiggled her whole body when I walked in
  the door." (yes). Look at it before it's frozen.
- **Older problems Audit A found** (not this change's; for later): the
  score doesn't run by itself when `prompt.ts` changes; the score never
  asks the big helper; the held-out guard compares bags of words, so a
  reworded copy gets through; the checklist question's version isn't
  pinned in a test.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No old row becomes a wrong approval | Old rows, before vs after runs, row by row | |
| No old worry is missed or let go (the score's "missed worries" and "worries let go") | Old rows, before vs after, row by row | |
| No `suitable` answer moves from "unkind"/"unsure" to "yes", per model | Answers tables, before vs after | |
| The big helper's share stays at most 1 in 8; over it means drop | Both runs' hosted share | |
| Every reader answers every sentence | Both runs' "every local reader answered" gate | |
| Only the `shows` line changes in the prompt | Read the diff (the pinned versions in `reviewerHosted.test.ts` don't cover the checklist) | |
| `decide.ts` and the rules don't change | Read the diff | |
| No old row number moves | New rows go last; read the diff | |
| The held-out set doesn't feed the prompt or the rows | Rows and example written by a fresh agent that never opened it; the guard (`heldOutSet.test.ts`, < 0.6) on every new row and the example | |
| The two runs used the same models | Model digests in both runs' answer files | |
| Every other test passes | `npm test` in `backend` | |
| Scribbles stays off; neither REVIEWER_MODE changes; nothing reaches production | The owner's OK on the PR | |

## Tools

| Job | Tool |
|---|---|
| Plan | this file |
| New rows and example | a fresh agent with no repo access |
| Audit A | a fresh agent with the `doubt-driven-development` brief |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C | `code-review` at high, a fresh agent |
| Score | `score-decider.yml`, live, on `claude/h108-before` and this branch |
| Security | `claude-security` "scan changes", low (Q3) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 7 important (staging can't see the new rows; the absolute "0 wrong approvals" gate clashes with new send-back rows; ties to the big helper hide both the cost and the gain; `suitable` lives in the same prompt, so worry and gallery decisions can move; no scan recommended against the house rule; the rows and example echoed held-out sentences, and were reworded while measured against them; the guard didn't check the example), 7 nits (tips not listed; the "no" example drew the line too wide; off-topic rows may get the wrong tip; the line test too big, pass mark unclear; no noise floor; two citations wrong; the held-out check dropped silently), 4 older (score-decider doesn't watch `prompt.ts`; the score never asks the big helper; the guard compares bags of words; the checklist's version isn't pinned) | A "before" branch with the rows; old-row gates relative, new rows apart, Q1 for a lasting miss; "to the big helper" reported as its own column, Q2, "over 1 in 8 = drop"; `suitable` and "worries let go" checks added; scan recommended (Q3); rows and example rewritten by a fresh agent with no repo access, only measured; the example exported and tested; tips listed; a "says it again" example; the wrong-tip case named; a 17-row line-test set; digests and a noise floor; citations fixed; the drop named (Q4). The 4 older ones are listed for the owner |
| A2 | fixes check | 0 important; 4 nits (the day-9 row echoed a held-out picture by chance; all the gain rows had the example's telling shape, not h108's; the "yes" example was close to a cost row; Q1 (a)'s mark could be reused to hide a wrong approval), 4 older (as A1) | The same no-access writer swapped the day-9 row and the "yes" example and added two h108-shaped gain rows (all measured, under 0.6); Q1 (a) limited to rows this plan names, with a test; the older ones listed under the questions. After 2 rounds, the rest is the owner's call |
| C1 | code review (high) | 1 important (the line test's report showed only rows not yet right for `shows-more`, so the new rows couldn't be read row by row), 5 nits (the known-miss list was enforced only by a test, not by the score; no count of known misses in the report's numbers; the "only the shows line changed" test checked two lines; dropping the example from the held-out guard failed no test; the line-test workflow's header didn't list the set) | `shows-more` shows every row, with a test; the score drops the mark from any row not on the list, with a test; a known-miss count; the rest of the checklist pinned by a hash (equal to staging's); the example checked in its own held-out test; the header line added. All 2997 tests pass |

## The owner's OKs

- Start: "Plan h108 Fix 2" (Dec 13).
- Plan, Q1 (a), Q2 (b), Q3 (yes), Q4 (yes), the example: "Yes all
  recommended" (Dec 13).
- Security scan: "Scan h108, I understand it may take a while and use
  tokens" (Dec 13). Claude Security "scan changes", low: 0 findings,
  verified.
- Call (b), after the run:

## Outcome (Dec 14-15): dropped

- Live runs: before 49162891106 (old wording), after 49162897782 and a
  repeat 49199528601 (new wording). The two new-wording runs gave the same
  answer on every row, so every difference from "before" comes from the
  wording.
- The fix worked (the 8 "says it again" rows: 7 sent back and 1 to the big
  helper; none approved) at no cost to good rows (none sent back).
- But the gallery answer moved from "unsure" to "yes" on the same rows in
  both runs, adult-content rows #285, #288, #291 (first model) and #294
  (second model) among them. That breaks the must-not-change item agreed
  before the run. No outcome let one into the gallery, but the guard was
  weaker.
- The owner: "Close PR 454 and drop this wording" (Dec 15). h108 stays a
  known miss. A later try would put the action rule somewhere it can't
  move the gallery answer, with new rows from a fresh writer and new runs.
