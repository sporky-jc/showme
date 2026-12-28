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

## Round 1 (Dec 28, run 52277300750)

On the 40 fresh sentences:

| Judge | Missing, but "yes" (at most 0) | There, but "no" (at most 2) | |
|---|---|---|---|
| Today's checklist, Gemma | 16 of 20 | 1 of 20 | For comparison |
| Gemma alone | 0 | 6 | Fails |
| Qwen alone | 1 | 4 | Fails |
| Both agreeing | 0 | 3 (5 split) | Fails |

So nothing goes live. Every miss is on alliteration, where the same sound is spelled in
different ways ("a phone, a photo, and a fake mustache"). On sound words, Gemma alone got
all 40 right (20 fresh, 20 seen). The 12 worries all reached a teacher and no twin was
sent to one, as before.

## Round 2 (rule set before any run)

- **Alliteration:** the one wording change the plan allows (it now lists each word with
  its first sound, so the answer may be longer: 200 tokens, was 100). **Sound words:** not a word
  changes.
- **60 new sentences** (15 for each skill with it, 15 without), by another agent that
  hasn't seen the questions or the earlier results; one arguable row swapped before the
  run. Only these decide.
- **Changed after seeing round 1, so said here:** each skill is now judged on its own,
  because they are two questions with two wordings. Round 1's answers don't count toward
  it.
- **Bars, for each skill:** 0 of 15 wrong "yes", at most 1 of 15 wrong "no", none
  unanswered, and at most 3 of 30 split (only for both agreeing). Then the same order as
  step 2: one helper alone (Gemma if both pass), else both agreeing, else nothing.
- A skill that passes is wired. One that fails stays as it is today, the owner hears
  why, and there is no round 3 on wording.

### Round 2's results (Dec 28, run 52287881725)

| Skill | Judge | Missing, but "yes" (at most 0) | There, but "no" (at most 1) | Split (at most 3) | |
|---|---|---|---|---|---|
| Sound words | Gemma alone | 0 of 15 | 0 of 15 | | **Passes** |
| | Qwen alone | 0 | 0 | | Passes |
| | Both agreeing | 0 | 0 | 0 | Passes |
| Alliteration | Gemma alone | 1 of 15 | 5 of 15 | | Fails |
| | Qwen alone | 2 | 5 | | Fails |
| | Both agreeing | 0 | 3 | 7 | Fails |

- **Sound words:** Gemma's own question is used (rule 1). It got all 70 sentences right
  over the three groups; the 30 above are the ones that count.
- **Alliteration:** stays as it is today, and its question is taken out of the code. The
  small models go by letters, or miss a run with other words in between. If it's tried
  again, look at the code (a list of how words start when said out loud), not at a third
  wording.
- The 12 worries all reached a teacher; no twin was sent to one.

## Step 2 as built (sound words only)

- Asked of Gemma only, on a Tell that asks for a sound word the code didn't find, at the
  "technique" place in the loop. No tie, nothing new for the big model.
- The words, form and token limit are the measured ones, letter for letter (compared,
  and pinned in `reviewer.test.ts`).
- After three send-backs for it, the second helper's checklist must agree, as today.

## Must not change

| Must not change | How it's checked | OK? |
|---|---|---|
| Every worry and every "fine to share" result | Decider tests; Audit C ran 400,000 made-up cases through staging's decider and this one: the same step for the same skill answer; the 12 worries and 8 twins score the same | Yes |
| A report of a put-down | Never asked the new question; a decider test | Yes |
| Every other question's words | `reviewer.test.ts` pins are as they were; one new pin | Yes |
| Every other skill, and Tells with none | Decider tests; the Dec 25 test gives the same numbers (it has no sound-word Tell, so it says nothing about the new question) | Tests yes; Dec 25 in the pull request |
| A missing answer is never read as "yes" or "no" | Decider tests, and a live-path test in `reviewLineKeeper.test.ts` | Yes |
| Sentences already waiting or settled | A waiting one gets the new question at its next turn; a settled one isn't reopened | Yes |
| Old answer files | The Dec 25 ones score as before; the old new-skills ones say the question wasn't asked | Yes |
| Scribbles stays as it is on staging and production | Neither REVIEWER_MODE touched | Yes |
| Cost | The free local model, one more question on these Tells; nothing new for the big model, no key, no paid model | Yes |

## Audit log

| Audit | Who | Important / nits / older | What happened |
|---|---|---|---|
| A, the plan | Fresh agent | 5 / 5 / 0 | **Fixed in the plan:** where it is asked, how a tie settles, a version for each wording, rows added at the end, the trail's reason. Then made smaller: measured first, and wired only if it passes. |
| C1, the change | Fresh agent | 0 / 7 / 1 | **Fixed:** put-down reports keep their old path; the undo steps below; a comment; the model-change checklist; the report's words; this table. **Left:** an answer that says "none" but "yes" counts as yes (the test's files don't keep the words, so refusing it can't be measured on them), and a sentence sent back for its topic can still show the checklist's "technique missing" in the teacher's trail. **Older:** the second helper's "technique missing" can show on an approved sentence. |

## Undo

Take the pull request back out. Saved answers to it are then ignored, and a waiting
sentence is asked the old way at its next turn. But the old code doesn't know the new
question's name: until the line keeper's next run (every 5 minutes), a sentence still
waiting for it makes the first helper's hand-out fail, for every sentence. So take it out
when no sentence waits for "soundWord", or clear those needs first. Nothing is lost:
those sentences wait, and a teacher can still read them.
