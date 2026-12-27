# Plan: a signed-in parent who opens a frame page goes to My kids

## Size

Normal: a small behavior change in the client, in one place. No new screen or words.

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

- `client/src/components/NavbarComp.tsx`: the frame page's address leads a
  parent to My kids, like My sentences and Write, but only once the login
  check is over. Until then it shows "Loading...": the browser may remember
  a parent while a kid is the one here now, with a link to their own frame.
- `client/src/components/NavbarComp.test.tsx`: tests for a parent, for a
  remembered parent who isn't the one signed in, and for who must stay.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A student picks a frame as today | Today's tests in `Frame.test.tsx` | yes |
| Someone signed out is asked to sign in on the frame page | Today's tests | yes |
| So is a kid whose browser still remembers a parent, and they keep the page's address | New tests: the parent's login ended; a kid is signed in | yes |
| A teacher stays on the frame page (teachers can write) | New test | yes |
| With family sign-up off, a grown-up stays there too | New test | yes |
| Names QA Wolf uses, words and looks | None changed | yes |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A and C, 1 | Plan and code together, as it is so small (`code-reviewer`) | 1 / 1 / 1 | Important: a remembered parent was led away before the site knew who was signed in, so a kid could lose their frame page. Fixed: it waits. Nit: the frame page's code is loaded before the tests. Older: My sentences and Write lead a remembered parent away early too; left for its own small change |
| C, 2 | The correction only | 0 / 1 / 0 | Nit: "once the site knows who is signed in" isn't true when the check fails (offline); reworded |

## The owner's OKs

- Asked for: Dec 26, in the chat ("Fix the parent frame page message"). Built
  under the standing permission for plans (Dec 17)
- Mockup: none, no new screen
