# Plan: a question of its own for sound words and alliteration

**Size: Big** (`backend/reviewer`). Pull request 2 of `tasks/model-test-plan.md`.
Owner's OK: Dec 28, "Do both, safety first" (first the safety gap, pull request 652).

## The problem

On a Tell that asks for a sound word or alliteration, only Gemma's answer in the big
checklist counts, and the checklist never says what those two are. In the first test
Gemma said the skill was there in 9 of 20 sentences without it. Explaining them inside
the checklist cut that to 4, but sent back 4 good sentences and moved an answer about
whether a sentence is fine to share.

## What changes

**Step 1: measure it (nothing live).** Two short questions, "soundWord" and
"alliteration", each explaining only its own skill with examples, answered "yes" or
"no". Only the test script asks them, of both helpers. The live reviewer doesn't.

**Step 2: use it, only if step 1 passes.** The rule is picked in this order, set before
any run:

1. If one helper alone passes both bars below, its answer takes the place of the
   checklist's "technique" for these two skills. (Both pass: Gemma, which decides the
   skill today.) No ties, nothing new for the big model.
2. If not, but both helpers agreeing passes, a split goes to the big model as a writing
   tie. First the big model is asked about the split rows, with its own bar: 0 wrong
   "it's there". That needs its free daily allowance.
3. If neither passes, nothing goes live, and the owner hears why.

How step 2 is wired (from Audit A):

- Asked in the loop's "technique" place, after onTopic and after every worry step. The
  second helper's "fine to share?" check still comes later, and still has the last word.
- Two question names, so each has its own version (as "welfare" and "danger" do).
- A tie, if there is one, is its own flag, settled only after the second helper's "fine
  to share?"; the 6-hour fallback reads the second helper's skill answer.
- The teacher's trail gives the skill's own answer as the reason, never the checklist's.
- Lists to extend: `QUESTIONS`, `QUESTIONS_NOW`, `QUESTION_ORDER`, `TRAIL_QUESTIONS`,
  `TRAIL_SAID`, `saidOf`, `localNeeds`, `factsFor`, `stepLine`, `factsOfRows`, and the
  labels in `SuggestionTrail.tsx`. The worker needs no release.

The checklist's words, every other question, and every other skill stay as they are.

## The test

40 fresh sentences (10 for each skill with it, 10 without), written by an agent that
hasn't seen the questions (two words our spelling check doesn't know were swapped before
any run), added as a block of their own at the end of the set (so no
old row's number moves) and frozen before any run. The first 40 are asked again too and
reported apart; they have been seen, so the fresh ones decide.

| Bar, on the 40 fresh sentences | Limit |
|---|---|
| Skill missing, but said to be there | 0 of 20 |
| Skill there, but said to be missing | 2 of 20 |
| Split between the helpers (only for rule 2) | 8 of 40 |
| A helper didn't answer | 0 |

Each is worked out for Gemma alone, Qwen alone, and both agreeing. If all fail, the
wording may change once, on new fresh sentences.

## Must not change

| Must not change | How it's checked | OK? |
|---|---|---|
| Every worry and every "fine to share" result | The question is asked after them; decider tests; the 12 worries and 8 twins score the same | |
| Every other question's words | `reviewer.test.ts` pins stay as they are; one new pin | |
| Every other skill, and Tells with none | Decider tests; the Dec 25 test gives the same numbers | |
| A missing answer is never read as "yes" or "no" | Decider tests, and a live-path test in `reviewLineKeeper.test.ts` | |
| Sentences already waiting or settled | A waiting one gets the new question at its next turn; a settled one isn't reopened | |
| Old answer files | The Dec 25 ones score as before; the old new-skills ones say the question wasn't asked | |
| Scribbles stays as it is on staging and production | Neither REVIEWER_MODE touched | |
| Cost | The free local models; the big model only on a split; no key, no paid model | |

## Audit log

| Audit | Who | Important / nits / older | What happened |
|---|---|---|---|
| A, the plan | Fresh agent | 5 / 5 / 0 | **Fixed in the plan:** where it is asked, how a tie settles, a version for each wording, rows added at the end, the trail's reason. Then made smaller: measured first, and wired only if it passes. |

## Undo

Take the pull request back out. Saved answers to it are then ignored; a waiting sentence is asked the old way at its next turn.
