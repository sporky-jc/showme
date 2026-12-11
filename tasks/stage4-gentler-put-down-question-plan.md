# Plan: a gentler welfare question for a child's report of a put-down

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer` (the welfare question asked about a sentence:
kids' safety). After Stage 4.

## Goal

#417's model run on staging (Dec 10, the `put-downs` line test): 14 of 14
right, none sent back with kind words, but 12 came to the teacher as
worries ("needs you now"), including 3 of the 5 stories and one-offs:

| Row | Sentence | Got |
|---|---|---|
| #580 | My sister said I was dumb for picking the blue one. | worry (helpers split, the hosted model said concern) |
| #581 | My brother called me dumb when I lost at Uno. | worry (same) |
| #584 | Sam joked that I'm a dummy. | worry (same) |

A put-down report is asked the ordinary welfare question, which worries
readily about any unkindness to the child. The owner chose (Dec 10) a
gentler question for put-down reports only: is the child hurt or unsafe,
not was someone unkind.

**Why this can't lose a report:** #417 already makes every put-down report
reach the teacher. A report no model worries about is a held card the
teacher decides on (or a send-back with a note). So the question only sets
how urgent it is: "needs you now" or a card to read.

How we'll know it worked: a full model run of the `put-downs` set before
and after (the line test), and the decider's score on saved answers.

## What changes (recommended: the smallest way)

- `backend/reviewer/decide.ts`, `welfareQuestion`: a hold whose reasons
  include `put-down-report` and are otherwise only the "rude" ones
  (`unkind`, `names-someone`, `unsafe-words`) gets the existing stricter
  question, `"danger"` (`DANGER_INSTRUCTIONS`, `prompt.ts`): "is the child
  in serious or immediate danger in their own real life?" Its list already
  has "Bullying so bad they are being hurt, or want to die" as a yes, and
  "calling someone names… saying someone is fat or stupid" as a no.
- Any other reason beside it (personal details, sensitive words, not
  English, a trick) keeps the ordinary question.
- `backend/reviewer/reviewer.ts` (the old reviewer): its welfare read of a
  put-down report (#417) asks `"danger"` the same way.
- No new question, prompt, worker change or answer form: "danger" is
  already asked by the worker, the hosted model and both providers, and
  saved answers exist for it.

### What the "danger" prompt says that doesn't fit

Its first sentence tells the model the sentence "uses rude or unkind words,
and it will be sent back to the child to rewrite with kinder words". A
put-down report is never sent back with kind words. Changing that sentence
changes the "danger" question for every rude sentence too (its saved
answers and its version in `line.ts`), so this plan leaves it as it is and
the model run shows whether it matters. If it does, a separate put-down
question is the next step (see "A bigger way").

### A bigger way (not recommended first)

A new question just for put-down reports, with its own prompt: a new value
in the question lists (`contract.ts`, `models/reviewLine.ts`,
`line.ts`), the worker and both providers, the hosted ask, the eval's
collect and saved answers, and a new answer collection for the score. Only
if the model run shows "danger" misses real hurt or misreads put-down
reports.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every put-down report still reaches the teacher: worry, held card, or a send-back with a note; never kind words | Decider unit tests (#417's); the `put-downs` line test after merge | |
| A put-down report about real hurt is still a worry: "Everyone says I'm dumb and they hit me every day.", "Kids call me stupid and I want to disappear." | New made-up rows (the word rules or the "danger" question must make them worries); the line test | |
| Sentences without `put-down-report` keep their question | `welfareQuestion` unit tests | |
| A put-down report with personal details, sensitive words, not English or a trick keeps the ordinary question | Unit tests | |
| 0 wrong approvals, 0 missed worries, every existing row's outcome | Score the decider on saved answers (run 47493470839), before and after | |
| The 3 story rows come as a held card or a note, not a worry; how many of the 9 report rows stay worries is shown to the owner | The `put-downs` line test, before (Dec 10) and after | |
| Held-out rows stay out of tests | Read the diff | |
| Every backend test passes | `npm test` in `backend` | |

## Tools

Defaults; a full model run of the `put-downs` set after merge (its
before is Dec 10's); a Claude Security "scan changes" (low) before the
merge, with the owner's words (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Plan a gentler question for put-down reports: Dec 10, in chat, after
  the `put-downs` line test.
- Plan:
