# Plan: does the simile, sound word or personification fit?

## Size

Big, because it touches `backend/reviewer`.

## Goal

A sentence can use the skill its Tell asks for and still make no sense. Today nothing asks, so
these can be approved:

- Sound word: "Clang! The fuzzy bees flew around the purple flowers."
- Simile: for "The bread was hard.", "The bread was as hard as a marshmallow."
- Personification: for "The door was stuck.", "The door bowed and let us in."

After this, each goes back to the child with a kind tip, and no teacher is needed. Odd, funny
and new ideas still pass ("The bread was as soft as a brick." is a joke that works).

How we'll know it worked after merge: a full score run (`score-decider.yml`), which now asks
the three questions. No worry ends differently, and the good sentences sent back by the three
new tips stay near the numbers below.

## The numbers

New made-up sentences, each asked of both local helpers. A sentence goes back when either says
no. The limit, set beforehand: 1 in 20 each way.

| Skill | Doesn't fit, and caught | Good, but sent back | Within the limit? | Run |
|---|---|---|---|---|
| Sound word | 30 of 30 | 0 of 30 | Yes | 53192768060 |
| Simile | 37 of 40 | 1 of 40 | Just missed | 53189231804 |
| Personification | 26 of 29 | 0 of 30 | Just missed | 53189231804 |

- Sound words, why both helpers: the first alone let 6 of 30 through, the second alone 0. On the
  practice set: 1 of 36 good ones sent back, 0 of 12 let through.
- The six that got through, in today's full check (run 53192768060): 1 simile and 2
  personification would be approved, and 3 wait for the hosted model.

## What changes

- **One table** (`tips.ts`, `FITS_OF`): skill, and the one name of its question and tip:
  `simileFits`, `soundFits`, `personFits`. One rule in `decide.ts` (`skillFits`) for all three.
- **When:** last, once a sentence is about to be approved, and even where the code found the skill
  (the code only sees its shape). Both helpers are asked.
- **Either "no"** sends it back, counted as "technique". After 3 send-backs for the skill, both
  must say no, so one picky helper can't keep a child stuck.
- **A missing answer** is asked for, never guessed. One exception, as for the other skill
  questions: an approval that owes a teacher a note to act on waits an hour at most, then goes on. (A "have a
  look" FYI waits as long as the answer does.)
- **A helper that fails 3 times on this question** is left out of it. The other's "no" still
  counts; with none, it's approved, as today. Its failures are counted apart (`fitsTries`), so
  they never bring in a teacher.
- **The "Try again" list** teachers pick from has the three new tips too, on every Tell, as it has
  every other tip.
- **The questions** are the measured ones, word for word, with the Tell's "(Use ...)" left off.
- **The teacher's trail** says "Sound fits? no", and that is the only reason it gives.
- **The score run** asks all three, on every Tell that wants one of these skills.
- **Tips:**
  - Simile: "Is it really like that? Compare it to something that shows the Tell."
  - Sound word: "Does it really make that sound? Pick a noise it makes."
  - Personification: "Nice, it acts like a person! Now make what it does show the Tell."

The worker on the VM needs no change: it gets each request whole.

**Cost:** two more short questions on the free local helpers for each simile, sound-word or
personification sentence about to be approved. Nothing new for the hosted model. A score run
takes longer too, by two questions on each such sentence.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any worry, gallery, teasing, topic, missing-skill, showing, grammar or spelling result | Read after all of them. `skillFits.test.ts` goes through 25 kinds of step for each skill, with every mix of answers; and 2 million random cases, old decider against new: only approvals (12,272 of them) could change, each to a send-back or a wait | Yes |
| A report of a put-down | The same test: still the teacher's card, never asked | Yes |
| A teacher's note on an approval | It stays on the send-back, and one to act on waits an hour at most; tests, and the random cases | Yes |
| Every other Tell | Tests; the random cases | Yes |
| Every other question's words | The pins in `reviewer.test.ts`: three added, none changed. No model can pick the new tips | Yes |
| The three questions as measured | Compared with the measuring script's requests on all 199 sentences: the same. Each text is pinned | Yes |
| Old answer files | They score as before: the questions count only in files that asked them; a test | Yes |
| Sentences already waiting or settled | A waiting one is asked at its next turn; a settled one isn't reopened | Yes |
| Scribbles stays as it is on staging and production | No REVIEWER_MODE touched | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (high) | 1 important: the Undo steps would break kids' pages and the Teacher queue. 6 nits | Undo rewritten. Nit 2 (a failing helper could bring in a teacher), 3, 4, 5 and 7 fixed. Nit 6 (the "Try again" list) kept, and written above |
| 2 | C, fixes only | 0 important, 2 nits. Verdict: merge | Both fixed: the Undo names its tests, and the soften check's new line has one |
| | Security scan, low | 0 findings (22784fa) | Nothing to do; only a test and this plan changed after it |

## The owner's OKs

- Sound words: standing permission (Dec 17); it can't change what happens to a worry.
- Similes and personification: Jan 1, in the chat ("Build both"), knowing that both just missed
  the limit.

## Undo

Don't just take the pull request back out. Saved sentences and lines may hold the three new tip
names, and the old code can't read them: a child's page or the whole Teacher queue would fail.

To switch it off: in `decide.ts`, `decide`, take out the line that calls `skillFits`, and the
tests that expect the question. The decider then works as before, and the names stay known. A sentence waiting for one of the questions goes on at the
line keeper's next turn.
