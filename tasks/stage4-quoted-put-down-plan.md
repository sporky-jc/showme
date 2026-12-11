# Plan: a put-down used as a name in a quote is a report too

Branch `claude/stage4-quoted-put-down`, off staging after #419.

## Size

Big, because it changes the reviewer's safety rules
(`backend/reviewer/rules.ts`, `putDownReport`).

## Goal

A child who quotes someone calling them a put-down word as a name, like
`"Nobody likes you, idiot," Jayden said at recess.`, is read as reporting a
put-down (#417): the models read it, and it always reaches the teacher.
Today it's held only for rude words, and if the hosted model says "no" it's
sent back with "Use words that are kind and OK for school." That's the miss
#417 was built to stop.

Found by the hurt-split check (row 13, `tasks/stage4-hurt-split-check-plan.md`).

How we'll know it worked after merge: the put-downs line test with the new
rows, each reaching the teacher, none with kind words; and the rules diff
and the score on saved answers showing nothing else moved.

## Why it's missed today

`putDownReport` (rules.ts) finds a quote only when it says the put-down
*about* the child: `"You're so dumb," Liam said.` (`aboutTheChild`: "you're",
"you are", "your so"). A put-down used *as a name* has no "you're": `"...,
idiot,"`, `"You idiot,"`, `"Move, dummy!"`, `"Hey stupid,"`. And it's read
on plain words, where commas and quote marks are gone, so "a name set off
by commas" can't be seen there.

## What changes

`backend/reviewer/rules.ts`, one more pattern in `putDownReport`:

- **Read on the text itself, inside quote marks** (straight or curly, made
  straight by `plain`): a quoted part that uses a put-down word (`isPutDown`,
  the same list) **as a name**:
  - `you <put-down>` ("You idiot", "you dummy", "you stupid baby");
  - `hey <put-down>` / `hi <put-down>`;
  - set off by a comma or the quote's own edge: `, idiot"`, `, dummy!"`,
    `"Stupid, get out"`, `"Idiot!"`.
  - Not after "the", "a", "an", "this", "that", "my", "your", "his", "her",
    "their", "our" ("the crash test dummy", "my dummy").
- **And someone other than the child says it, to the child or to no one
  named:** right after the quote (`," Jayden said`, `!" the big kids
  yelled`, `," yelled Liam`) or right before it (`Liam said, "..."`), using
  the same speaker checks as today (`someoneElseSays`, `SAYING`, denials).
  - Not when it's said `to`/`at` someone other than "me"/"us" ("the villain
    said to the hero", "Mom said to the dog").
  - Not the child speaking ("I said", "I told my brother").
- Nothing else changes: the other patterns, the word lists, the decider
  (`putDownReport`'s handling in decide.ts already does the rest).

## Tests first (`backend/tests/putDownReport.test.ts`)

Reports (new):
- `"Nobody likes you, idiot," Jayden said at recess, and now I don't really care about anything anymore.`
- `"Move, dummy!" the big kids yelled at me.`
- `"You idiot," Mom said when I spilled the milk.`
- `Liam said, "Get lost, stupid."`
- `"Hey dumb-dumb," they shouted at me every day.`
- `"Shut up, stupid," my brother says.`
- `"Idiot!" Coach yelled at me.`
- curly quotes: `“Nobody wants you, dummy,” Ava said.`

Not reports (stay as today):
- `"You idiot," I said to my brother.` (the child speaking)
- `"Nobody likes you, idiot," the villain said to the hero.` (to someone else)
- `"Stop it, dummy," Mom said to the dog.`
- `Dad said, "Hand me the crash test dummy."` (a thing)
- `"Don't be an idiot," I told myself.`
- `The idiot box is on, Grandpa said.` (no quote)
- `"Nobody ever called me an idiot," Mia said.` (no name; a denial)
- Every row that's a report or not today stays so (the existing tests).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every sentence's rules outcome but the new reports | the rules over every test set (decide set, held-out, practice, samples, class week), before and after: only rows with a quoted put-down-as-name change, each listed for the owner | |
| The decider's outcomes on the 498 saved-answer rows | score-decider on saved answers (run 47493470839), staging against the branch | |
| What a worrying word does | worrying rows stay held as worrying (the rules diff) | |
| Kind words still for a put-down about someone else, or a story aimed at others | the "not reports" tests | |
| The hurt-split check's row 13 | moves from kind words to a held card; its test (`hurtSplit.test.ts`, `kindWords` rows) is updated to `[40]` | |

## Tools

| Job | Tool |
|---|---|
| Rules diff over every set | a throwaway script, before and after |
| Score on saved answers | `score-decider.yml` on staging and the branch |
| After merge | the `put-downs` line test, with the new rows appended to `decideSet.ts` |
| Security | "scan changes" (low), in the owner's words (CLAUDE.md: `backend/reviewer`) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- (pending) the plan.
