# Plan: sound-word forms are spelled right, and the trail stops blaming the technique

## Size

Big, because it touches `backend/reviewer` (spelling and the teacher's trail). Two bugs,
one commit each. No question a helper is asked and no decision step changes.

## Goal

1. A child who writes "Rain plinked on the roof" isn't sent back for spelling.
2. The teacher's trail says "technique missing" only where that could be the reason.

How we'll know it worked after merge: on staging, "Rain plinked on the tin roof." isn't
sent back with the spelling tip, and an approved card's trail has no "technique missing".

## What was wrong

- **Spelling:** the list holds only the sounds ("plink"). A form was right only when one of
  the two dictionaries had it. Of the 165 listed sounds, 64 had at least one form called a
  mistake: 185 forms, 56 from noises and 129 from cries ("pow" counted with the cries). ("Plopped" was already right.)
- **Trail:** it lists what each helper's checklist said, without asking whether the decision
  used it.

## What changes

- `soundWords.ts`: the same 165 sounds, in two parts: cries and noises. The -s, -ed and -ing
  forms of a noise are made by rule, with English spelling ("plipped", never "pliped").
- `spelling.ts`: those forms are spelled right, stretched ones too ("vrooooomed").
- `lineSuggestion.ts`: "technique" is hidden on an approval, on a send-back whose check isn't
  the technique, and on a writing tie nobody could settle (the technique had passed by then).
  On such a send-back, a helper that found only that gets no writing line: the decider may
  have stopped before the technique, so "all good" could be untrue.

## Why cries get no forms

Many sit one likely slip from an everyday word: "haed" (head), "ews" (news), "aws" (was),
"tsks" (tasks), "eeks" (weeks), "hahs" (has), "whees" (wheels), "noms" (moms). "Pow" is a bang, but gets none either: "pows" (paws),
"powed" (plowed).

The 56 new forms were compared with every dictionary word one letter away. The closest calls:
"thunking" (thinking), "thunked" (thanked), "bams" (beams), "ribbits" (rabbits), "tocks" (stocks), "plinked" (blinked), "plipped" (flipped,
slipped), "boings" (goings), "splished" (splashed), "grred" (greed). The sounds themselves
("thunk", "bam", "plink") were already right one letter from the same words, so this adds no
new kind of risk. A slip that gets by only misses the spelling tip: no safety check reads it.

## Left as it is

- "henhouse" is called a mistake because both dictionaries have "hen" and "house" but not the
  two joined, and a joined word isn't built from its parts. "Treehouse" is the same. No list
  for these here.
- A sentence still being read, or a teacher's for another reason (a worry, a put-down report):
  the trail still shows "technique missing", never as the reason. The record doesn't say
  whether it counted; that would need a new stored field.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The safety rules read none of the new forms | `rules.ts` reads only `isSoundWord`, untouched; `reviewerSafety` and `rulesScore` tests | yes |
| The sounds on the list, and what counts as a sound word in a sentence | still 165; `reviewerTechniques` tests | yes |
| The repeated-word check | `isWrittenSound` untouched, a new test; `reviewerMechanics` tests | yes |
| Common misspellings are still found | every older spelling test; new tests for "pliped", "splishs", "haed" | yes |
| "Technique missing" shows where it's the reason | new test, through the real decider | yes |
| Every worry, safety and gallery answer stays in the trail | new test, on an approval and a send-back | yes |
| The decider, the prompts, the tips, the client | no edits | yes |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | not run | A fresh agent read the plan's claims with the finished code (C) |
| 1 | C: code | 1 important: on a send-back for something else, a helper whose only complaint was the technique read "all good". 1 nit: "pows" hides "paws" | both fixed: that helper's writing line is dropped; "pow" gets no forms |
| 2 | C, only the two fixes | 0 / 0 / 0 | Both hold. 553,026 random cases against staging: no worry, safety, gallery or put-down answer vanished |
| | Low "scan changes" (21 files, with the simile change) | 0 | |

## The owner's OKs

- Plan: standing permission (CLAUDE.md); nothing here is less strict about a worry
- Mockup: none, no screen changes
