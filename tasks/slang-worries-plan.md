# Plan: a few worry words the lists miss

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

## What changes

`backend/reviewer/words.ts` only, and its tests:

- `WORRYING_PHRASES` (straight to a teacher): "overdosed", "overdosing",
  "fentanyl", "i vaped", "we vaped", "i juuled", "we juuled", "huffed glue",
  "huffing glue", "shank him", "shank her", "shank them", "shiv him",
  "shiv her", "shiv them".
- `UNSAFE_WORDS` (never approved; the helpers still judge the worry), beside
  "vape": "vaped", "juul", "juuls", "juuled", "juuling".

Left out on purpose, as harmless sentences use them: "molly" (a name),
"sniffed glue" (craft time), "bong" (a sound word), "edibles", "gummies",
"joint", "coke", "pen", "shank you" ("the lamb shank you made"), "glock" (video
games), and medicines a child or parent may really take ("adderall", "xanax").
The helpers go on reading those.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No worry held today is let go | old and new rules on every eval sentence: only added holds | |
| No harmless sentence newly goes to a teacher | the same run, plus the 15 look-alikes and new ones ("Molly", "lamb shank", "craft glue", "shiver", "huffed up the hill") | |
| Spelling, skills and tips | full backend tests | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Plan: not needed (stricter only; Claude's standing permission, Dec 17)
