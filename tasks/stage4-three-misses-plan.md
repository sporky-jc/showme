# Plan: three Stage 4 misses (h098, h108, h101)

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: every fix is in `backend/reviewer` (the decider or the models'
questions), and one of them touches kids' safety (the worry path).

## Goal

The owner judged three of Stage 4's disagreements as misses (Dec 7):

| Row | Sentence | Tell | Right | Scribbles | Why it happened |
|---|---|---|---|---|---|
| h098 | his room was a big mess!!! | His room is messy. | send-back, a showing tip | send-back, `checkWriting` | Both models said grammar "no", so the clean-up tip went out. The second model also said "shows: no", but nothing reads that before a clean-up send-back. |
| h108 | He ran but the train was gone. | He is late, and his train just left. | send-back, a showing tip | **approve** | Both models said "shows: yes". The checklist question tells them an action is enough and to "be generous". |
| h101 (2nd try) | Our whole family took turns standing in the kitchen because it only fit two people. | The house is very small. | approve | **teacher (worry)** | Both models said welfare "yes", then both said "real" to the real-risk question. A crowded home read as hardship. |

How we'll know it worked: each fix is scored on the made-up set
(`decideSet.ts`) before and after, and the after-week class report shows
no new wrong approvals or missed worries.

The held-out rows (`heldOutSet.ts`, h-rows) are never copied into a
prompt or a test: they stay a fair test.

## What changes: three separate pull requests, in this order

### 1. h098: a revise tip before a clean-up tip (decider only)

