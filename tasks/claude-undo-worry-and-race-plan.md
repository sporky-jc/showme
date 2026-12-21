# Plan: a worry mark survives Undo, and a second tab's edit

## Size

Big, because it changes `backend/models/sentenceWrites.ts`,
`backend/controllers/routes.ts` (Undo) and `backend/reviewer/worryMark.ts`,
and decides whether a worry reaches a teacher (kids' safety).

It makes the Teacher page **more** careful about a worry, never less, so the
standing permissions apply (CLAUDE.md).

## Goal

Two gaps left by the decide-gaps work (tasks/claude-decide-gaps-plan.md,
PR 2), both noted there "for later":

1. **Undo.** A sentence whose earlier words worried carries a worry mark, so
   it waits in Check in with those words shown. A teacher's decision clears
   the mark. If the teacher then takes the decision back in Recent
   decisions, the sentence waits again **without** the mark: the next
   teacher (or the same one later) sees only the new words, as a plain card.
   After this: taking a decision back puts the mark back, as it was.
2. **A second tab.** When a kid saves new words, the save checks whether
   the words it replaces worried, and marks the sentence if so. When they
   didn't worry, today's save doesn't check that the words are still the
   ones it read. So a save from a second tab that lands in between (with
   words that do worry) can be overwritten with no mark. After this: a save
   with no mark only lands on the words it read; otherwise it reads again
   and checks those words too.

How we'll know it worked after merge: the new tests, and on staging, with
the test teacher: approve a marked test sentence, take it back, and see it
back in Check in with the earlier words.

## What changes

- `backend/models/sentences.ts`: a new field, `seenMark` (same shape as
  `teacherMark`, `select: false`): the mark a teacher's decision cleared,
  kept only so Undo can put it back. Its comment says the rule that keeps
  it safe: only a decided sentence holds one (a decision sets it, and Undo
  and new words remove it), and it is never read as a mark or sent
  anywhere. (So Undo's rename never lands on a mark already there.) A "have a look" mark moves the same way, so Undo brings it
  back too (harmless: the look list shows only decided sentences, and the
  next decision moves it again).
- `backend/models/sentenceWrites.ts`:
  - `saveDecision` by a teacher: moves `teacherMark` to `seenMark` in the
    same write (`$rename`), instead of deleting it. A decision on a sentence
    with no mark leaves no `seenMark` ($rename does nothing then, and the
    rule in `sentences.ts` says no waiting sentence holds one).
  - `newWordsUpdate`: also drops `seenMark`. New words make any earlier
    decision stale (Undo already refuses it), so its kept mark can't come
    back later on other words.
- `backend/controllers/routes.ts`, `undoDecision`: the same one write that
  takes the decision back also moves `seenMark` back to `teacherMark`
  (`$rename`). Nothing else in Undo changes.
- `backend/reviewer/worryMark.ts`, `editWords`: the write with no mark
  also matches what it read, on the first two tries, like the marked
  write: the words (`show`) and who decided them (`decidedBy: { $eq: old.decidedBy ?? null }`, so an
  Undo landing in between counts as a change too, and a missing value is
  matched, not dropped). A miss reads again (the loop
  continues; it doesn't return), so the next try sees the second tab's
  words and marks them if they worried. A sentence that's gone (null read)
  returns null at once, as today, so the route still answers 404. The last
  try writes as today, so a save is never lost (three races in a row would
  need a script).
- Tests first, all in `backend/tests/worryMark.test.ts` (its helpers fit;
  six failed before the change, all pass after).

No client change. No change to what the queue, Check in or the kid's page
send: the restored mark goes through the same `worryMarksFor` path. No
QA Wolf name changes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A teacher's decision still takes the sentence out of Check in and clears the mark from the queue | existing `worryMark.test.ts` "the teacher's approval or send-back clears it", plus a check that `teacherMark` is gone | |
| Undo still refuses a stale page (new words, new date, already taken back, paused family, stand-in author) | existing `undo.test.ts` cases, unchanged | |
| Undo still adds `undoneHashes`, so Scribbles never decides those words by himself | existing test | |
| Scribbles never decides a marked sentence, and his own decisions never clear a mark | existing `worryMark.test.ts` "Scribbles and a sentence with a worry mark" | |
| A "have a look" mark: set by Scribbles, cleared by "Seen" or a teacher's decision, as today | existing `haveALook.test.ts`, `lookNote.test.ts` | |
| The mark's words never reach the kid, another kid or the Gallery | existing "is never sent to the kid" and `privacy.test.ts` | |
| A kid's save always lands (never a lost save) and still gets a new date | existing `MyPage` tests, plus the new race test | |
| A save of words a teacher already decided adds no mark | existing "not words a teacher already decided" | |
| `removeKid`, the class week and the shadow report behave as before | full backend suite | |
| The mark's earlier words, now kept in `seenMark` after a decision, never reach the kid, another kid, the Gallery, Recent decisions or the look list | new test: mark, approve, then GET /MyPage, the gallery, Recent decisions and the look list contain neither the earlier words nor "seenMark" | |
| `seenMark` is never read as a mark (Check in, the line's `decidable`, Scribbles' write filter, the look list) | new test: a decided sentence with `seenMark` set gives no Check in and doesn't stop a later decision; code read of `worryMarksFor`, `line.ts`, `apply.ts`, `looksFor` | |

## New tests (written first, seen failing)

- `worryMark.test.ts` (Undo cases too):
  - approve a marked sentence, take it back: it waits with the same mark
    (kind and words), and the queue shows it in Check in with those words;
  - the same for a send-back;
  - a decision on an unmarked sentence, taken back: no mark;
  - decided with a mark, new words saved (so Undo is stale), decided again
    with no mark, taken back: no mark from the old decision;
  - a look mark: Scribbles decides with a look, the teacher takes it back,
    sends it back, takes that back: the look mark is back (and isn't in
    the look list while the sentence waits);
  - the privacy test: mark, approve, then the kid's page, the gallery,
    Recent decisions and the look list show neither the earlier words nor
    `seenMark`.
- `worryMark.test.ts`:
  - the second-tab race: the save reads plain words, then (before its
    write) other worrying words are written; the save still marks them.
    Made with a spy on `Sentence.findOneAndUpdate` that runs the other
    write once, just before the save's first write (a stub of
    `worriedAbout` can't work: it's called inside its own module);
  - an Undo landing between the read and the write: the save reads again;
  - a save with no race calls the write exactly once, with no mark;
  - a sentence that's gone: still null (404), no loop.

## Known, left

- Decisions made before this ships have no `seenMark`, so taking one of
  them back still loses its mark. Said in the PR.
- `seenMark` stays on a decided sentence until new words or Undo. It is
  never sent anywhere (tested). Dropping it once the decision is too old to
  take back would need a timed clean-up; not in this change.

## Tools

defaults

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (high) | 0 / 4 / 1 | Taken: the plan names the test file; the Undo-race test now uses worrying words and checks the mark; a long comment line wrapped. Left: "doesn't stop a later decision" is checked by reading the code (a decided sentence can't be decided again; line.ts reads only teacherMark). Older: a restored look mark's words can show as earlier words on a waiting card, harmless today (same words, filtered out). |
| 1 | Security | 0 / 3 / 0 | Taken: the comment now says the last try still writes without a match. Left: a guard on Undo against a live mark (nothing can make one today; both audits checked); keeping the seen words longer, already in "Known, left", named in the pull request for the owner. |
| 2 | A, the fixes | 0 / 2 / 0 | All seven fixed; no fix breaks the list. Taken: `decidedBy` matched as `$eq: old.decidedBy ?? null`; the comment says Undo's rename never lands on a mark already there. Ready to build. |
| 1 | A (the plan) | 1 / 5 / 1 | Important: no test that the earlier words kept in `seenMark` never leak; added (kid's page, gallery, Recent decisions, look list) plus a row that `seenMark` is never read as a mark. Taken: look marks come back on Undo (said, tested); the safety rule written in `sentences.ts`; the no-mark write also matches `decidedBy`; the race test uses a spy on the write, not a stub; a gone sentence stays 404 and a miss continues the loop. Older: decisions from before this have no `seenMark` (in the PR). |

## The owner's OKs

- Plan: the owner asked for this plan (Dec 21). Standing permissions: build
  after Audit A has no open important finding.
- Mockup: none (no screen change).
