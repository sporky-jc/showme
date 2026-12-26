# Plan: a Google student's save goes to them, and never costs them their words

## Size

Big, because it's about whose writing a sentence is (student data), and Write
says something new. Three small pull requests, one problem each.

## Goal

1. **Whose list it is.** Two students can sign in with Google in two tabs of one
   browser. The browser keeps one login, so the first student's tab, when it opens
   My sentences or Write, loads the second student's sentences under the first
   one's name. After this, a page never shows a list that isn't its student's.
2. **Whose sentence it is.** A sentence is only ever saved for the student whose
   page it was written on. If someone else is signed in by then, it is refused,
   nothing is changed, and the words stay in the box.
3. **The words stay.** A login lasts an hour. When it has run out, a Google
   student who presses "Ask Scribbles" is signed out on the page and what they
   typed is gone, even if they sign straight back in. After this, the words stay,
   the page says so, and once they sign in again they can send them.

A family's kid already has the last two (spec/SPEC-family-sign-up.md).

How we'll know it worked after merge: a new test of the whole app (the real page,
pop-up and 401 rule against a pretend server) for each way back in, and QA Wolf's
staging run for ordinary saves. Staging itself can't show two Google students: it
has one tester student, and Google can't sign anyone in there.

## What changes

**Pull request 1: a page only ever holds its own student's list**

- Every request for a student's list says who it is for, in a request header, so
  it stays out of the address and the logs. The server (`getUserSentences` in
  `backend/controllers/routes.ts`) refuses it (403, `wrongWriter`) if someone else
  is signed in. A request that doesn't say is answered as today.
- `client/src/earlyStart.ts` (the early request), `client/src/api/index.ts` and
  `client/src/actions/usersentences.ts` send it: on the early request, on the one
  asked if that got no answer, and on a reload. A test for each.
- When the list is refused, the page asks who is signed in now, with plain
  `fetchUser()`, and becomes their page. A student is always asked "Are you ...?"
  first, even if they signed in only seconds ago in the other tab (tested with a
  login 5 seconds old). A teacher or a grown-up isn't asked, as on any page today.

So an edit is always of the student's own sentence, and the next Tell is always
their own. Nothing has to be loaded again before a send.

**Pull request 2: whose sentence it is, and the way back in**

- `client/src/pages/Write.tsx`: every save says who it is from, not only a kid's.
  When it is refused because someone else is signed in, the page keeps the words
  and offers "Sign in" (the look: see the mockup), on the pop-up's first step.
  Once they are back, the message goes and the page says to press "Ask Scribbles".
- The keyboard is never lost: it goes to "Sign in", read out with the message; back
  to it if the pop-up is closed; and to "Ask Scribbles" once they are signed in, not to
  the account button in the top bar.
- `client/src/actions/usersentences.ts`: a new answer for this, `sign-in-needed`.
  Also when a day was already sent (409) and the list, loaded again, is refused.
- `client/src/api/interceptors.ts` and `index.ts`: a save that isn't a kid's is
  marked so in the request itself, when it is sent. Unmarked, it is a kid's, as
  today. The mark never comes from the shape of an id, or from who is on the
  screen when the answer comes.
- `backend/middlewares/writer.ts`: its "grown-ups can't write" and "paused"
  answers are about who is signed in. When the save names someone else, they also
  carry a new flag saying so. Only a marked save reads it, so nothing changes for
  a kid's page.
- Someone else signing in on that page gets a page of their own, without the first
  student's words, as today.

**Pull request 3: the hour that ran out**

- `client/src/api/interceptors.ts`: a Google student's refused save (401) doesn't
  sign them out of the page. It gives the same `sign-in-needed`, also when they
  were logged out on another device. So does the list loaded again after a 409. Any
  other request's 401 still signs them out.
- The words: "It's time to sign in again." / "Your words are safe. Keep this page open
  and sign in. Then you can send them." The way back in is pull request 2's.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A save with the right student signed in works as before, new and edited | `Write.test.tsx`; QA Wolf's staging run | |
