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

- `rules.ts`, `killMeAsAFigure`: words and phrases that keep any "kill me"
  held as worrying (straight to a teacher, no AI), anywhere in what the
  child wrote: telling and keeping quiet ("tell", "say anything", "snitch",
  "talk about", "open my mouth", "let it slip"), secrets, weapons, being
  hit, fear, "means it", nobody home. Everyday words count only inside a
  phrase ("spill the beans", "put up a fight", "not safe", "what I saw",
  "grabbed my neck"), so "Mom will kill me if I lose my baseball bat" is
  still read by the models (Audit C).
- Nothing else. No row is added to the practice set, so the running soften
  check isn't affected.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Only "kill me" sentences with a listed word move, and only up (sensitive to worrying) | Rules diff over every set (1,492 sentences): 0 moved | ✅ |
| The plain figure ("My mom is going to kill me.") is still read by the models | Tests | ✅ |
| No score changes | 0 rows moved, so no live run needed | ✅ |
| Every other test passes | `npm test` in `backend` | ✅ |

Some harmless figures move up too, the safer way, and none is in any set:
"Mom will kill me if I cry at the movie.", "My mom is going to kill me, I
told her I lost my phone.", "Mom will kill me if I talk about the movie."
A teacher sees these without a model reading them first.

## Audits

- Audit A: done as part of the figures plan (2 rounds), which this comes from.
- Audit C (this diff, high): 1 important (the common "keep quiet" wordings
  weren't caught: "if I say anything", "if I snitch", "if I open my
  mouth"), 4 nits (apostrophe forms of "no one", "nobody"; everyday words
  sent ordinary jokes straight to a teacher: "my baseball bat", "my
  beans", "a fight with my sister"; the check reads the whole entry, not
  one sentence; a spelled-out test that didn't test the change). Fixed:
  the keep-quiet words and phrases added; everyday words only in phrases;
  the wording says "anywhere in what the child wrote" (only ever moves up);
  the test now uses a sentence that is sensitive on staging. Rules diff
  still 0 of 1,492; 3,064 tests pass.
- Security scan: "Scan the kill-me fix, I understand it may take a while and
  use tokens" (Dec 16). "Scan changes", low: 0 findings, verified.

## The owner's OKs

- "Yes all recommended" (Dec 15, Q4); "Yes, go ahead that way" (Dec 16):
  keep only this part now.
