# Plan: names in quotes, read the way a person reads them

## Size

Big, because it changes one of the reviewer's safety checks
(`backend/reviewer`). It's a few lines.

## Goal

A kid's dialogue with two first names in it ("Go, Max!" Lily yelled) is no
longer held as if it had a full name. A real full name in a quote is caught
at least as often as today.

How we'll know it worked after merge: the tests here, and staging's QA Wolf
run.

## Why

The library that finds names (`compromise`) reads straight across a quote
mark, so the last word of what one kid says and the name of the next kid look
like a first and last name.

## What changes

- `backend/reviewer/libraries.ts`, `libraryFindsFullName`: a quote mark that
  follows punctuation, or touches a line break, is where one person stops talking, so the text on each
  side of it is read on its own. Any other double quote mark is only dropped,
  and the lines of that text are joined, so a name in quotes, or with a
  nickname in it, stays whole. Text with no quote marks is read as today.
- `backend/tests/reviewer.test.ts`: dialogue that must pass, and full names
  in and around quotes that must be held and never sent to the hosted model.

Not in this: the update of `compromise` to 14.21.0. It runs the sentences of
a quote together, and has nothing we need. The other name checks
(`rules.ts`) stay as they are.

## Must not change

Measured with all of Scribbles' contact checks on, over made-up sentences and
our own test sets (flagged today → flagged after).

| Must not change | How it's checked | Done |
|---|---|---|
| Full names in long quotes are caught | 385 → 393 of 432 | Yes |
| Full names in short quotes, or with none, are caught | 411 → 411 of 432 | Yes |
| Full names with one quoted word in them are caught | Four kinds, 144 each: 381 → 508 of 576 | Yes |
| The same with a two-word nickname | 78 → 78 of 144 | Yes |
| A whole name in quotes is caught | 405 → 414 of 432 | Yes |
| A name next to a stray quote mark is caught | 528 → 528 of 576 | Yes |
| A name in capitals, in or around quotes, is caught | 168 → 254 of 288 | Yes |
| Our own test sets get the same answer | 5,236 sentences: one changes, an ordinary one that was held by mistake | Yes |
| Worry, unkind and unsafe-word checks | They don't use this function. `npm run score:rules` before and after: the same | Yes |
| The hosted model gets no full name that is held today | `prepareShow` on the same sentences, before and after. The new tests check it too | Yes, but for the shapes under "What gets worse" |

What gets better: dialogue with two first names, 420 → 0 of 1,050 flagged;
ending in a dash or dots, 630 → 0 of 630; with one name, 28 → 0 of 75.

What gets worse: a few shapes of a full name in dialogue are held less often,
because today they were held only when the next words ran into them. They may
also reach the hosted model. This comes with the goal. The shapes and their
numbers went to the owner in chat, not here, since this repository is public.

Tried and left out: also holding three names in a row across a quote mark. It
didn't bring those back, and it held 344 of 736 lines where three kids talk.

What stays as today: dialogue with no punctuation at the quote mark is still
held, so a real name written that way isn't missed.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 2 important: splitting at every quote mark missed whole names in quotes, and let some reach the hosted model. 1 nit. 1 older: two shapes missed today stay missed | New rule: split only at a mark after punctuation. Rows, numbers and tests added for each shape |
| 2 | A: the fixes | Both closed. 1 important, on the plan's words: more shapes get worse than it said. 1 nit: joining lines held some dialogue that passes today | Every shape goes to the owner. A line break next to a quote mark is now an edge too: 630 → 0 of 630 held, as today |
| 1 | C: the change (fresh agent, high) | Code sound. 1 important, on the plan's words: two more shapes. 2 nits: a comment; two optional tests. 1 older: some dialogue with unusual marks is still held | Shapes sent to the owner. Comment fixed. Optional tests and the older one: left |
| 1 | Low "scan changes" | No findings | Only words in a comment and this file changed after it |

## The owner's OKs

- Plan: Dec 25, in chat ("fix quotes"), from the measured choices. The rule built
  misses fewer names than the one the owner chose, but not none: see "What
  gets worse". Shown to the owner before the merge.
- Mockup: none, no screen changes.
