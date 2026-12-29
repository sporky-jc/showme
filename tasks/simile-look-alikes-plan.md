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
  - "as many as ten": a count
- Its tests, and `eval/similesSet.ts`: fresh sentences, written by an agent that never saw the
  code or the test above, labeled blind by two more. The fix is never changed to fit them: if
  it fails, the next try gets new ones.

No question's words change, and nothing is asked that wasn't asked before.

## Bars, set before any run

On the fresh sentences, as graded live (the code, then the first helper):

| Check | At most |
|---|---|
| The code alone says "found it" on a look-alike | 1 of about 40 |
| A look-alike, or a plain sentence, counts as a simile | 8 of about 80 (1 in 10) |
| A real simile is sent back | 4 of about 80 (1 in 20), and no more than today + 2 |

The last one matters most: a child who did it right must not be told to try again.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| What happens to a worry | Only `hasSimile` changes; `decide.ts` isn't touched; the 622 before and after | |
| Every other skill | `techniqueFound` for them is untouched; their tests pass unchanged | |
| "I like the snow" is still not found | Today's tests | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Plan: "Plan the simile fix ... I want final working results" (Dec 29, in the session). It goes
  ahead under the standing permission (Dec 17). It makes nothing less strict about a worry.
