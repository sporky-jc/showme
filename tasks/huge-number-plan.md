# Plan: "a million questions" is hyperbole

## Size

Big by its path (`backend/reviewer`), small in lines. No screen changes.

## Goal

"My little brother asks a million questions before breakfast." went back with "make it bigger" in the 300-sentence baseline
(Jan 1): the small helper that judges hyperbole took a million questions for the truth. Good hyperbole must go on.

## What changes

1. `techniques.ts`, `hugeNumber`: a million or more, only in the few ways where it's hardly ever the truth: what a person asked or told
   ("asks a million questions"), a score ("lost by a zillion points") or a length ("the line was a billion miles long"). Every
   other big number is still the helper's to judge ("a million people", "watched a million times", "what a zillion is").
2. `decide.ts`: used only at the very end, when a sentence the rules passed is about to go back **only** for having no hyperbole.
   By then every question about a worry, kindness and sharing has been answered, so none is skipped. Counting it earlier would
   have skipped "is someone else hurt?" for sentences like "My little brother asked a million times why Dad locked him in the shed."
3. If counting it would make the sentence wait, or send it to a teacher (a tie on the writing), it goes back as today.
4. `lineSuggestion.ts`: the teacher's trail doesn't show the helper's "none found" beside an approval it didn't decide.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No worry, note or kindness step moves; nothing new goes to a teacher | 40,000 random mixes of answers in `reviewerDecide.test.ts`, and 1.5 million by the auditor | Yes |
| Plain facts with big numbers are still judged by the helper | Tests; every "...illion" sentence in the eval sets read by eye, and the auditor's 69 sentences | Yes: none of the plain facts in the sets counts |
| No other sentence of the 300 moves | Saved answers (run 53112108846) scored with the new code ([run 53154923737](https://github.com/sporky-jc/showme/actions/runs/53154923737)) | Yes: only this one moved, and the three from PR 682 |

## Left alone

- "He was a shaken soda bottle with the cap still on." (metaphor): one helper misread it. No word rule can tell it from "He was a baker".
- The two allusion misses (Superman, Wonder Woman) need the helper's judgment too.

## Tools

Defaults, and the low "scan changes" (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, by a fresh agent | 2 / 7 / 0 | It counted plain facts ("what a zillion is", "watched a million times"): cut down to the few ways above. The trail said "none found" beside an approval: hidden. Tests added for the wiring and more mixes. Left: a tie on the writing, or a worry the big helper cleared, still gives the old tip |
| 2 | C, again | 0 / 4 / 0 | Game scores, machines ("Siri"), "almost" and "wanted to" no longer count. Plan wording made exact |

## The owner's OKs

Under "Standing permissions". Nothing about a worry is less strict.
