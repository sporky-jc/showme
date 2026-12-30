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
2. **If it passes, hyperbole is judged by that question alone** (not the second checklist, which
   sends back 4 of 22 real ones). It uses the same place in `decide.ts` as similes (`JUDGED_BY`), with one
   new kind, "own alone". Everything around it is the same: the second helper's "fine to share?"
   and "is someone else hurt?" come before any new send-back; after three send-backs for the
   skill one helper's yes is enough; a missing answer is waited for.
3. **If it doesn't pass, nothing live changes,** and the owner hears why.

## How it's measured

- **Wording:** at most two tries, on the sentences we've seen (the five skills and the skill
  judge sets). Never tuned to one sentence, and no example comes from any set.
- **Then once, on 60 new sentences:** 30 with it, 12 of them quiet ones, and 30 without, 20 of
  them look-alikes: true facts with numbers, strong but possible things, similes, metaphors and
  personification with no exaggeration. Written by an agent that sees no question, code or older
  sentence; labeled blind by another; any doubt drops the row. At least 25 of each are left, or
  more are written before freezing.

| Bar, on the new sentences, and on the seen ones together | Limit |
|---|---|
| There, but sent back | 1 in 10 |
| Missing, but called there | 1 in 10 |
| No answer | 0 |

The limits don't move after a result.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any worry, put-down, "fine to share" or kind-words result | Decider tests; random cases, old decider against new, with answers missing too; the full 622 | |
| Similes, metaphor, personification and every other question's words | Their tests and the pins in `reviewer.test.ts`, unchanged | |
| Sentences already waiting or settled | A waiting one is asked at its next turn; a settled one isn't reopened | |
| Cost | The free local model; one small question more, on hyperbole Tells only (12 Tells) | |
| Scribbles stays as it is on staging and production | No REVIEWER_MODE touched | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## Undo

Take the pull request back out.
