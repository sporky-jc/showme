# Plan: "like our coach showed her" isn't a simile

The owner, Jan 1: "Plan the coach fix".

## Size

Big, because it touches `backend/reviewer`. One question's words, and the sets that measure it.

## Goal

"My sister zoomed past me and ran exactly like our coach showed her." says how she ran. It compares her to
nothing. Both helpers have called it a simile in all four staging tests (#1101). On a simile Tell, such a
sentence should go back.

## Tried and dropped: a rule in the code

"Like", a person, and a showing or telling word, with no other comparison left. Scored on 80 new
sentences by a writer who never saw the rule, and on the reviewer's own.

| Rule | Real similes caught (limit 0) | "As shown" caught of 40 (limit: at least 24) |
|---|---|---|
| Showed, told, asked, promised... | 0 of 40, but the reviewer found several: "He grinned like Grandma had promised him a puppy." | 21: **missed** |
| Showed and taught only | 0 of 40 | 4: **missed** |

The code can't see the difference between "like Mom promised" and "like Mom had promised a puppy". A
helper can.

## The plan now: say it in the helper's question

A simile counts only when the first helper's own question says yes (`JUDGED_BY`, "own"). That question
(`prompt.ts`, `SKILL_QUESTION.simile`) never mentions this kind of sentence, and still lists "than".
One new wording, measured once, closes both:

- "No" gets an example of something done the way somebody showed or told it, and the trap names it.
- "Than" leaves the list of comparing words, and its example moves from "yes" to "no". That also closes the gap
  left in `tasks/than-simile-plan.md` ("As I ran, the ice was slicker than glass").

The examples are in no test set. No other question changes, and no code decides anything new.


## Result: stopped at step 1, nothing changed (Jan 1)

Today's question on the 80 sentences (runs 53105697640 and 53105706887):

| Who is asked | "As shown" called a simile | Real similes sent back |
|---|---|---|
| The first helper's own question, used since Dec 30 | **0 of 40** | 0 of 40 |
| The checklist it replaced | 23 of 40 | 0 of 40 |

A simile needs that question's yes, so the live line would have sent all 40 back. #1101 is one odd sentence, not
a kind Scribbles misses. The limit to go on was more than 4. The 90 unseen sentences were never used.

## Steps, each on GitHub's machines (free), and where it stops

1. **Today's question on the 80 sentences** (now `as-shown-seen`). If it gets at most 4 of the 40 "as shown"
   wrong, the problem is this one sentence: stop, change nothing.
2. **The new wording on the same 80**, and on `similes` and `skill-judge-seen`. At most two wordings tried.
3. **Once, on sentences nobody has seen:** 80 more from a fresh writer, and `skill-judge`.

| Check, in step 3 | Limit |
|---|---|
| "As shown" called a simile | 4 of 40 |
| A real simile sent back | 2 of 40, and `skill-judge`'s own limits |
| On all sets: real similes sent back | No more than today + 2 |
| "Than" beside an unrelated "like" or "as" (10 of the new ones) | Reported, no limit: too few |

Missed once: dropped. Limits don't move.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any worry, put-down report, `kindWords` or teacher's note | `decide.ts` isn't touched; every other question's words pinned in `reviewer.test.ts` | |
| Hyperbole, sound word and allusion questions | Same pins | |
| Real similes | The limits above | |

## Undo

Take the pull request back out. The line keeps the question's version, so sentences mid-way are asked again.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the code rule | 2 / 4 / 0 | No worry lost or late. It would stop real similes, and its tip was false for "as my mom said". **The rule is dropped**, above |

## The owner's OKs

- Jan 1: "Plan the coach fix".
