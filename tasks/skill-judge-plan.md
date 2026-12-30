# Plan: a better judge for five skills

**Size: Big** (`backend/reviewer`). It finishes pull request 661 (`tasks/simile-look-alikes-plan.md`).
The owner: "Test the five skills", "Plan the simile fix ... I want final working results" (Dec 29).

## The problem, measured (Dec 29, runs 52628751392 and 52633431828)

On a Tell that asks for one of these skills, only the first helper's (Gemma's) answer in the
big checklist counts. It says "yes" too easily.

| Skill | Missing, but called there: today | If both helpers' checklists must say yes | Limit |
|---|---|---|---|
| Simile | 19 of 30 | 8 of 30 | 3 |
| Metaphor | 3 of 32 | 1 of 32 | 3 |
| Hyperbole | 14 of 31 | 9 of 31 | 3 |
| Personification | 13 of 32 | 1 of 32 | 3 |
| Allusion | 5 of 31 | 1 of 31 | 3 |

There, but sent back, if both must agree: 0, 2, 1, 0 and 2 (limit 2). The second helper's
checklist is already asked before every approval, so using its answer costs nothing new.

## What changes

**Step 1: measure (nothing live).** Similes and hyperbole get one short question each, asked of
Gemma, that explains only that skill, in the way that got sound words right 70 times out of 70.
First on the sentences we have (they have been seen: only for choosing the wording, at most two
tries). Then once on new sentences nobody here has seen. Metaphor, personification and allusion
need no new question: both checklists together already pass on the sentences we have.

**Step 2: pick a judge for each skill:** the first of these that passes on the new sentences
**and** kept to the old limits (2 and 3) on the five skills test:

1. **As today:** Gemma's checklist (then nothing changes for that skill).
2. **Both checklists say yes** (nothing new is asked).
3. **Gemma's own question says yes** (similes and hyperbole).
4. **Gemma's own question and the second helper's checklist both say yes** (the same two).

None passes: that skill stays as it is, and the owner hears why. For similes the code still goes
first: when it finds one, nobody is asked.

**Step 3: wire it, by skill,** in one place: the "technique" step of the loop in `decide.ts`.

- Before any send-back that rests on a new judge, the second helper is asked too. If it doesn't
  say "fine to share", the child gets the kind-words tip first, just as today. Only then the
  skill's tip. So nothing new comes before a worry, a put-down or a kind-words tip.
- Judged there and not at the end, so a child hears "try a metaphor" before "fix your capitals",
  and a skill never joins a writing tie.
- After three send-backs for the skill, both must say no, as today: a child never loops.
- A child's report of a put-down, and a skill the code found, keep today's path.
- A missing answer is waited for, never read as yes or no.
- Lists to extend, if a new question is used: `QUESTIONS`, `QUESTIONS_NOW`, `QUESTION_ORDER`,
  `TRAIL_QUESTIONS`, `TRAIL_SAID`, `saidOf`, `localNeeds`, `factsFor`, `stepLine`, `factsOfRows`,
  `TEMPLATES`, `templateFor`, `readAnswer`, the two `soundWord` places in `lineSuggestion.ts`,
  and `SuggestionTrail.tsx`. One question name for each skill, so each has its own version.

## New sentences

44 for each skill are written, half with it (9 of them hard) and half without (13 look-alikes),
by an agent that sees neither the questions, the code nor the older sentences, and labeled blind
by another; any doubt drops the row. At least 40 for each skill are left, or more are written
before freezing. For similes, at least 10 real ones must be ones the code doesn't find. Scored
once.

| Bar, for each skill | Limit |
|---|---|
| There, but sent back | 1 in 10 |
| Missing, but called there | 1 in 10 |
| No answer | 0 |

## Results on the new sentences (run 52663628457, scored once)

Every answer came in. 229 sentences; the limit is 1 in 10 each way.

| Skill | Judge | There, but sent back | Missing, but called there | |
|---|---|---|---|---|
| Simile | today | 0 of 29 | 17 of 30 | |
| | both checklists | 1 of 29 | 7 of 30 | |
| | own question | 0 of 29 | 4 of 30 | |
| | **own question and second checklist** | 1 of 29 | 2 of 30 | **picked** |
| Metaphor | today | 0 of 19 | 3 of 22 | |
| | **both checklists** | 0 of 19 | 1 of 22 | **picked** |
| Hyperbole | today | 0 of 22 | 11 of 21 | stays |
| | both checklists | 4 of 22 | 4 of 21 | |
| | own question | 0 of 22 | 3 of 21 | over by one |
| | own question and second checklist | 4 of 22 | 1 of 21 | |
| Personification | today | 0 of 22 | 7 of 22 | |
| | **both checklists** | 0 of 22 | 0 of 22 | **picked** |
| Allusion | today | 0 of 21 | 2 of 21 | stays |
| | both checklists | 4 of 21 | 0 of 21 | |

