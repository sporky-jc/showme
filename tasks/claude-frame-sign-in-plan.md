# Plan: signing in on the frame page stays on the frame page

## Size

Normal, because it changes where a student lands after signing in. Nothing on
the screen looks different, so no mockup.

## Goal

Ada's sentence is in the gallery and she opens "Pick a frame". Her login has run
out, so the page says "Sign in to pick a frame for your sentence." She signs in,
and today she lands on Today and has to find her sentence again. After this, she
is back on the frame page and can pick.

My sentences and Write already work this way. The frame page is newer and was
left off the list.

How we'll know it worked after merge: staging's deploy and its QA Wolf run pass.

## What changes

- `client/src/pages/Login.tsx`: `onMyPage`, the list of pages a sign-in stays on,
  gets `frame`. Its comment names the page too.
- `client/src/pages/Login.test.tsx`: a Google sign-in and a kid's sign-in, each
  started on a frame page, stay there. Both fail before the change.
- `client/src/pages/Frame.test.tsx`: the page shows the frames once the student is
  signed in on it, without a reload.

Nothing on the server changes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A sign-in from any other page still opens Today | The tests there today, unedited | |
| A grown-up still lands on My kids, from the frame page too | The tests there today, and one new one | |
| Nobody sees another student's sentence or frame: someone else who signs in there reads "There's no frame to pick for this sentence right now." | New test | |
| The keyboard goes where it goes on My sentences after a sign-in | `NavbarComp.test.tsx`, and a browser look by keyboard | |
| Names QA Wolf uses ("Pick a frame", "Sign in") | The diff | |

## Left out

- The color being tried when the login ran out is gone, as before: the page starts
  fresh for each sign-in.
- A teacher or another student who signs in on the frame page now stays there and
  reads that there's no frame to pick, with a way to My sentences. Before, they
  landed on Today. My sentences and Write do the same.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Plan: asked for Dec 25, in chat ("Plan the frame sign-in"). Built under the
  standing permission once Audit A is clean.
- Mockup: none, no screen changes.
