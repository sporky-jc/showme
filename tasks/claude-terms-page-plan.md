# Plan: a short Terms page

## Size

Big: a new screen, and words about kids' safety. Client only.

## Goal

A student and a grown-up can read, in under two minutes, the rules for using
Show ME. The Google sign-in box says who should ask first, and links to Terms
and Privacy.

How we'll know it worked after merge: the page opened on staging from the
footer, About and the sign-in box.

## What changes

- `client/src/pages/Terms.tsx` (new) at `/terms`, always a page. The same
  words whether family sign-up is on or off.
- A Terms link beside each Privacy link (footer, About). A kid signed in with
  a badge gets Terms (their rules are there) but no Privacy link, on that page
  either.
- `client/src/pages/Login.tsx`, the Google-only sign-in box (production):
  "Under 13? Ask a parent or teacher first." above Google's button, and below
  it links to Terms and Privacy that open in a new tab, as the sign-up step's Privacy link does.
- With family sign-up on, the sign-up step's Privacy link gets a Terms link
  beside it.

No box to tick, and nothing saved: who said yes for a student is the owner's
step (item 6 of the "20 things" list). This page doesn't settle it.

## The words

**For students**

- If you are under 13, ask a parent or teacher before you sign in.
- Write your own words. Don't copy someone else's.
- Be kind. Don't be mean or rude about anyone.
- Keep private things out: last names, your school, addresses, emails and phone numbers.
- Write as yourself. Don't use another kid's name or badge.
- If something worries you, tell a grown-up you trust. You can do that any time.

**For grown-ups**

Nobody watches Show ME all day. If a kid is in danger, call your local emergency number.

Who can use Show ME

- Show ME is free. One person runs it. It is made for students in grades 4 to 7.
- A student under 13 needs a parent or their school to say yes first.
- Show ME doesn't check a student's age, or check that a grown-up said yes. That is up to you.

What students write

- What a student writes stays theirs.
- You let us keep it, check it, and show approved sentences in the Gallery, where anyone can read them. The Privacy page says which name shows, and which companies help.
- Deleting the account takes its sentences out of the Gallery after 7 days, or up to 30 days more if one is still being checked. To take one down sooner, write to us.

What we may do

- We may send a sentence back, or take it out of the Gallery.
- If someone keeps breaking these rules, we may delete their account.
- We may change Show ME, or stop it.

What we can't promise

- Computer models may help Scribbles read, or may be Scribbles, and may decide what goes in the Gallery. They make mistakes. So do people.
- Show ME may be down, or lose something. Keep your own copy of writing you care about.

Changes

- If these terms change, this date changes too: (the day it goes live).


Then: Questions? Write to showme.helpdesk.contact@gmail.com. What we keep is
on the Privacy page.

## Designs (the owner picks)

- A: its own page, a box for students, then parts that open, like Privacy.
- B: its own page, everything open, no parts to press.

(A third, one page for both, was dropped: it changed the Privacy page.)

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every word of the Privacy page | Its snapshots | Yes: its tests and snapshot are untouched |
| Signing in with Google, by mouse and by keyboard; Not now; Escape | `Login.test.tsx` | Yes |
| A kid signed in with a badge gets no Privacy link | `Footer.test.tsx` | Yes, on the Terms page too |
| The sign-up step's "Privacy (opens in a new tab)" name; "One more try!" | `Login.test.tsx` | Yes |
| Google's button still draws, and hides while signing in | `Login.test.tsx` | Yes |
| Words typed and not sent survive opening Terms | Every key pressed is kept for the tab (`drafts.ts`, `Write.test.tsx`) | Yes |
| `/terms` opens when the features can't be asked | A test | Yes (`NavbarComp.test.tsx`) |
| It prints in full, without the menus | A look | Yes |
| Names QA Wolf uses | None changed | Yes: two new links, no old name changed |
| Production's settings | Not touched | Yes |

## Known, left

- With sign-up off, Google's own prompt can open too, so a kid may sign in
  without reading the box.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and B in one pass | 10 / 8 / 1 | All ten taken: words that promised or implied too much, a kinder kindness rule, the page says it doesn't check ages or a yes, "Under 13?" before the button, the danger line always open, badge kids get their rules, the third design dropped. Nits taken |
| 2 | The fixes only | 1 / 2 / 0 | "Doesn't check ages" clashed with staging's birth-year question for parents: now "a student's age". Both nits taken |
| 3 | C (code), high | 0 / 3 / 0 | Tests for "One more try!" added; the date and QA Wolf notes written down |
| 3 | Accessibility, on the built page | 0 / 1 / 2 | The under-13 line is now read with the box's heading. Older, left: every page has the same tab title; Google's own button is about 40px high |

## The owner's OKs

- Plan and mockup: OK, design B (Dec 26)
- When promoting to production: set the date on the page to that day.
- A lawyer reads the words before real students use the site: the owner's
  step. To ask: is a teacher's yes the school's yes? Who agrees for a student
  of 13 or older? Do the words on what students write cover the companies the
  Privacy page lists? Is changing the date enough notice?
