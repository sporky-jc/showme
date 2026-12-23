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
  Anything else is refused, as today.
- `backend/controllers/routes.ts` (`recentDecisionsFor`): one order for
  both lists, date then id, newest first, with undated ones last. After a
  dated one come the older dated ones, then every undated one; after an
  undated one, the undated ones with a lower id. (Today the whole list
  breaks ties on when the sentence was written; paging needs a key that
  never repeats, so ties go by id, as in Scribbles' list.)
- `client/src/components/RecentDecisions.tsx`: "Show older" shows in both
  lists when a page came back full. Its line reads "Showing the newest ones
  first. Press Show older for more." in the whole list. An undo with older
  ones shown takes that one out where it is, so they stay; with one page
  shown, the list comes from the server's answer, as today.
- Tests, written first, for each of these, on the server and the page. The
  two tests that say the whole list has no paging are turned around, as
  that's what this changes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Who sees which decisions: the test admin only test accounts', a real teacher never theirs nor the removed kids' stand-in's, on older pages too | Today's tests, and new ones with `before` | |
| Only admins may ask | Today's tests, unchanged | |
| No answer has more fields than today | Today's test on the fields, unchanged | |
| Scribbles' own list: its order, its paging, its words | Today's tests, unchanged | |
| Addresses of another shape are refused | Today's tests, plus wrong shapes of `undated` | |
| An undo: what it saves, where the keyboard goes, what's read out | Today's tests, unchanged | |
| With 49 decisions or fewer the page looks as it does today | A test, and a look at the page | |
| QA Wolf names: "Recent decisions", "All decisions", "Only Scribbles' decisions", "Show older", the undo buttons | None renamed; "Show older" is new in the whole list, and the pull request says so | |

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

## The owner's OKs

- "Fix the Recent decisions list stopping at 50", Dec 23, 2026, in chat.
  Built after Audit A, by the standing permission in CLAUDE.md. It changes
  nothing about how strict Scribbles is.
