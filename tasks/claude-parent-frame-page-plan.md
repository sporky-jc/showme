# Plan: a signed-in parent who opens a frame page goes to My kids

## Size

Normal: a one-line behavior change in the client. No new screen or words.

## The problem

A parent signed in on this browser opens a sentence's frame page (a saved
link, or one their kid shared). It says "There's no frame to pick for this
sentence right now" and offers "Back to My sentences". Parents have no
sentences, so neither makes sense to them.

The writing pages (My sentences and Write) already send a parent to My kids.
The frame page was left out.

## Goal

A signed-in parent who opens `/Frame/...` lands on My kids, as from the
writing pages.

How we'll know it worked after merge: the tests below, and staging's QA Wolf
run stays green.

## What changes

- `client/src/components/NavbarComp.tsx`: the frame page's address gets the
  same rule as My sentences and Write.
- `client/src/components/NavbarComp.test.tsx`: the frame page joins the test
  for those pages, and a new test for who must stay.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A student picks a frame as today | Today's tests in `Frame.test.tsx` | |
| Someone signed out is asked to sign in on the frame page | Today's tests | |
| A teacher stays on the frame page (teachers can write) | New test | |
| With family sign-up off, a grown-up stays there too | New test | |
| Names QA Wolf uses, words and looks | None changed | |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Asked for: Dec 26, in the chat ("Fix the parent frame page message"). Built
  under the standing permission for plans (Dec 17)
- Mockup: none, no new screen