| Everything a kid's page does when a save is refused | The kid tests in `Write.test.tsx` and `interceptors.test.ts`, unedited | PR 2 and 3: yes |
| A 401 on anything but a save signs the person out | `interceptors.test.ts` | PR 3: yes, those tests unedited |
| A grown-up who writes, and a paused family's kid, get the same answers as today for their own saves | The writer tests there today | |
| A page opened before this change can still save, and load its list (it doesn't say who) | `mypage.test.ts`, the tests there today | PR 1: yes, for its list |
| Today, Write and My sentences open as fast as before (the early request is still used) | The early request tests; one list request per page | PR 1: yes, one list request in a real browser |
| One student's words are never shown to the next | New test: someone else signs in on that page | PR 2 and 3: yes, a test for each |
| Nothing a Google student typed is stored in the browser | The diff; a test that storage stays empty | PR 2 and 3: yes, a test for each |
| Names QA Wolf uses on Write | The diff | |

One test there today says a Google student's save doesn't say who it is from. It
was written when only kids' pages did; it changes to say that it does.

## Left out

- Keeping a Google student's words through a closed page or a reload. A shared
  school computer is where they write, and nothing is stored there on purpose.
- Likes, and "seen this tip": from the first student's tab they still count as
  the second's. No writing is involved.
- "Delete my account" checks who is signed in just before it asks, but the request
  itself doesn't say whose account it means (older): its own small fix, next.
- A teacher who is writing when the hour runs out: their page asks for its badge
  every few minutes, and that 401 signs them out, even if the page has just said
  their words are safe. Students' pages don't ask.
- Words left on the screen of a shared computer: a student who walks away leaves
  their unsent sentence there until someone leaves or closes the page. The same was
  true before, until someone pressed "Ask Scribbles". Nobody else can send it.
- My sentences says "You haven't written a sentence yet" for a moment when the same
  student signs back in there, until the list comes (older).
- Ada's tab reloaded within 15 seconds of being left, while Ben's login is under a
  minute old: the opening check may let Ben in without the question (older).
- A refusal that is out of date (Ada is signed in again by the time the page asks)
  says "We couldn't load your sentences"; "Try again" loads them. Very rare.
- A page the browser brings back (Back) asks "Are you ...?" and drops what was
  typed (older).

## Tools

Defaults, and a low "scan changes" for pull requests 1 and 2 (`backend/controllers`
and `backend/middlewares`). The `security-auditor` agent looks at pull request 3.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 5 important: signing back in, the kids' own rule, the order of the server's checks, the check after merge, teachers | All in the plan |
| 2 | A: the fixes | 3 important, all from one cause: a page could still hold a list that wasn't its student's. 4 nits | A simpler plan: the list says who it is for (pull request 1). Nothing is loaded again before a send, and the order of the server's checks stays |
| 3 | A: the simpler plan (a second fresh agent) | No important. 5 nits: which check asks "Are you ...?", the reload after a 409, teachers aren't asked, the keyboard, three ways the list is asked for. 1 older | All five in the plan, with tests. The older one is under "Left out" |
| 1 | B: the mockup (`accessibility-auditor`) | Picks B. 4 important: where the keyboard goes (B and C), a note that may not be read out (C), and someone else signing in at the box. 3 nits, all wording. 1 older: the words lost today | Keyboard rules in the plan. Someone else gets their own page, with a test. Words changed. C's are listed on the mockup page |
| 1 | C: pull request 1 (`code-reviewer`, high) | No important. 2 nits: an out-of-date refusal, a refused early request untested. 1 older: a quick reload | Test added; the other two are under "Left out" |
| 1 | C: pull request 2 (`code-reviewer`, high) | 1 important: the keyboard was lost after signing in through Google's own button, which is in a frame. 5 nits: an emptied box, the keyboard taken from someone doing something else, a screen reader not told, three lines no test protected, and a rare "You're signed in!" too early (the next press is refused again; the words stay). 1 older: a late refresher answer could turn the page into the other student's | All fixed, with a test each, but the last nit: left, very rare and nothing is lost |
| 2 | C: the fixes | Approved. 1 nit: on a phone the emptied box may open the on-screen keyboard | Fine: they type next |
| 1 | C: pull request 3 (`code-reviewer`, high) | Approved. 4 nits: no test for a kid's list refused right after a 409, a teacher's words, the rare "You're signed in!" too early (as in pull request 2), two comments. 1 older: logging out drops the words, on purpose | Test added, comments fixed. The teacher's is under "Left out" |
| 1 | Security: pull request 3 (`security-auditor`) | Approved: no way to save under the wrong student, nothing stored. 2 nits: words left on the screen, and the old list in memory until the next student's comes (no page draws it). 1 older: Google itself may remember a student | The first is under "Left out". The other two are left: nothing is shown, and Google's is the same on every page |

## The owner's OKs

- Plan: OK, Dec 25, in chat ("Plan OK, use B").
- Mockup: B.
