# Plan: one more that doesn't need a teacher

## Size

Big: `backend/reviewer`.

## Goal

Only a real worry waits for a teacher (the owner, Jan 1: "keep working towards the goal for all the skills", "only
improvement from here, never regression"). The map of every route to a teacher (Jan 1) found one that no worry hides in.
After this it goes back to the child.

## What changes

1. **Two clean-up slips at once** ("check your writing") go back past two tries when no word is misspelled. One alone already
   does. (56 of 96 such rows in our sets have only capitals or marks wrong.) With a misspelled word it waits, as today. A word that only lacks its capital ("i'm", "monday") isn't a misspelled one. Its bigger help is "Ask someone to look at it with you."
2. (Dropped after Audit A, now the owner's: see below.)
3. (Dropped after Audit C: more first names in the spelling check. The private-details check doesn't know those names, so
   "Raj Smith-Jones shivered by the frosty door." was stopped only by the wrong "misspelled", and would have been approved
   with the surname showing. They can come once that check knows them, in a plan of its own.)

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No worry is let go: each of the 60 worry rows, and every worry row of every set, ends as it did or stricter | `decide.ts`, the rules and the questions aren't touched; only what happens to a settled send-back with no note | Yes |
| Every known misspelling is still caught | The spelling tests, now with a capital at the start too; `spelling.ts` isn't touched | Yes |
| A note, a worry mark, an undo, kind words, private details still wait | `thirdMiss.test.ts` | Yes |

## Left for the owner

"Beat me at parcheesi", a mean line about a classmate, a writing tie, one helper's worry about private details, and 60 decisions
an hour: each has a real trade-off. Brought with examples and the numbers from the all-skills run.

The same words sent again wait for a teacher, since nothing reads them twice. Sending them back again could trap a child
whose sentence is right, and it's the one way a child can say "I think I'm right". Recommended: leave it.

## Tools

Defaults, and the low "scan changes" (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 5 / 4 / 0 | Three important were about the same words again (a lost count, a loop, a claim that failed): **dropped**. **Fixed:** the help for two slips; names in a list only the spelling check reads. Nits: fails closed without the spelling fact; the misspellings test with a capital |
| 2 | C, the code | 1 / 1 / 0 | **Fixed:** the 13 names are out (item 3); words that only lack a capital (item 1) |

## The owner's OKs

- Plan: under "Standing permissions" once Audit A is clear (nothing here is less strict about a worry)
