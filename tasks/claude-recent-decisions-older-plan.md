# Plan: Recent decisions goes past the newest 50

## Size

Big: it changes `backend/controllers`. A small change all the same: one
query, one check on the address, and one button that's already there.

## Goal

On the Teacher page, "Recent decisions" lists the newest 50 and stops,
without saying there are more. A decision older than that can't be found or
taken back there. "Only Scribbles' decisions" already has "Show older"; the
whole list gets the same button, so a teacher can reach every decision.

How we'll know it worked after merge: on staging, with more than 50
decisions, "All decisions" has "Show older" under it, and pressing it adds
the next ones until there are no more.

A smaller way: only a line saying "These are the newest 50". It would be
true, but the older decisions would still be out of reach.

## What changes

- `backend/contract/api.ts` (`DecisionsQuery`): `before` no longer needs
  `by=scribbles`. Its first part may also be the word `undated`, for a
  decision made before decisions were dated: `before=undated_<id>`.
  Anything else is refused, as today. (The check that the date is a real
  one lets the word through.)
- `backend/controllers/routes.ts` (`recentDecisionsFor`): one order for
  both lists, date then id, newest first, with undated ones last. After a
  dated one come the older dated ones, then every undated one; after an
  undated one, the undated ones with a lower id. Undated means
  `decidedAt: null`, which finds a missing date and an empty one. (Today the whole list
  breaks ties on when the sentence was written; paging needs a key that
  never repeats, so ties go by id, as in Scribbles' list.)
- `client/src/components/RecentDecisions.tsx`: "Show older" shows in both
  lists when a page came back full. Its line reads "Showing the newest ones
  first. Press Show older for more." in the whole list. An undo with older
  ones shown takes that one out where it is, so they stay; with one page
  shown, the list comes from the server's answer, as today, and "Show
  older" stays only if that answer is a full page. The button also works
  when the last one shown has no date.
- The same file, for both lists: when the list is asked for afresh (after a
  decision in the queue) and that answer arrives, older ones still on their
  way are dropped. Today, pressing "Show older" before the fresh list
  arrives can skip one decision without a word; Scribbles' list has this
  already.
- The comments that say older ones can't be reached, or that paging is only
  for Scribbles' list.
- Tests, written first, for each of these, on the server and the page. The
  two tests that say the whole list has no paging are turned around, as
  that's what this changes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Who sees which decisions: the test admin only test accounts', a real teacher never theirs nor the removed kids' stand-in's, on older pages too | Today's tests, and new ones with `before` | Pass |
| Only admins may ask | Today's tests, unchanged | Pass |
| No answer has more fields than today | Today's test on the fields, unchanged | Passes |
| Scribbles' own list: its order, its paging, its words | Today's tests, unchanged | Pass, and a new one on its words |
| Addresses of another shape are refused | Today's tests, plus wrong shapes of `undated` | Pass |
| An undo: what it saves, where the keyboard goes, what's read out | Today's tests, unchanged | Pass, and new ones for older pages |
| With 49 decisions or fewer the page looks as it does today | A test, and a look at the page | A test, and measured: the same as staging at 1280 and 320 wide |
| A decision in the queue, and an undo that's out of date, put the list back to its newest 50 | As Scribbles' list today; said in the pull request | Done |
| QA Wolf names: "Recent decisions", "All decisions", "Only Scribbles' decisions", "Show older", the undo buttons | None renamed; "Show older" is new in the whole list, and the pull request says so | None renamed |

## Tools

| Job | Tool |
|---|---|
| Plan check | code-reviewer |
| Code check | code-reviewer, high |
| Security | Claude Security "scan changes", low (controllers) |

No mockup: the button and its line are already on the page, in the other
list. A look at the built page at 1280 and 320 wide.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 3 | C again, on the fixes only | 0 / 1 / 0 | Approved. The nit (one comment) is taken. |
| 2 | Security scan, low | 0 findings, verified | Run on the build before the fixes below, which add tests and comments, and one line on the page. |
| 2 | C (code-reviewer, high) | 1 / 4 / 3 | Important and nits all taken: a paging test over different dates (the code was right, but no test would have caught it breaking); an older page is dropped when the fresh list fails, too; tests for an out-of-date undo and for the words in Scribbles' list; two comments. Older: the untrue comment on `decidedAt` is fixed. Left: in the rare moment an older page lands just before a fresh list, the keyboard's place in the list is lost, as in Scribbles' list today; dropped older ones aren't read out, and the button is there to press again. |
| 1 | A (code-reviewer) | 1 / 4 / 0 | All taken. Important: "Show older" pressed while a fresh list is on its way could skip a decision; the late older page is now dropped, with a test. Nits: "Show older" after an undo; the three places that would block `undated`; `decidedAt: null`; the comments. Not changed: a date stored as an empty value would fail the whole answer, as today; no code stores one. |

## The owner's OKs

- "Fix the Recent decisions list stopping at 50", Dec 23, 2026, in chat.
  Built after Audit A, by the standing permission in CLAUDE.md. It changes
  nothing about how strict Scribbles is.
