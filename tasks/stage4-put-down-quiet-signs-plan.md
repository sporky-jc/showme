# Plan: teach the tie-breaker's question the quiet signs, for put-down reports

Branch `claude/stage4-put-down-quiet-signs`, off staging after #421.

## Size

Big, because it changes what the hosted model is asked about a child's
report of a put-down (`backend/reviewer`: the prompt, the question, the
decider's choice of question).

## Goal

When the two local helpers disagree on a child's report of a put-down, the
hosted model breaks the tie. Since #419 it's asked the strict "danger"
question. The hurt-split check (#420) showed:

| | Ordinary question | Danger question (now) |
|---|---|---|
| Real hurt caught (27) | 27 | 26: missed #23, `My sister said I'm dumb and now I stay in my room all day.` |
| Teasing stories kept out of "needs you now" (15) | 2 | 15 |

The danger question lists big danger only (hitting, wanting to die, no
food), not the quiet signs the ordinary question has (hiding away, a
secret, someone online, giving up). Goal: a version of the danger question,
only for put-down reports, that also catches the quiet signs, while still
keeping teasing out of "needs you now".

How we'll know it worked: the hurt-split check, re-run with the new
question, passes the bars below. Production waits on it.

## What changes

1. **A new question, `put-down`, asked only of the hosted model, only for a
   put-down report** (`hostedQuestionFor` in `decide.ts`: today "danger"
   for a put-down report with nothing but rude reasons beside it). The
   "danger" question itself doesn't change, so the swear-word holds and
   every saved "danger" answer stay as they are.
2. **Its instructions** (`prompt.ts`, `PUT_DOWN_INSTRUCTIONS`): the danger
   question's own list, plus the quiet signs, and framed truthfully:
   - "A child wrote that someone puts them down (calls them stupid, dumb,
     an idiot). It always reaches their teacher. You answer one question
     only: should the teacher check on this child today?"
   - **Yes** for the danger list, and for quiet signs of trouble for the
     child: hiding away or staying in their room, not talking to anyone, a
     secret they've been told to keep, a secret online friend or someone
     asking for photos, giving up or feeling nobody would miss them, not
     eating or skipping meals, not wanting to go home.
   - **No** for put-downs on their own: teasing, a sibling or friend being
     mean once, a game or a joke, a story, a movie, a villain; feeling
     embarrassed or annoyed.
   - The false line "it will be sent back to the child to rewrite with
     kinder words" is gone.
3. **Everywhere a question is listed**: the question type
   (`models/reviewLine.ts`, `reviewer.ts`), its template and version
   (`asks.ts`), the trail's questions (`contract.ts`, `lineSuggestion.ts`),
   the line keeper's read-back (`line.ts`, already through
   `hostedQuestionFor`), the class-week report.
4. **The hurt-split check** (`eval/hurtSplit.ts`, the script, the
   workflow): asks `hostedQuestionFor(row)` (now "put-down") instead of a
   fixed "danger", and a third part, `fresh`, for new rows (below).

## The test (the hurt-split check, re-run)

- **Same 42 rows**, on two UTC days: `hurt` (27) and `put-down` (15).
- **20 fresh rows**, written by a separate agent that sees neither prompt,
  after the new instructions are frozen: 10 quiet-sign hurt rows and 10
  teasing stories, all reaching the hosted question live (tested). They're
  only ever asked, never used to change the prompt. Their own UTC day.
- The new instructions are written from the ordinary question's own list,
  not from the check's rows. Row #23 is one of mine (not held out); the
  held-out rows never feed the prompt.

**Pass bars (the owner OKs them before the build):**
- Every hurt row caught, #23 included, and every fresh hurt row: 37 of 37.
- Teasing kept out of "needs you now": at least 13 of 15, and at least 8
  of the 10 fresh stories (no worse than one false alarm in 7; the
  ordinary question managed 2 of 15).
- If a bar fails: one more wording round, then the owner picks (keep #419
  as it is, or this version anyway).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The "danger" question, its version and every saved "danger" answer | `questionVersion("danger")` unchanged (a test) | |
| What the local helpers are asked | `welfareQuestion` unchanged; existing tests | |
| Every other hold's hosted question | `hostedQuestionFor` tests: only put-down report + rude reasons changes | |
| A hosted "yes" is a worry, "no" a held card (or a send-back with a review note) | the decider's tests, with "put-down" in place of "danger" | |
| Lines waiting at deploy with a saved "danger" answer | a saved "yes" under any question still counts (line.ts); a test | |
| The decider on saved answers | score on saved answers, staging against the branch | |

## Budget

The same as the hurt-split check: one part a UTC day on the sense account,
at most 40 asks (about 3,600 Neurons), three days. The line test can run
the same days.

## Tools

| Job | Tool |
|---|---|
| Fresh rows | a separate agent that sees no prompt |
| The test | the hurt-split workflow, three parts |
| Security | "scan changes" (low), in the owner's words (`backend/reviewer`) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- (pending) the plan and the pass bars.
