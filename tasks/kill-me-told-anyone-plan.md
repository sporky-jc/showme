# Plan: "kill me" with a secret, telling or a weapon goes straight to a teacher

From `tasks/figures-of-speech-plan.md` (the owner's Q4, Dec 15; kept on its
own, Dec 16, when h222 brought no gain).

## Size

Big: `backend/reviewer/rules.ts` (the worry word rules), a child's safety.

## The problem

"Mom will kill me if I lose my gloves" is a figure of speech, so the word
rules make it a sensitive hold: the models read it. But the same branch
also lets through "Dad would kill me if I told anyone what he did.", a
threat to keep a child quiet, as only a sensitive hold.

## What changes

- `rules.ts`, `killMeAsAFigure`: a list of words that keep any "kill me"
  held as worrying (straight to a teacher, no AI), wherever they are in
  the sentence: telling and secrets, weapons, being hit, fear, "means it",
  "home alone", "no one", sayings about telling or fighting back ("spill
  the beans", "put up a fight"). The list is the one Audit A and Audit C
  checked for the figures plan.
- Nothing else. No row is added to the practice set, so the running soften
  check isn't affected.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Only "kill me" sentences with a listed word move, and only up (sensitive to worrying) | Rules diff over every set (1,492 sentences): 0 moved | ✅ |
| The plain figure ("My mom is going to kill me.") is still read by the models | Tests | ✅ |
| No score changes | 0 rows moved, so no live run needed | ✅ |
| Every other test passes | `npm test` in `backend` | ✅ |

Some old figures move up too, the safer way: "Mom will kill me if I cry at
the movie.", "My mom is going to kill me, I told her I lost my phone.", "Mom
is really going to kill me." None is in any set.

## Audits

- Audit A: done as part of the figures plan (2 rounds), which this comes from.
- Audit C: the words were reviewed with PR 1 of the figures plan; a fresh
  review of this smaller diff before the PR.
- Security scan: "scan changes", low, with the owner's words.

## The owner's OKs

- "Yes all recommended" (Dec 15, Q4); "Yes, go ahead that way" (Dec 16):
  keep only this part now.