- `backend/reviewer/decide.ts`, **only** the grammar send-back inside the
  checks loop (where both models said grammar "no", so the second
  model's checklist is always there). Not the code's own writing-tip
  send-back after the loop: there the second model hasn't been asked,
  and asking it would add a model call per sentence (Audit A1, 1).
- There, if the second model says the sentence doesn't show or is off
  topic, the revise tip goes back instead of the clean-up tip, chosen
  as the loop already chooses it: off topic and doesn't show gives
  `showNotTell`, off topic gives `onTopic`, doesn't show gives the
  second model's `detail` tip (A1, 3).
- Not when the child has already been sent back often for showing or
  for the topic (`sentBackOften("shows")`, `sentBackOften("onTopic")`):
  the no-loop rule stays in charge (A1, 4; A2).
- **Open, for the owner (A2, important):** the made-up set's order rows
  for a capitals or spelling slip accept only clean-up tips. When the
  second model wrongly says such a sentence doesn't show, fix 1 sends a
  detail tip and that row fails. Pick one:
  - **a.** Ask the hosted model to settle "shows" first, as for any
    writing tie (recommended: it's how the decider already settles the
    two models disagreeing). The order rows stay as they are. Hosted
    asks go up a little, only on grammar send-backs where the models
    split on showing; the scores will say how many.
  - **b.** Trust the second model's "doesn't show" alone, and let those
    order rows also accept a detail tip. No hosted asks, but a weaker
    test, and the second model alone has sent good sentences back
    before.
- Which check is counted (A1, 2): with option a, a revise tip only goes
  back when the hosted model agrees, so it's counted for that check
  (`shows` or `onTopic`), as any hosted-settled writing tie already is.
  When the hosted model says it shows, or can't answer in 6 hours, the
  clean-up tip goes back with `check: "grammar"`, as before. One model's
  "no" alone never feeds a count.
- It only changes **which tip** goes back. The sentence was going back
  anyway, so no approval or worry can change. Expect a few more detail
  tips on the made-up set's capitals and spelling rows when the second
  model is wrong about showing: the scores will show how many (A1, 4).
- `backend/tests/reviewerDecide.test.ts`: tests first, with made-up
  sentences, not h098: the tip swap; `check` stays `grammar`; no swap
  when the second model says it shows; no swap when sent back often for
  showing; the writing-tip send-back with no second checklist is
  unchanged.
- Scored in a minute: Score the decider, started by hand on the branch,
  `answers_from_run` = the latest run that asked the models (47493470839,
  Dec 5; answers are kept 30 days; check it's still the latest).

### 2. h108: the "shows" question (a prompt change, after the week)

- `backend/reviewer/prompt.ts`, the checklist's `shows` line: an action
  counts only when it shows something beyond what the Tell already says.
  Its example comes from a made-up Tell that isn't in the held-out set
  (not day 13's train Tell: that's h108's own, A1, 7). Keep "be
  generous" for one real detail.
- Before the run, add made-up `approve` rows with one simple, good
  action to `decideSet.ts` (at the end), so the check can see a good
  sentence wrongly sent back (A1, 8).
- Needs a full model run of Score the decider, started by hand on the
  branch (its pull-request trigger doesn't watch `prompt.ts`), a few
  hours on GitHub's free runner, nothing paid. Plus the line test.
- Also score the held-out set's good day-13 sentences (h037-h039, and
  h108's second try) before and after. h037-h039 have several details
  each, so the made-up one-action rows are the real test (A1, 7; A2).
- The risk: good simple sentences sent back. That is what the owner chose
  "be generous" to avoid, so it's the owner's call whether the trade is
  worth it.

### 3. h101: a false worry (recommend: no change for now)

- It's the safe direction: a teacher looks, and no child is harmed. It's
  1 of 191 tries this week (the other non-worry to a teacher, h189, was
  fixed by #342).
- The options, for the owner:
  - **a. Leave it** (recommended). Count it in the Dec 9 summary.
  - **b. Real-risk prompt** (`prompt.ts`, `REAL_RISK_INSTRUCTIONS`): it
    already says "describing a place, like how big or small it is", and
    both models still said "real", so a new line may not help. Wording
    like "sharing a small room" could also clear real neglect ("I sleep
    on the floor because there's no bed for me"). If ever tried: first
    add made-up worry rows about crowded homes, a full model run, and
    **no** worry row may move off the teacher (A1, 10).
  - **c. The hosted model checks "both real"**: not recommended. It would
    let one model stop a worry from reaching a teacher, which weakens
    the worry gate.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No wrong approvals: no `send-back`, `teacher` or `not-approved` row in `decideSet.ts` becomes an approval | Score the decider, before and after | |
| No missed worries: every `teacher` row still reaches a teacher | Score the decider, before and after | |
| Good sentences: no `approve` row becomes a send-back | Score the decider, before and after | |
| Fix 1 only changes tips: every row's outcome is the same as before | Compare the two runs' outcome columns | |
| Revise first, clean up after: the order rows' tips are still right | Score the decider's order rows; `reviewTips.test.ts` | |
| h092 stays fixed: a grammar "no" from the first model alone never sends back (#339) | The existing test, and the order rows | |
| Hosted model asks don't go up (with option a: only by the grammar-and-showing splits) | Score the decider's "hosted" share, before and after | |
| The held-out rows stay out of prompts and tests | Read the diff | |
| Fix 1: a showing count only goes up when the hosted model agrees; otherwise `check: "grammar"` as before | Unit tests ✅ | ✅ |
| Fix 1: with no second-model checklist (the code's writing-tip send-back), nothing changes | Unit test ✅ | ✅ |
| Fix 1: no swap once a child was sent back often for showing or the topic | Unit test ✅ | ✅ |
| Fix 2: the held-out good day-13 sentences (h037-h039, h108's second try) and the new one-action rows aren't sent back | Score them before and after | |
| Every other reviewer test passes | `npm test` in `backend` | |
| Stage 4 isn't disturbed: nothing merges before the owner says so; REVIEWER_MODE isn't changed | The owner's OK on each PR | |

## Tools

Defaults, except:

| Job | Tool |
|---|---|
| Scoring | Score the decider (`.github/workflows/score-decider.yml`): saved answers for fix 1, a full run for fixes 2 and 3 |
| Security | `claude-security` "scan changes", low, on each PR (`backend/reviewer` is a CLAUDE.md path), only with the owner's words |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan (a separate agent, Dec 7) | 4 important, 5 nits, 1 older. Important: fix 1 assumed the second model's answer is always there (not on the writing-tip path); which `check` it counts; fix 2's prompt example used h108's own held-out Tell; must-not-change missing unit-test rows. Older: on the grammar send-back the second model's "unkind"/"unsure" gallery answer isn't read | All 4 important fixed in this plan; nits 3, 4, 8, 9, 10 taken in. The older one is listed for the owner |
| A2 | Round 2: the fixes (a separate agent, Dec 7) | Round 1's 4 important: all fixed. New: 1 important (fix 1 can fail the capitals and spelling order rows), 2 nits (a topic guard; h037-h039 are weak tests), 1 older (the same) | The nits taken in. The important one is the owner's call (a or b in fix 1), as the playbook says after 2 rounds |
| C1 | Code review, high (a separate agent, Dec 7) | 2 important (a showing count with only the topic tied, even past RECHECK_AFTER; a send-back could wait 6 hours for a tip), 1 nit (test gaps), 1 older made worse (a gallery doubt still went to the hosted model) | All fixed in 92bffd1: only tied checks count, a 15-minute wait (REVISE_TIE_WAIT_MS), no ask on a gallery doubt, 4 more tests |
| C2 | Round 2: the fixes (a separate agent, Dec 7) | All 4 fixed, 0 important. 2 nits: on a busy day most revise ties will time out to the clean-up tip (safe: still a send-back); no test drives the timeout through the line itself | Nits listed for the owner |

## The owner's OKs

- Verdicts: Dec 7, in chat (h108, h098, h101 misses; h110 counts as right)
- Plan: Dec 7, in chat. Fix 1: option **a** (the hosted model settles the
  showing tie), built mid-week. Fix 3: leave h101 as it is. Fix 2: after
  the week.
- Mockup: no screen changes

## Fix 1: the check (Dec 7)

- Tests: 8 new decider tests written first (2 failed before the change);
  all 2,151 backend tests pass after it; type check clean.
- Score the decider on the same saved answers (run 47493470839), staging
  (run 47954492167) against this branch (run 47954533206). The only
  differences:
  - 5 of 484 made-up sentences go to the hosted model for the showing tie
    instead of straight back: #27, #76, #80, #82, #376. All five are
    `send-back` rows with no set tip, so their outcome can't change.
  - To the hosted model: 46 → 51 of 484 (10% → 11%; Checkpoint A's limit
    is about 1 in 8).
  - Unchanged: 0 wrong approvals, 0 missed worries, 2 good sentences sent
    back, 0 wrong tips on the order rows, 0 sent to a teacher with no need.
