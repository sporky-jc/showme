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
| A signed-in parent lands on My kids from all three pages | The tests, for each address | yes |
| The frame page works as it does since #624 | The same tests as before, still run for it | yes |
| A student, a teacher, and a grown-up while family sign-up is off open these pages as today | The tests, for each address; a student's in today's tests | yes |
| Someone signed out is asked to sign in, on the same page | The tests, for each address | yes |
| Words typed on Write stay | Today's tests in `Write.test.tsx` and `WriteSignIn.test.tsx` | yes |
| Names QA Wolf uses, words and looks | None changed | yes |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C in one pass | 0 / 2 / 2 | Tests that a teacher keeps the page now cover all the addresses. Left: a login check that never answers keeps "Loading..." up, as the frame page already does |

Older, left as they are: until the site has said which features are on, a
remembered parent sees the page itself for a moment; and if the login check
fails, the remembered parent is still led to My kids.

## The owner's OKs

- Asked for: Dec 26, in the chat ("Fix early send-away"). Built under the
  standing permission for plans (Dec 17)
- Mockup: none, no new screen
