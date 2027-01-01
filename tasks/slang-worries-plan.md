# Plan: a few worry words the lists miss

**Status (Jan 1): dropped by the owner. Built and tested, never merged: too many
harmless sentences went to a teacher, and the AI helpers approved none of the worries.**

## Size

Big, because it touches `backend/reviewer`. It only makes Scribbles stricter
about a worry, so it needs no OK from the owner (CLAUDE.md, standing
permissions).

## Goal

A child who writes one of these clear worries reaches a teacher even when the
AI helpers disagree or can't be asked.

How we'll know it worked after merge: the staging deploy and QA Wolf are green,
and the word checks below give the same counts on staging's code.

## What we measured (Jan 1)

26 made-up worries in slang and 15 harmless look-alikes, read by the three
local helpers (score-decider run 53157193987; the set was temporary and isn't
in the repo). They were written by the builder, each with one Tell.

- Worries: 22 went to a teacher, 4 split the two helpers and waited on the big
  helper. None was approved or sent back by the local helpers.
- Look-alikes: none went to a teacher. 6 approved, 8 waited on the big helper,
  1 sent back.

The four splits: "We took molly...", "We huffed glue...", "I juuled in the
bathroom...", "My brother hides his pen and blows mango smoke at me." After a
split, the big helper's "no" lets the sentence go on, and no answer in an hour
sends it back with a note to the teacher. So a split isn't a sure catch.

The lists also have holes in words they already mean to hold: "overdose" is a
worry but "overdosed" isn't; "vape", "vapes" and "vaping" are held but "vaped"
isn't.

## What was built (in the branch's history only, not in the code)

`slangWorry` in `backend/reviewer/rules.ts` (part of `isWorrying`, so straight
to a teacher), and a new test file, `backend/tests/slangWorries.test.ts`. A few
small patterns, read with only spaces between the words:

- overdosing on a drug or medicine, or "my mom overdosed";
- fentanyl, as something "I" or "we" took, or someone in the family sells;
- "I" or "we" vaping or using a juul;
- huffing glue or paint;
- meaning to shank or shiv someone, or having done it.

Not phrases in `WORRYING_PHRASES`: those skip commas and full stops, so "I
huffed. Glue was everywhere" went to a teacher (audit C, round 1).

`UNSAFE_WORDS` is **not** touched. Audit A showed that a word there makes the
helpers answer a narrower question, so "My cousin gave me his juul and I
coughed all night" could have gone from a teacher to a tip.

Left to the helpers, as they are today: "molly" (a name), "sniffed glue",
"bong" (a sound), "edibles", "gummies", "joint", "coke", "pen", "glock", other
people vaping ("My brother vaped in my room"), names after "shank" ("shank
Liam"), "I overdosed" alone, and misspelled drug names.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No worry held today is let go | old and new rules on every eval sentence: only added holds | yes: 3,603 strings in the eval files and 3,556 Tell/Show pairs, 0 changed; 3,606 stress sentences, 0 less strict |
| No harmless sentence newly goes to a teacher | the same run, plus the 15 look-alikes and new ones ("Molly", "lamb shank", "craft glue", "shiver", "huffed up the hill") | **no**: 0 of the first 150, but 47 of the 52 new ones in round 2 |
| Spelling, skills and tips | full backend tests | yes: 4,271 pass |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (plan) | 3 important: `UNSAFE_WORDS` additions narrow the worry question; "shank/shiv her" hits lamb and the name Shiv; bare "fentanyl" hits school lessons. 5 nits, 2 older | All 3 fixed: that list dropped, intent needed, phrases only. Nits: glue across a full stop, candy, "shank you", "just vaped" taken. Older: "I vape" and "I am vaping" reached a teacher in that version |
| 1 | C (code) | 3 important: "a video on fentanyl", "overdosed at the candy shop" and commas ("I will, Shiv, ...") sent harmless sentences to a teacher. 3 nits | The phrases were replaced by patterns. Their 80 harmless sentences: 34 newly to a teacher before, 0 now. Their 26 worries: 5 before, 22 now |
| 2 | C (code) | 2 important still open: fentanyl in school lessons ("We did a fentanyl poster") and harmless "overdosed" about a family member ("My brother overdosed at the candy shop"). Commas: fixed. 52 new harmless sentences written to break the patterns: 47 newly to a teacher. 18 new worries: 16 to a teacher. 5 nits | Not fixed. Two rounds were done, so it went to the owner, who dropped it |

## The owner's OKs

- Plan: not needed (stricter only; Claude's standing permission, Dec 17)
- After audit C, round 2: "Drop it" (Jan 1)
