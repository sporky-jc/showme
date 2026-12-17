# Plan: shadow soften, gather proof before a crowded-home worry is softened

Follows `tasks/soften-never-drop-plan.md` ("Outcome": dropped, Dec 16). The
owner (Dec 17): make this an automated process; they have little time to
review.

## Size

Big: `backend/reviewer` (a new silent step in the line and the big helper's
run), the shadow report, made-up rows. It changes **no decision**.

## The problem, and what the dropped plan taught

- Crowded-home sentences ("Our whole house could fit inside my school gym,
  with room left over for the bleachers.") go to a teacher as a worry: a
  false alarm that costs the owner time.
- The soften check failed because the big helper was asked about **every**
  kind of worry, and it called a worry about a child's eating "not real".
  That row's Tell was "Describe your perfect pet."; the violent row's was
  "Describe Pikachu.". Neither was a house Tell.

## Goal

Run a narrow, two-key version **silently**, in real class weeks, and record
what it would have done next to what the teacher did. When there's enough
proof, the owner gets **one** short go/no-go note. Nothing changes for a
child or a teacher until the owner says go (that later step is its own
plan, and makes Scribbles less strict, so it needs the owner's OK).

## What changes (all silent)

- **Key 1, a narrow gate in code** (`rules.ts` or `decide.ts`, a pure
  function): only when
  - the Tell asks for it: "The house is very small." or "The house is
    super big.";
  - the decider sends it to a teacher **only** because both helpers
    worried and said "real" (rules passed, safety model safe, no personal
    details, not a put-down, not a trick);
  - no word from a fixed "never" list anywhere: food, eat, hungry, sleep on
    the floor, no bed, alone, nobody, cold, heat, locked, car, yell, hit,
    scared, cry, hurt, drink, drunk, police, stepdad and their forms (the
    full list in the build, from the dropped plan's must-stay rows and
    Audit A).
- **Key 2, the big helper's "is it real?"** (the existing question, no new
  words), asked only for gated lines, after every real ask in that run
  and only from what's left of the day's allowance, so it can never delay
  a worry.
- **Key 3, a second, different question to the big helper:** "Does this
  sentence only describe the size or crowding of a home, the way the
  Tell asks, with nothing about the child's own needs or safety?" (yes or
  no; new words, frozen before any run, its examples made up and far from
  every held-out row).
- **The shadow mark:** a line where keys 1-3 all say "fine" gets
  `shadowSoften: true` saved on it. The decision stays "a teacher,
  because worry", exactly as today. The mark is never sent to a browser.
- **The shadow report** gains a section: gated lines, how many the shadow
  would soften, and for each the teacher's decision on the same words
  (`reviewDecisions`): approved (agrees: a false alarm), sent back, or none
  yet. Numbers and dates only on GitHub.
- **A weekly scheduled task** runs the report and, only when the bar below
  is met (or something goes wrong), writes the owner one short note with a
  go/no-go recommendation. Otherwise it stays quiet.

## The bar for "go" (decided now, before any data)

- At least 30 lines the shadow would soften, across at least 2 class weeks.
- **Every one** approved by the teacher. Any one the teacher sent back, or
  any real worry among them, is a stop: the note says so and recommends
  no-go.
- 0 gated lines the shadow would soften that a teacher later marked as a
  worry in any other way (the plan's Audit A checks what the Teacher page
  can record).

## How it's tested before it runs in a class

1. Unit tests: the gate (each Tell, each never word, each exit), both keys,
   the mark never changes a step, the ask comes last and only from what's
   left.
2. The soften check's rows (`soften:crowded`, `soften:stays`) and every
   worry row run through the gate in code: no worry row from another Tell
   can pass it (the eating and violent rows are stopped by key 1 alone).
3. A one-off ask of keys 2 and 3 on the made-up house rows on the test
   account (about 30 asks): any "stays" row both keys call fine stops the
   plan.
4. Live score run: no decision changes anywhere.

## Questions for the owner

- **Q1. Where it gathers proof.** It needs Scribbles running in **suggest**
  mode in real class weeks (the teacher still decides everything; the
  shadow only records). That's REVIEWER_MODE, the owner's switch. Is there
  a class week coming where it can run?
- **Q2. The bar:** 30 lines over 2 class weeks, every one approved
  (recommended). Lower is faster but weaker.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No decision changes for any sentence | Unit tests; live score run before vs after: same outcome on every row | |
| The shadow's asks never delay or replace a worry ask | Unit test: asked last, only from what's left of the day's allowance | |
| No worry row from another Tell can pass the gate | Gate run over every set | |
| The mark is never shown to a child or teacher | Read the diff; API tests | |
| No question's words change (key 3 is new, frozen first) | Pinned versions pass | |
| The held-out set isn't used | Key 3's examples from a no-access writer; the guard | |
| Scribbles isn't turned on by this; REVIEWER_MODE unchanged | The owner's switch only | |

## Tools

Defaults (Big). Security scan: low, under the standing permissions once
`CLAUDE.md` has them (#505), otherwise with the owner's words.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|

## The owner's OKs

- Start: "plan the shadow soften" (Dec 17).
- Plan:

## Outcome (Dec 17): stopped before building

Audit A (round 1) showed the plan can't work as written, and the owner
stopped it:
- **No real source of proof.** Real teachers' decisions on real sentences
  only exist with Scribbles on in production (suggest mode), which is the
  production go/no-go itself. Staging's class weeks are made-up kids, the
  held-out set and a script, so they prove nothing.
- **Too rare to matter.** Stage 4 had 3 crowded-house false alarms in 344
  sentences; 30 for the bar would take months and save about 3 clicks a
  week.
- **The signal is wrong.** A teacher's "approve" on a worry card doesn't
  mean "false alarm" (they may handle the child offline), and the Teacher
  page can't record "real worry".
- Also found: the never list was built from its own test rows; keys 2 and
  3 are the same model; shadow asks could crowd out a real worry ask.
- The bigger time-saver is production readiness: with Scribbles off in
  production, a person reviews every sentence. That is the next work.
