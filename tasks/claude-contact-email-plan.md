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
| Every other word on the Privacy page | The snapshot's diff | |
| The page asks the server for nothing and has no link but the address | Its test | |
| Kids aren't shown the page's link | `Footer.test.tsx` | |
| Production can't turn family sign-up on without an address on the page | Its test | |
| The page fits a 320px screen with large text; the address is a 44px target | A look at 320px | |
| Names QA Wolf uses | None changed | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- The address: Dec 26, in the chat. Built under the standing permission for
  plans (Dec 17)
- Mockup: none
