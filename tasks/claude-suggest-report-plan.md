# Plan: the report compares teachers with today's Scribbles (item 10)

**Parked by the owner, Dec 23, 2026**, until a class week with real students
is planned. With only made-up kids this report would show almost nothing (it
leaves them out); the line test and the class week's report cover those.
Audit A is done. Before building: check that the code it names hasn't
changed, then get the owner's OK and answers to Q1 and Q2.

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

### 1. Which step is compared

- The line's settled step for the exact words the teacher decided on
  (`ReviewLine`: the sentence and the hash of its words), and **only if it
  settled before the teacher decided** (`state` "decided", `decidedAt` not
  after the decision). Otherwise the row counts as **"the teacher was
  first"**. (The same words can come back later and settle then.)
- One step is compared once: with the first decision made after it that
  wasn't taken back. Repeats are counted as left out, so the totals add up.

### 2. What the step counts as

Own calls are an allow-list, as in `reviewer/apply.ts`. Everything else is
held. When a row fits two lines, worrying wins, then the worry mark, then the
rest, so the worry count never reads low.

| The line's step | In the report |
|---|---|
| approve or send-back, no note or a "look" note, with a real tip | Scribbles' **own call** (the "look" ones also counted apart) |
| approve or send-back with a "worry" note | Held: worrying |
| approve or send-back with a "review" note | Held: review |
| teacher: `worry`, `worrying-words`, `worry-not-checked`, `model-failed` | Held: worrying |
| teacher: `put-down-report`, `writing-not-checked`, or any other | Held, by that name |
| a writing tie settled with no hosted **checklist** since `writingTieAt` | Held: writing-tie ("decide" would wait, then ask a teacher). Not when both local models said the grammar needs work: "decide" sends that back too |
| a send-back after two earlier ones (by a teacher or Scribbles, made before this decision, not taken back) | Held: send-back limit |
| any step, when a worry mark was kept (`seenMark` "worry"): only for the sentence's latest decision, on the words it has now | Held: worry mark |

### 3. Whose sentences

Left out and counted: test, sample, class-week (`classweek-`) and line-test
(`linetest-`) writers, the removed kid's stand-in, **teachers' own
sentences** (`isAdmin`), and deleted sentences.

### 4. What the report leads with

1. **Of N sentences Scribbles would have put in the gallery by himself, the
   teacher sent back X.** The mistake that matters most.
2. Beside it, how much he'd decide at all: own calls, held, teacher first.
3. Send-backs apart: the teacher also sent it back, with the same tip or
   another; and the ones the teacher approved.
4. Rows where the teacher chose the kind-words or private-details tip and
   Scribbles' own call didn't.
5. Own calls after a cleared worry ("look").
6. Decisions taken back; apart, the approvals taken back that Scribbles
   would also have approved.
7. Held, by reason. By week.

There is **no single "agreed" percent**: many easy send-backs would hide bad
approvals.

### 5. Limits, printed in the report

- **It can't show a worry Scribbles missed.** A teacher's record says only
  approve or send back. Ask the teacher: "Did any sentence worry you that
  Scribbles didn't flag?" (This question is added to item 14.)
- The teacher could see Scribbles' suggestion, so agreement may read high.
- "The teacher was first" holds more of the hard sentences: worries and
  ties take longest. So the compared ones are the easier ones.
- A small number of sentences proves little.

### 6. What a public run shows

The repository's run pages can be read by anyone. On GitHub the report
shows no words (as today), **no date for a single sentence**, and held
sentences **only as one total**: no reasons, no worry count, and no "look"
count, so none can be worked out by subtraction. It says to run it on a
computer for those. A run on a computer shows it all, with the words of the
approvals the teacher sent back and of the "look" ones.

### 7. In the code

- The reading moves to `backend/reviewer/agreementRows.ts`, so tests can run
  it on a test database. The script calls it and prints.
- Taken out: reading `ReviewSuggestion`, and guessing older decisions from a
  sentence's state (`decidedByATeacher` goes with it). Nearly every decision
  since the line began has its own record; a rare failed one is missed. The
  old reviewer itself isn't touched.
- Tests that read the script's text move with it
  (`decideModeGuards.test.ts`, `shadowReport.test.ts`). Comments in
  `agreement.ts`, `reviewDecisions.ts` and `shadow-report.yml` say what is
  read now. The workflow's steps, secrets and approval don't change.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Read-only: no write, no index or collection made | The script's connection options unchanged; a test: the same records before and after | |
| On GitHub, no kid's words, name, email or id, no single sentence's date, and no worry or "look" count | The `wordsShown` tests, and new ones on the whole report | |
| A step that settled after the decision is never compared | A test with the same words coming back (Audit A's case) | |
| Each row of the step table | One test each |  |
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

- "Decide" also skips a paused family, and a worry mark dropped by a later
  edit. The report can't see those, so it may count a few calls Scribbles
  would have left to a teacher.
- On staging nearly every writer is made up, so the staging run proves the
  report works, not how good Scribbles is.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A2 | same agent, fixes only | 0 / 4 / 0 | Approved. All four taken: the worry mark counts only for the latest decision (1); the send-back count covers both deciders, before the decision (2); a public run shows one held total, no reasons (3, simpler than hiding small counts); worrying wins, and repeats are counted (4). |
| A1 | code-reviewer, plan | 6 / 8 / 1 | All six fixed: only steps settled before the decision (I1); the report says it can't show a missed worry, and item 14 asks the teacher (I2); leads with wrong approvals, no single percent (I3); the send-back limit and kept worry marks are held (I4); reasons mapped, so worries never read 0 by mistake (I5); teachers' own sentences left out (I6). All nits taken (the "undone" row removed: it never happens). Older, taken: a public run hides worry counts and single dates. |

## The owner's OKs

- "Park item 10, save the plan", Dec 23. Not OK'd to build yet.
