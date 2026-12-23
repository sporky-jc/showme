# Plan: the report compares teachers with today's Scribbles (item 10)

From `tasks/claude-before-real-kids-plan.md`, item 10, and
`tasks/production-readiness-plan.md`, step 3.

## Size

Big: it changes `backend/reviewer` and reads students' work. It only reads:
nothing a kid or teacher sees changes, and Scribbles decides nothing new.

## The problem

The first real class week runs with Scribbles on "suggest": he says what he
would do, and the teacher decides. The "Shadow report" then shows how often
they agreed, so the owner can choose about "decide" (items 14 and 15).

Today that report reads the **old** reviewer's suggestions
(`ReviewSuggestion`). "Decide" would use the **review line's** steps
(`ReviewLine`). So the report would grade the wrong Scribbles. It also
counts made-up kids: the class week's and the line test's.

## Goal

One report that says, for real kids' sentences only: of what Scribbles
would have decided **by himself**, how much did the teacher decide the same
way, and what would have gone wrong.

How we'll know: on staging, the report names the review line, and the
made-up kids are in "left out", not in the numbers.

## What changes

1. **What Scribbles said** comes from the line's settled step for the exact
   words the teacher decided on (`ReviewLine`, matched by the sentence and
   the hash of its words). A small pure function turns a settled step into
   the report's row:

   | The line's step | In the report |
   |---|---|
   | approve or send-back, no note, or a "have a look" note | Scribbles' own call: approve or redo, with its tip |
   | approve or send-back with a "worry" or "review" note | Held for a teacher: "decide" never applies these (`reviewer/apply.ts`) |
   | teacher | Held, by its reason |
   | a writing tie settled with no hosted answer (`writingTieAt` set, no hosted checklist) | Held, reason "writing-tie": "decide" would wait for the hosted model, then a teacher |
   | undone | Left out: it's a teacher's undo, not Scribbles' view |

   Its own calls after a "have a look" worry are also counted apart, since a
   worry was raised on them.
2. **Not settled when the teacher decided** (the line then has no step) is
   its own count: "the teacher was first". It says how often Scribbles was
   too slow to matter.
3. **Left out:** class-week kids (`classweek-`) and line-test kids
   (`linetest-`), as well as the test and sample accounts left out today.
4. **Taken out:** reading `ReviewSuggestion`, and guessing older decisions
   from a sentence's state. Every decision since the line began has its own
   record. The old reviewer itself is not touched.
5. **The reading moves into a function** (`backend/reviewer/agreementRows.ts`)
   so tests can run it on a test database. The script calls it and prints.
6. **The report says two limits in plain words:** the teacher could see
   Scribbles' suggestion on the card, so agreement may read high; and a
   small number of sentences proves little (it shows the counts, never only
   a percent).
7. The comments in `shadow-report.yml` and the script say what it reads now.
   No change to what the workflow runs, its secrets or its approval.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Read-only: no write, no index or collection made | The script's connection options unchanged; a test: the same records before and after | |
| On GitHub, no kid's words, name, email or id is printed | The existing `wordsShown` tests, and a new one on the whole report | |
| Scribbles' own decisions never count as a teacher's | `TEACHERS_DECISIONS` still used; its test | |
| Decisions the teacher took back are left out | Existing test | |
| What Scribbles decides, suggests or tells a teacher | `decide.ts`, `line.ts`, `apply.ts` untouched | |
| The production run still asks for the owner's approval | The workflow's jobs unchanged | |

## Questions for the owner

- **Q1. Drop the old reviewer from this report?** Yes (recommended): only
  the line can ever decide, and two sets of numbers would confuse. Or keep
  both, side by side.
- **Q2. In the first class week, do teachers see Scribbles' suggestions?**
  Yes (recommended): a worry he sees then shows under "Needs you now".
  Agreement may read a little high, and the report says so. This is a
  setting for item 14 (`PRODUCTION_SUGGESTIONS_FROM` = `line`); nothing to
  build here.

## Tools

| Job | Tool |
|---|---|
| Plan, build, audits | Playbook defaults (Audit C at high) |
| Security | "scan changes" at low (`backend/reviewer`) |

## Known, left

- "Decide" also skips a sentence for reasons only known at that moment (a
  paused family, a kept worry mark, too many send-backs). The report can't
  see those, so it may count a few calls Scribbles would have left to a
  teacher.
- A deleted sentence can't be checked for who wrote it, so it's left out,
  as today.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

