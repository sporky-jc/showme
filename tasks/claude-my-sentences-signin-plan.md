# Plan: signing back in never says "You haven't written a sentence yet"

## Size

Normal: a small behavior change in the client, in a piece of code four pages
share. Nothing in the backend, no new screen or words.

## The problem

A student is on My sentences and their login runs out. The page empties their
list and asks them to sign in. When the same student signs back in there, the
page says "You haven't written a sentence yet" until the list comes from the
server. A kid could think their work is gone.

Why: `client/src/components/useStudentData.ts` remembers "the list for this
student has arrived". Signing out empties the list, but that memory stays. The
same student comes back, the memory matches, and the page draws from the empty
list. (A different student was always fine: the memory is by student.)

Only My sentences shows it. Today, Write and the frame page use the same code,
but each starts over when the student changes or signs out. A failed load on
My sentences had the same slip: the old "couldn't load" showed again first.

## Goal

A student who signs back in on the same page sees the loading screen, then
their own sentences. Never the page drawn from an emptied list.

How we'll know it worked after merge: the tests below, and staging's QA Wolf
run stays green. (No flow signs out and back in on one page, and the moment
is too short to look for by hand.)

## What changes

- `useStudentData.ts`: when the student or the request changes, or the
  student signs out, the old answer is forgotten. One line.
- Tests: `useStudentData.test.tsx` (new; the shared code, both cases) and one
  in `MyPage.test.tsx` (the words the student saw).

Other ways looked at: count each sign-in in the store (more code, for the
same result), or start My sentences over for each student, as Write and the
frame page do (works too, but the shared code would still trip up a new page
that forgets to).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A student who really has written nothing still reads "You haven't written a sentence yet" | Today's test | yes |
| Words typed on Write stay when the login runs out and the student signs back in | Today's tests in `Write.test.tsx` and `WriteSignIn.test.tsx` | yes |
| Another student signing in never sees the last one's list | Today's tests | yes |
| "Try again" after a failed load still loads the list | Today's tests | yes |
| The list is asked for as often as today, no more | The new `MyPage` test counts them: one for each sign-in | yes |
| Celebrating a new approval once | Today's tests | yes |
| Names QA Wolf uses, words and looks | None changed | yes |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A and C, 1 | Plan and code together, as it is one line (`code-reviewer`) | 1 / 3 / 1 | The important one: the plan said the other three pages had the bug too; they don't. Reworded. Nits: the request count is now checked at the end, a test comment reworded; starting the page over instead, not needed. Older: if a sign-out and a sign-in ever landed in one drawing of the page, no new list would be asked for; no real way to it was found, left |

## The owner's OKs

- Asked for: Dec 26, in the chat ("Fix the My sentences bug"). Built under the
  standing permission for plans (Dec 17)
- Mockup: none, no new screen
