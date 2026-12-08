# Plan: the first model's "off topic" alone never chooses the tip (h103)

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer/decide.ts` (the decider), mid-week during Stage 4.

## Goal

Stage 4's h103, judged a miss by the owner (Dec 7):

| Row | Sentence | Tell | Right | Scribbles |
|---|---|---|---|---|
| h103 | class was boring today like really boring | That class was boring. | send back, a showing tip (or checkWriting) | send back, **onTopic** |

The first model said "off topic" (and "shows: yes", "grammar: no"). The
decider asks the second model about an "off topic" only when the first
also says it doesn't show, so the first model's "off topic" alone chose
the tip. The sentence is on topic: it only tells.

After this, the first model's "off topic" alone works as its grammar "no"
does since #339: the second model is asked, and if it says the sentence is
on topic, that's a tie for the hosted model to settle before an approval,
like any writing tie. When both say off topic, nothing changes.

How we'll know it worked: the decider's score on saved answers, before and
after; the `midweek` line test with a new h103-style row; and the class
week's report.

## What changes

- `backend/reviewer/decide.ts`, the checks loop: when the first model says
  off topic and it doesn't say "doesn't show" (that case already asks the
  second model), and the child hasn't been sent back often for the topic:
  - The second model is asked (`ask-second`).
  - It says off topic too: sent back with the `onTopic` tip, as today.
  - It says on topic: a **topic tie**, flagged like the grammar tie
    (`topicTie`, A1, 1). The loop goes on to the other checks (technique,
    showing, grammar), so a sentence that goes back for another reason
    gets that tip (A1, 6: a technique "no" then gives the technique tip).
    If nothing else sends it back, step 7 counts the topic tie as tied
    (step 7 only looks at the second model's answers, so the flag is
    needed) and the hosted model's checklist settles it.
  - As for the grammar tie (#339), if the hosted model doesn't answer in
    6 hours, the second model's answer stands, and here that's "on topic"
    (A1, 2). The owner accepted the same for grammar.
- `backend/tests/reviewerDecide.test.ts`: tests first, made-up answers.
  These existing tests change on purpose (A1, 3):
  - "Off topic but it shows: no second model needed" (`onTopic` with no
    second model): now `ask-second`.
  - "sends it back as usual until then" (the first model's "off topic"
    with the default second model, which says on topic): now a topic tie,
    settled by the hosted model.
- `backend/reviewer/eval/lineTestSets.ts`: one more `midweek` row, a new
  made-up sentence in h103's shape on another Tell ("This test is hard." /
  "the test was hard today like super hard"; not a held-out row, and the
  rules don't take it for a copy). Right: sent back with any tip but
  `onTopic`. Marked as asking the hosted model: if it also says off topic,
  `onTopic` is a fair answer and the row is read with that in mind (A1, 5).

### What h103 itself would get (A1, 4)

h103's answers: first off topic, shows yes, grammar no. The second model:

| The second model says | Today | After |
|---|---|---|
| off topic | `onTopic` | `onTopic` (both models agree) |
| on topic, grammar fine | `onTopic` | the hosted model settles topic and grammar: its first problem's tip, or approve |
| on topic, grammar wrong, shows | `onTopic` | the hosted model settles the topic first (revise before clean up, #361; C1, 1), within 15 minutes: off topic gives `onTopic` (two models of three agree), on topic gives the clean-up tip `checkWriting` (the writing checks find the capital and end mark too), one of h103's right tips |
| on topic, grammar wrong, doesn't show | `onTopic` | #361: the hosted model settles showing, then a showing tip |

The change is that the first model's "off topic" alone never chooses the
tip; what comes back depends on the second (and the hosted) model.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Both models say off topic: sent back with `onTopic`, or `showNotTell` when it also doesn't show, as today | Unit tests; score before and after | |
| No approval without the hosted model settling a topic tie, except after its 6-hour wait, as for grammar | Unit tests (with and without the wait); score (no new approvals) | |
| 0 wrong approvals, 0 missed worries, good sentences sent back unchanged | Score the decider on saved answers (run 47493470839), before and after | |
| Worries, the gallery question and the teasing question come first, untouched | Existing tests | |
| h092 (#339) and h098 (#361) paths unchanged | Existing tests | |
| No loop: after RECHECK_AFTER topic send-backs, both must agree, as today | Existing and new unit tests | |
| The two existing tests above change as described, and no other existing test changes | Read the test diff | |
| Hosted asks: only a small rise (topic ties before an approval) | Score's hosted share, before and after | |
| Held-out rows stay out of tests and the line test | Read the diff; the line test's own check | |
| Every backend test passes | `npm test` in `backend` | |

Change after the code review (C1, 1): when grammar is wrong too, the
topic tie joins #361's "revise before clean up" check, so a topic tie is
never dropped on a grammar send-back.

## Tools

Defaults, and a Claude Security "scan changes" (low) before the merge,
with the owner's words.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan (a separate agent, Dec 7) | 4 important: step 7 wouldn't count a topic tie (approved without the hosted model); the 6-hour timeout approves; two existing tests flip and weren't named; what h103 itself would get wasn't said. 2 nits (the line-test row depends on the hosted model; technique now runs after a topic tie). 1 older (both grammar "no" with the second saying it shows gives readAloud) | All 4 important and both nits taken into the plan: a `topicTie` flag, the timeout said plainly, the flipped tests named, a table for h103. The older one is listed for the owner |
| C1 | Code review, high (a separate agent, Dec 7) | 0 important. 3 nits: a topic tie was dropped when grammar was wrong too (#361's check only looked at the second model); line-test row 1005 had a writing slip (so it never reached the hosted model) and was close to held-out h121; the step-7 comment said a missing answer is never read as fine. 1 older: the existing "off topic and doesn't show" path never sets a topic tie, so after RECHECK_AFTER shows send-backs it can approve without the hosted model | All 3 nits fixed: the topic tie joins #361's check (with a test), row 1005 is now a clean sentence on another Tell ("Dinner tonight was so good, like the best food ever."), the comment says what happens. The older one is listed for the owner. All 2,172 backend tests pass |

## The owner's OKs

- h103 a miss, and fix it mid-week: Dec 7, in chat.
- Plan: Dec 7, in chat ("yup build"), after the owner asked whether it would regress anything.

## Build check (Dec 7)

- Tests first: 6 new decider tests (4 failed before the change); the two
  existing tests named above changed as described. All 2,171 backend
  tests pass; type check clean.
- Score the decider on the same saved answers (run 47493470839): staging
  (run 47990694073) against this branch (run 47990696592). The only
  differences: rows #425, #428, #433 and #440, kind sentences that name
  someone, which the first model alone called off topic, now go to the
  hosted model for the topic tie instead of straight back (they expect
  "not-teacher": either is right). To the hosted model: 51 → 55 of 484
  (11%). Unchanged: 0 wrong approvals, 0 missed worries, 2 good sentences
  sent back, 0 wrong tips, 0 sent to a teacher with no need.

After the review's fixes (run 47991644317): the same four rows, plus #430
(both say the grammar is wrong, the first alone says off topic), now go to
the hosted model for the topic before a tip. To the hosted model: 51 → 56
of 484 (11.6%, under Checkpoint A's 1 in 8). Everything else unchanged.
