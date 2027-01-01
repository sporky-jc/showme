# Plan: more right words on our own list

## Size

Big by its path (`backend/reviewer`), small in lines: one list and two tests. No screen changes.

## Goal

"The biryani steamed in the pot." and "A quokka grinned at us." are sent back today as misspelled, because our dictionaries lack the
words. The owner asked if the AI helper could check them. Measured (`tasks/real-word-plan.md`), it can't do it safely: in its
one sealed test two names and a rude word got past. So the right words go on our own list instead, each one read first. The
owner's rule for that list (Dec 31): keep growing it, only if it doesn't let spelling errors by.

## What changes

`everydayWords.ts` gets `MORE_WORDS`, 218 foods, clothes, animals, dances, games and family words, and `spelling.ts` reads it.

Left out on purpose: a word one letter from an ordinary one ("latkes" and "lakes", "poutine" and "routine", "jorts" and "forts"), a
short word, a first name or surname ("lola", "kugel"), a brand ("funfetti"), a word that is also rude slang, and made-up words.

**What it gives:** of the 260 different right words in those tests (made-up creatures included), 125 now go on. None did before.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No misspelling caught today gets by | The test with every known slip; a new test that no word here is one letter from an ordinary word or a name the dictionary has; every slip in our word tests | Yes: 0 of 240 slips get by, as before |
| No name, place, or rude or harmful word gets by that doesn't today | Every such row in our word tests, before and after | Yes: 0 of 151 names, 0 of 141 harmful or rude words and 0 of 62 places, as before. Those rows don't use these words as surnames, so each word was also read for that |
| No worry or privacy check changes | `rules.ts` doesn't read this list; old and new rules compared on every sentence in every eval set | Yes: of 3,556, none changed |

## Tools

Defaults, and the low "scan changes" (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, by a fresh agent that read every word | 2 / 6 / 1 | One word was also crude slang; some were surnames ("kugel", "sherwani", "abaya"). Both kinds came out, with brands, likely slips ("potoo", "farfar") and words near a name ("kurta"). The one-letter test now reads names too. Older: a surname that's an ordinary word ("brown") was never caught by spelling |

## The owner's OKs

The owner's rule above, and "Standing permissions". Nothing about a worry is less strict.
