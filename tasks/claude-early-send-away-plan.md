# Plan: My sentences and Write wait for the login check before leading a parent on

## Size

Normal: a small behavior change in the client, in one place. No new screen or
words.

## The problem

A parent used the family computer and their login ran out. A kid opens My
sentences or Write there. The browser still remembers the parent, so the page
could go to My kids before the server had said who is signed in, and the kid
lost the page they opened. The frame page had this too, until #624 made it
wait.

## Goal

On My sentences, Write and the frame page, nobody is led to My kids until the
login check is over. A kid keeps the page they opened. A parent still lands on
My kids.

How we'll know it worked after merge: the tests below, and staging's QA Wolf
run stays green.

## What changes

- `client/src/components/NavbarComp.tsx`: one small rule, `forWriters`, for
  the three pages. It is the frame page's rule from #624, moved.
- `client/src/components/NavbarComp.test.tsx`: the frame page's three tests
  now run for My sentences, Write, one sentence on Write, and the frame page.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A signed-in parent lands on My kids from all three pages | The tests, for each address | |
| The frame page works as it does since #624 | The same tests as before, still run for it | |
| A student, a teacher, and a grown-up while family sign-up is off open these pages as today | Today's tests | |
| Someone signed out is asked to sign in, on the same page | The tests, for each address | |
| Words typed on Write stay | Today's tests in `Write.test.tsx` and `WriteSignIn.test.tsx` | |
| Names QA Wolf uses, words and looks | None changed | |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Asked for: Dec 26, in the chat ("Fix early send-away"). Built under the
  standing permission for plans (Dec 17)
- Mockup: none, no new screen
