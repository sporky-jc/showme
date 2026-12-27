# Plan: an address grown-ups can write to, on the Privacy page

## Size

Normal: new words and one link on a page for grown-ups. Nothing on the
server changes.

## Goal

A grown-up who opens the Privacy page sees where to write, can press or copy
the address, and reads what happens to their email. The owner has steps for
answering.

How we'll know it worked after merge: a look at the page on staging.

This is the first of three small pull requests:

1. This one: the address (item 2 of `tasks/claude-before-real-kids-plan.md`).
2. The Privacy page shows, and is true, where family sign-up is off. Today
   the page isn't there at all in production, which has only Google sign-in
   (item 3).
3. A short Terms page. A new page, so it gets a mockup first.

## What changes

- `client/src/contact.ts`: the address, in one place.
- `client/src/pages/Privacy.tsx`: the address at the top, always in view; a
  new part, "If you write to us"; "our mailbox" under Google; one more
  sentence next to "The app sends no email".
- `client/src/theme/paper.css`: the address may break on a small screen.
- `docs/what-to-do-when.md`: "…someone writes to the help address".

No mockup: it is one line in a page that has the style already.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every other word on the Privacy page | The snapshot's diff | yes |
| The page asks the server for nothing and has no link but the address | Its test | yes |
| A kid signed in with a badge gets no link to the page. (Someone signed out, and a student who signs in with Google, see it, as today) | `Footer.test.tsx` | yes |
| Production can't turn family sign-up on without an address on the page | Its test | yes |
| The page fits a 320px screen with large text; the address is a 44px target | A look at 320px, text twice as big: 280px wide, no sideways scroll; 44px tall at normal size | yes |
| Names QA Wolf uses | None changed | yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, C and accessibility in one pass | 4 / 6 / 0 | All four fixed: the plan and a comment said kids never see the link; the page now says we write to the sign-up address and wait (a "from" line can be faked), as the guide does; the guide says where to look, what to do when that check can't work, and how to take a sentence out of the Gallery fast. Nits taken: the name on an email, the picked name, danger that isn't an emergency, teacher accounts, an empty address. Left: the lead ends in a colon before the link |
| 2 | The fixes only | 0 / 5 / 0 | All five nits taken: words about picked names, and clearer steps in the guide |

## The owner's OKs

- The address: Dec 26, in the chat. Built under the standing permission for
  plans (Dec 17)
- Mockup: none
