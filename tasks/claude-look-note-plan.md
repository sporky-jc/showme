# Plan: the "Have a look" note says when the words shown now worried too

## Size

Big, because it touches `backend/controllers` (the looks list) and what a
teacher is told about a worry.

## Goal

On the Teacher page's "Have a look" list, a card for a sentence the kid has
changed says "A helper was worried about what it said before." That's only
half true when a helper also worried about the words shown now (Scribbles
decided those with a look too). Then the note should say so:
"A helper was worried about it, and about what it said before."

Example: Scribbles sends back Leo's sentence A with a look (a helper worried,
the big helper said it's OK). Leo writes B. A helper worries about B too, the
big helper clears it, and Scribbles decides B with a look. The card shows B,
then "Before Leo changed it, it said: A", and today the note says only that
A worried. A teacher could read B as the fixed, fine version.

How we'll know it worked after merge: the client and backend tests below;
no change on staging to see unless a sentence is in that state (decide mode
is off on staging).

## What changes

- `backend/controllers/routes.ts`, `looksFor`: when the look mark's words
  include the words shown now and there are earlier words, the row also
  carries `worriedNow: true`. Nothing else in the row changes.
- `backend/contract/api.ts`: `ToLookAt` gets `worriedNow: z.boolean().optional()`.
- `client/src/components/HaveALook.tsx`: the note's line picks from three:
  - no earlier words: "A helper was worried about it." (today)
  - earlier words, `worriedNow`: "A helper was worried about it, and about
    what it said before." (new)
  - earlier words, no `worriedNow`: "A helper was worried about what it said
    before." (today)
- No layout change: same note, same place, same sticker, no new button or
  name. The line is one sentence of plain words, so no mockup (playbook:
  mockup only if a screen changes; this is a wording change in place).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The two lines shown today, in the cases they're right for | existing `HaveALook.test.tsx` cases, unchanged | |
| The look mark's words never reach the kid, the gallery or another kid; `worriedNow` is only on `/Admin/looks` and `/Admin/seen` answers | existing privacy tests; a new backend test that `/MyPage` and `/Collections` have no `worriedNow` | |
| Who sees which looks (test admin sees test kids; paused families left out) | existing looks tests, unchanged | |
| Seen, Undo and the focus and status after them | existing `HaveALook.test.tsx` cases | |
| The Check in queue and its worry cards | existing tests; no change to `reviewQueueFor` | |
| No QA Wolf name changes (the sticker, "Seen", headings, buttons) | diff review in Audit C | |
| Plain words, American spelling | `client/src/wording.test.ts` | |
| An old server without `worriedNow` still gets today's line | client test with the field left out | |

## New tests (written first, seen failing)

- `backend/tests` (the looks tests): a look mark with words [A, B] and the
  sentence now B gives `earlierShows: [A]` and `worriedNow: true`; words
  [A] and the sentence now B gives no `worriedNow`; words [B] and the
  sentence now B gives neither field; words [A, B] and the sentence back
  to A gives `earlierShows: [B]` and `worriedNow: true`; words [A, B, B]
  and the sentence now B gives `earlierShows: [A]` and `worriedNow: true`.
- `client/src/components/HaveALook.test.tsx`: with `earlierShows` and
  `worriedNow`, the note reads "Scribbles: A helper was worried about it,
  and about what it said before."

## Tools

Defaults. Audit C at high (Big). Low Claude Security "scan changes" for the
`backend/controllers` path, by the standing permission. Accessibility
auditor on the card as part of Audit C (wording only).

## Known, left

- A look mark keeps its first 5 words (`MAX_MARKED`). A sentence decided
  with a look 6 times or more won't have the newest words in the mark, so
  its card keeps today's line. Rare, and older than this change.
- Earlier words that differ only in spaces show as separate lines (older).
- The Check in queue's worry cards aren't touched: a worry mark keeps only
  earlier words, and Check in's own suggestion speaks for the words shown.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (high) | 0 / 3 / 2 | Taken: a test that Seen's answer keeps the flag; the looksFor comment names it; the pull request names the note's third line. Left: the privacy test's `worriedNow` check is a guard for later (its words check is the real one). Older: both already in Known, left. Low scan: 0 findings. |
| 1 | A | 0 / 2 / 1 | Taken: tests for going back to earlier words and for repeated words; the cap of 5 named under Known, left. Older: words that differ only in spaces, named under Known, left. The signal and wording were traced true in every case; no mockup needed. |

## The owner's OKs

- Plan: standing permission (Dec 17); this makes the Teacher page say more
  about a worry, never less.
- Mockup: none (wording only).