The picks on the older sentences, against the old limits (2 and 3): simile 0 and at most 1,
metaphor 2 and 1, personification 0 and 1. On all 135 real similes seen before, the simile pick
sends 3 back.

**Hyperbole stays as it is:** nothing passed. Its own question missed by one, and the limit isn't
moved after seeing the result. That question stays in the test only: the live line never asks it.
**Allusion stays as it is:** today's way passes here but failed on the older sentences (5 of 31,
limit 3), and both checklists fail here.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any worry, "fine to share" or put-down result | Decider tests; random cases, before and after; the 622 | Yes. The full 622 (run 52681398232): 0 wrong approvals, 0 worries missed, and all 530 sentences the models read end where they did before |
| Every other question's words | The pins in `reviewer.test.ts` | Yes: two added, none changed |
| Sound words, alliteration, the senses, Tells with none | Their tests, unchanged | Yes |
| Sentences already waiting or settled | A waiting one (on a writing tie too) is judged the new way at its next turn; a settled one isn't reopened. Tested | Yes |
| Cost | The free local models; nothing new for the big model | Yes: one more small question, on simile Tells only |
| Scribbles stays as it is on staging and production | No REVIEWER_MODE touched | Yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 4 / 6 / 1 | **Fixed in the plan:** the second helper's "fine to share?" comes before any new send-back; one exact place for the judge; a judge must pass the older sentences too; the lists to extend. Made smaller: new questions only for similes and hyperbole. **Older, kept:** a question Gemma can't answer three times sends a good sentence back with a note for the teacher |
| 1 | C, the code | 0 / 5 / 1 | **Kept, all small:** saved answers from before have no simile or hyperbole answer, so the 622 runs in full; the test tools don't notice a changed question wording or a missing answer (sound words have the same gap); during a deploy, up to 20 sentences may wait 15 minutes; in one very rare case an FYI waits for one more answer. **Older:** the same as in round 1 |
| 2 | C, the final picks | 1 / 3 / 1 | **Fixed:** on metaphor and personification Tells, "is someone else hurt?" could wait for one more answer when both helpers' worry was called not real (the result was the same, only later). It's now asked first, and tested. **Fixed, small:** a saved "not fine to share" no longer waits for the simile question. **Kept, small:** hyperbole's own answer is still read but never used; one count is "at most 1". **Older:** the same as in round 1 |

Our own check too, run again on the final code, old decider against new: 1 million made-up cases with every answer in, and 2 million with answers missing (the first check had none missing, so it couldn't see round 2's finding). All changes are on the three skills, or "is someone else hurt?" asked sooner. None lost or delayed a worry, a put-down report or a kind-words tip.

## After the merge: an FYI could wait too long (Dec 30)

Found by the audit of the hyperbole plan. A teacher's FYI waits an hour at most for "is someone
else hurt?". With pull request 661, where both helpers worried and then both said "not real", on a
simile, metaphor or personification Tell, and the second helper was away, there was no limit: the
skill's judge was still waiting, so the code didn't see that an FYI was owed. No worry was
affected: those go to the teacher first.

**The fix** (`decide.ts`): after that hour, a send-back that owes an FYI goes by the first helper's
checklist, as it did before 661. An approval, a card about the writing, and a sentence with no FYI
owed still wait.

Checked with tests that failed first, and half a million random cases aimed at this spot: 17,802
send-backs held up their FYI before the fix, 0 after, and nothing else changed. In 4 million cases
of every kind, 1 changed, and it was this one.

**Kept, small:** an FYI can still wait for one more answer when only the skill's own question or the
second checklist is missing. The helper that owes it is working, so it comes at its next turn.
**Older:** the second helper away, and the first's checklist finding no problem: the FYI waits until
that helper is back, on every Tell. It was so before 661.

Audit C on this fix: 0 important, 2 nits (both fixed: the first version also changed two rare
cases with no FYI held up), 1 older (above).

## Undo

Take the pull request back out. If a new question is used, do it when no sentence waits for the new question (as for sound words,
`tasks/skill-question-plan.md`).
