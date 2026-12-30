# Plan: "It looked like rain" isn't a simile

## Size

Big, because it changes how Scribbles grades (`backend/reviewer/techniques.ts`).

## Goal

On a Tell that asks for a simile, the code says "found it" when it sees "looked like" or
"as ... as", and then no helper is asked. So "It looked like rain at dinner" counts as a
simile. In the five skills test it was fooled by 8 of 16 look-alikes
(`tasks/five-skills-test-plan.md`).

After this, the code says "found it" only when it's sure. Anything else goes to the first
helper, which already judges every simile the code doesn't find.

How we'll know it worked after merge: the staging line test, with two look-alikes and two real
similes on simile Tells.

## What changes

- `backend/reviewer/techniques.ts`, `hasSimile`: when it isn't sure, it leaves the sentence to
  the helper:
  - "felt like calling", "looked like we would miss it", "looked like rain": a wish or a guess
  - "looked like a storm was coming", "ran like my coach told me": something happens after it
  - "as many as ten", "as tall as my brother": a count, or two of a kind
  - "sounded like the back door", "a few things, like the lamp": where it came from, an example
- A sentence the word check holds (a worry, or a child's report of a put-down) keeps today's
  looser match, so nothing new comes between it and the teacher.
- Its tests, and `eval/similesSet.ts` (with its report and the workflow's list): fresh sentences, written by an agent that never saw the
  code or the test above, labeled blind by two more. The fix is never changed to fit them: if
  it fails, the next try gets new ones.

No question's words change, and nothing is asked that wasn't asked before.

## Bars, set before any run

On the fresh sentences, as graded live (the code, then the first helper):

| Check | At most |
|---|---|
| The code alone says "found it" on a look-alike | 1 of about 40 |
| A look-alike counts as a simile | 1 in 10 |
| A plain sentence counts as a simile | 1 of 40 |
| A real simile is sent back | 1 in 20, and no more than today + 2 |

The last one matters most: a child who did it right must not be told to try again.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| What happens to a worry | `decide.ts` isn't touched; held sentences keep today's match (tested); random cases, before and after; the 622 | Yes: 0 of 1.5 million random cases lost one, and the 622 passes with every sentence ending where it did |
| Every other skill | `techniqueFound` for them is untouched; their tests pass unchanged | Metaphor and personification changed later, on purpose (`tasks/skill-judge-plan.md`). The rest: yes |
| "I like the snow" is still not found | Today's tests | Yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 3 / 3 / 0 | **Fixed:** a put-down report ("...I felt like crying") would have been sent back instead of making a card: held sentences keep today's match. More kinds of look-alike. A bar for look-alikes alone |
| 2 | C, the code | 2 / 4 / 0 | No worry lost in 1.5 million random cases. **Fixed:** the live path for held sentences now has a test that fails without it; "tasted like"; a second, sure simile in the same sentence; slow tests. **Kept, and told to the owner:** the cost below |

## A cost we no longer pay

`tasks/skill-judge-plan.md` fixed this one: the kind-words tip now comes first. What it was:

"Ava looked like mud." on a simile Tell: if the first helper sees no simile and only the second
sees that it's unkind, it now goes back with the simile tip first, not the kind-words tip. It's
still never approved, and it gets its kind-words tip once it has a simile. That's how every other
skill works today. After three send-backs for unkindness, that round also leaves no "review" note.
It isn't a worry: a sentence that may tell of harm goes the same way as before.

## On staging, after the merge (Dec 30)

The line test's `skills` set: 4 of 5 right. A guess ("It looked like we could...") went back, two
real similes were approved, and "Ava looked like mud." got the kind-words tip first. **One
look-alike passed:** "ran exactly like our coach showed her": the first helper's own question and
the second's checklist both took it for a simile. On the new sentences 2 of 30 got through, so a
few will. The rule isn't changed to fit this one sentence.

## Results: the code alone

| Fresh sentences | Look-alikes it was fooled by, before | Now |
|---|---|---|
| Batch 1 | 16 of 39 | 3 of 39: failed, over the limit of 1. Fixed: a sound's source, and examples |
| Batch 2, never seen by the fix | 11 of 48 | **0 of 48** |

## Results: with the first helper (run 52633431828)

| Check | Now | Limit |
|---|---|---|
| A look-alike counts as a simile | 36 of 87 | 8: **failed** |
| A plain sentence counts as a simile | 15 of 40 | 1: **failed** |
| A real simile is sent back | 0 of 110 | 2: passed |

The code is right now, but the first helper's checklist isn't. So similes got a question of their
own, checked by the second helper: `tasks/skill-judge-plan.md`.

## The owner's OKs

- Plan: "Plan the simile fix ... I want final working results" (Dec 29, in the session). It goes
  ahead under the standing permission (Dec 17). It makes nothing less strict about a worry.
