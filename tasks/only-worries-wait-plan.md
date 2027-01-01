# Plan: two more that don't need a teacher

## Size

Big: `backend/reviewer`.

## Goal

Only a real worry waits for a teacher (the owner, Jan 1: "keep working towards the goal for all the skills", "only
improvement from here, never regression"). The map of every route to a teacher (Jan 1) found these that no worry hides in.
After this each goes back to the child, or isn't sent back at all.

## What changes

1. **Two clean-up slips at once** ("check your writing") go back past two tries when no word is misspelled. One alone already
   does. (56 of 96 such rows in our sets have only capitals or marks wrong.) With a misspelled word it waits, as today. Its bigger help is "Ask someone to look at it with you."
2. (Dropped after Audit A, now the owner's: see below.)
3. **Names the spelling check lacks** (Isla, Theo, Raj and ten more), in a list of their own in `spelling.ts`: the worry rules
   read `FIRST_NAMES` and `PRETEND_NAMES`, so never those. Not a name close to a common word (Mya, Wes, Noa).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No worry is let go: each of the 60 worry rows, and every worry row of every set, ends as it did or stricter | The saved answers scored before and after (`all-skills`, `decider`) | |
| Every known misspelling is still caught | The spelling tests, now with a capital at the start too | |
| A note, a worry mark, an undo, kind words, private details still wait | `thirdMiss.test.ts` | |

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

## The owner's OKs

- Plan: under "Standing permissions" once Audit A is clear (nothing here is less strict about a worry)
