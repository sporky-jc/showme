# Plan: a plain fact isn't hyperbole

**Size: Big** (`backend/reviewer`). It carries on from `tasks/skill-judge-plan.md`, where hyperbole
was the one skill of the five that no judge passed.

## Goal

On a Tell that asks for hyperbole, only the first helper's (Gemma's) checklist counts, and it
says "yes" too easily: 11 of 21 sentences without any counted. "The barber cut off eight inches"
passed. After this, at most 1 in 10 do, and at most 1 in 10 real ones are sent back.

How we'll know after merge: the staging line test, with a plain fact and a real hyperbole added
to the `skills` set.

## What we know (run 52663628457)

| Judge | There, but sent back (limit 2) | Missing, but called there (limit 2) |
|---|---|---|
| Today: Gemma's checklist | 0 of 22 | 11 of 21 |
| Gemma's own question | 0 of 22 | 3 of 21 |
| Own question and the second checklist | 4 of 22 | 1 of 21 |

Gemma's own question never missed a real one. All 3 it got wrong are true facts with a number in
them (eleven times, eight inches, forty-two to three). It names the words, then jumps to "yes",
because a number looks big. The question does say "ask yourself: could this really happen?", but
it never has to answer that.

## What changes

1. **The question makes Gemma answer that step.** Today: words, then yes or no. New: words, then
   "could it be plain truth?" (yes or no), then "hyperbole?" (yes or no). The code counts it as
   hyperbole only when it says "couldn't be true" **and** "yes". The wording also says that a
   number, a size, a time or a score that could be real is a fact, and that a thing acting like a
   person, a comparison or magic is not hyperbole by itself.
   One form and one reader, `readSkill` in `contract.ts`, serve the live line and the test alike. A
   reply without the new step is no answer. The step is saved apart, so the report shows it.
2. **If it passes, hyperbole is judged by that question alone** (not the second checklist, which
   sends back 4 of 22 real ones). It uses the same place in `decide.ts` as similes (`JUDGED_BY`), with one
   new kind, "own alone": a "yes" goes on at once, and a "no" asks the second helper first. The
   teacher's trail doesn't give the second checklist's word as a reason where it didn't count. Everything around it is the same: the second helper's "fine to share?"
   and "is someone else hurt?" come before any new send-back; after three send-backs for the
   skill one helper's yes is enough; a missing answer is waited for.
3. **If it doesn't pass, nothing live changes,** and the owner hears why.

## How it's measured

- **Wording:** at most two tries, on the sentences we've seen (the five skills and the skill
  judge sets). Never tuned to one sentence, and no example comes from any set.
- **Then once, on new sentences:** 72 written, 36 with it (14 quiet ones) and 36 without (24
  look-alikes: true facts with numbers, strong but possible things, similes, metaphors and
  personification with no exaggeration). Written by an agent that sees no question, code or older
  sentence; labeled blind by two others; any doubt drops the row. 69 are left: 33 with it and 36 without.

The new set must pass by itself. The seen one must too, but it's weaker proof: the wording was
chosen on it.

| Bar, for each of the two sets | Limit |
|---|---|
| There, but sent back | 1 in 10 |
| Missing, but called there | 1 in 10 |
| No answer | 0 |

The limits don't move after a result.

## Results

The first wording passed, so there was no second try. Every answer came in.

| Sentences | There, but sent back | Missing, but called there | Limits |
|---|---|---|---|
| Seen before (run 52732007678) | 1 of 54 | 1 of 52 | 5 and 5 |
| **New, scored once (run 52738711409)** | **2 of 33** | **0 of 36** | 3 and 3 |

**The two sent back** are 2 of the 12 quiet ones (1 in 6, so a quiet one goes back more often) where the helper took it for truth: "...my grandma in Texas got
up to close her window" and "...needed a map to find me". The child gets the hyperbole tip and can
make it bigger. After three send-backs either helper's "yes" is enough.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any worry, put-down, "fine to share" or kind-words result | Decider tests; random cases, old decider against new, with answers missing too; the full 622 | Tests: yes. 3 million random cases, and half a million aimed at the hour limit: no worry lost. The full 622 (run 52745325034): every bar passes, and every sentence ends as before |
| Similes, metaphor, personification and every other question's words | Their tests and the pins in `reviewer.test.ts`, unchanged | Yes: only hyperbole's pin changed |
| Sentences already waiting or settled | A waiting one is asked at its next turn; a settled one isn't reopened | Yes: as for similes |
| Cost | The free local model; one small question more, on hyperbole Tells only (12 Tells) | Yes |
| Scribbles stays as it is on staging and production | No REVIEWER_MODE touched | Yes |

## On staging, after the merge (Dec 30)

The line test's `skills` set: 6 of 7 right. The true number ("eighty-four people") went back with
the hyperbole tip and the real hyperbole was approved. The miss is the simile look-alike that also
got through before (`tasks/simile-look-alikes-plan.md`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 2 / 6 / 1 | **Fixed in the plan:** one form and one reader for the live line and the test. **Fixed first, in its own pull request:** the hour limit on an FYI, which similes had lost too (`tasks/skill-judge-plan.md`, "After the merge"). **Fixed, small:** the bars, the trail, saving both answers, undo. **Kept, small:** an everyday exaggeration that could be plain truth ("I'm starving") may go back for a bigger one |
| 2 | C, the change | 1 / 4 / 1 | **Fixed:** after three send-backs, the teacher's trail could say "all good" for a second helper that said it's missing; now its word shows, never as the reason. **Fixed, small:** the test compares the whole request, a stale comment, the quiet ones' share above. **Kept, small:** with every "is it real?" and "is someone else hurt?" answered, an FYI can wait for the second helper, as similes' does. **Older:** after the hour limit a card can show "has the skill" on a send-back for it |

## Undo

Take the pull request back out, when no sentence waits for the question.
