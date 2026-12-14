# Plan: older problems, fourth batch (December 2026)

Audit C of #451 listed three older problems for the owner. The owner asked
for them next ("Plan those three", 13 December 2026). Three pull requests
into `staging`, in this order (the first two both change `NavbarComp`, so
the second is built on the first). One plan, one round of audits and one
OK cover all three. Each pull request gets its own build, check and
Audit C.

Left for a later plan (unchanged from batch 3): large text at 320px and
the phone's Tab order; the site's very first "Loading..."; a failed
log-out's message maybe read twice (a check by ear first); the Teacher
badge and the bar's rings at its corners (looks only).

## Size

Each is Normal: each changes what a page does in a small way. None touches
the server, the reviewer, sign-in code on the server or workflows, so no
security scan. No screen changes you can see, so no mockup: one new line
is said by screen readers only (fix 2), and needs the owner's OK on its
words (CLAUDE.md: "any wording a kid reads that isn't in this spec").

## Goal

After signing in through the pop-up, the keyboard is on the account
button, not lost; when someone is signed out by the server, a screen
reader says so; a second Gallery failure's message is read when the
keyboard goes back to "Try again".

How we'll know it worked after merge: QA Wolf passes on each pull request;
on staging, a kid who signs in with the keyboard through "Who's writing?"
has the keyboard on the account button.

## The three

### 1. After signing in through the pop-up, the keyboard is on the account button

Measured on staging (13 December, Chromium, 1280, a kid on a device that
knows them): account button, "Let someone else write", then "Brave Otter"
on "Who's writing?", all with the keyboard. The pop-up closes and the
keyboard is on the page's body.

Why: the pop-up gives the keyboard back to what opened it, but that's gone
(the "Let someone else write" item, or "Sign in", which the account button
replaces once someone is signed in). #451 sends the keyboard to "Sign in"
in this case, but after a sign-in there's no "Sign in". The same happens
when the pop-up was opened from a page's own button that goes away once
someone is signed in (the Gallery's "Write one too").

Change (`NavbarComp`): the same rule as #451, with one more place to go.
When the keyboard was on something in the top bar or the pop-up, that
went away, and the keyboard is on the body: it goes to "Sign in" when
nobody is signed in (as today), and to the account button when someone is.
After a sign-out without scrolling, as today. After a sign-in it may
scroll: signing in can open home part way down (Audit C), and the account
button must be in sight.

One more change, found by Audit A and measured in Chromium (13 December):
while signing in, the pop-up disables the pressed button (a kid's name,
"Yes, it's ours", the words and number buttons) or hides Google's button.
Chromium then drops the keyboard to the body and fires `focusout` while
the button is still on the page, so #451's rule forgets it, and nothing is
remembered when the pop-up closes. So: `focusout` doesn't forget a button
in the pop-up (`.paper-signin`) that is disabled or hidden; it goes away
with the pop-up. Nothing moves while the pop-up is still open. A press
anywhere else, or the keyboard moving to something else, still forgets it.

Nothing else changes:

- Only what the keyboard moved to is remembered (#451), so a mouse user's
  sign-in (a click on a kid's name) moves nothing. Google's button is in a
  frame. Measured in Chromium: a mouse click on the frame focuses it
  without `:focus-visible`, so it replaces anything remembered with
  nothing (a press inside the frame never reaches the page, but its
  `focusin` does). So "the keyboard opened the pop-up, the mouse signed in
  with Google" moves nothing.
- Signing in sends the person home (`navigate("/")`) unless they're on My
  sentences or Write, and a grown-up to My kids, so a page's own button
  that opened the pop-up ("Write one too" on the Gallery) is usually gone:
  the account button gets the keyboard. Closing the pop-up without signing
  in still gives the keyboard back to what opened it, as today.

Screen: no change you can see, except the focus ring on the account
button after a keyboard sign-in.

Tests:

- A kid signs in from "Who's writing?" with the keyboard, after "Let
  someone else write": the keyboard is on the account button.
- The same with the mouse: the keyboard isn't moved (on the body, as today).
- Sign-in from the pop-up opened by "Sign in": the account button.
- Signing in from the Gallery's "Write one too": the account button.
- The name button disabled while signing in (a test browser doesn't drop
  focus itself, so the test blurs it as Chromium does): still the account
  button.
- Closing the pop-up without signing in: the keyboard goes back to what
  opened it.
- Browser check before the pull request (Chromium, the measured path,
  with the keyboard; and the keyboard opening the pop-up with the mouse
  signing in): the account button, and nothing moved, in turn.
- Built: a mouse user's sign-in is tested with `:focus-visible` made false
  for the test (test browsers count every focus as a keyboard one), and
  checked in Chromium. The tests' tap answers after 50ms,
  as a real network does: answering at once, they passed without the
  `focusout` change.
- Checked in Chromium (14 December UTC): "Let someone else write", then a
  name, by keyboard: the account button. "Write one too" on the Gallery
  (scrolled to 600), then a name, by keyboard: the account button, home,
  scrolled to the top, the button 14px from the top.
  All by mouse: nothing moved. Keyboard opens the pop-up, the mouse picks
  the name: nothing moved. Opened and closed by keyboard: back on "Sign
  in".
- #451's tests still pass (signed out: "Sign in").

### 2. A sign-out the person didn't ask for is said

Today, when the server answers 401 (the login ran out, or was ended on
another device), the app signs the person out here: the account button
goes, "Sign in" takes its place and gets the keyboard (#451). Nothing says
why: a sighted kid sees the bar change; a screen reader user only hears
"Sign in, button".

Change (`NavbarComp`): the top bar's status line (the one that says
"Logging out..." and "You're logged out.") says a new line, a moment
(100ms) after the sign-out, whether the keyboard moved or not (as after a
log-out that worked, #444), and clears after 10 seconds or when someone
signs in. It comes before "Loading" in the line (a 401 often lands while a
page's cover is up), and "Loading" is held back during that moment, as
`justLeft` does today. "Logging out..." and "You're logged out." still
come first:

- Proposed words (the owner picks or rewrites; not in the spec):
  - A: "You were logged out. Sign in again to keep going." (recommended)
  - B: "Your sign-in ran out. Please sign in again."
- Only for a sign-out this page didn't ask for. Not after Log out,
  "Let someone else write" or "Forget me" (each already says its own, or
  opens the pop-up, which is read). Told apart by a flag those three set
  before they start, not by timing. The sign-out uses the flag up when it
  happens; a Log out, "Let someone else write" or "Forget me" that fails
  clears it (where `setLogOutFailed(true)` is called), so a later 401 is
  still said.
- Not until the app has checked who is signed in (`session.checked`):
  opening the site with an old session, a page's own request can answer
  401 before that check does. Nothing was lost on this page then, and the
  keyboard isn't moved either.
- A kid's save is the exception it is today: a refused save renews or asks
  for their words, and never signs them out, so this line never shows for
  it.

Screen: nothing you can see. (A visible note for everyone would be a
screen change: a mockup and the owner's pick. Not in this plan; the owner
can ask for it.)

Tests:

- A 401 on a request while signed in: the status line says the new line
  once (after the keyboard moves), and is empty again after 10 seconds.
- The same with the keyboard on the page (it isn't moved), and with a
  page's "Loading..." cover up: the new line is said, not "Loading".
- Log out fails, then a 401 comes: the new line is said.
- Log out, "Let someone else write" and "Forget me": the new line isn't
  said (their own words are, as today).
- Opening the site with an old session: nothing is said, also when a
  page's own request answers 401 before the check of who is signed in.
- Signing in again clears it at once.
- `wording.test.ts` passes with the new line.

### 3. A second Gallery failure's message is read

Today, when the Gallery fails to load, its message ("We couldn't load the
gallery...") shows as an alert with "Try again". If "Try again" fails too,
#451 puts the keyboard on the new "Try again". The alert shows at the same
moment, and a screen reader that reads the newly focused button can drop
the alert, so a screen reader user hears only "Try again, button" and
doesn't know it failed again.

Change (`Collection`): "Try again" is described by the message
(`aria-describedby="gallery-failed"`, an id used nowhere else), so when
the keyboard lands on it, the message is read with it ("Try again, button,
We couldn't load the gallery. Check your internet connection, then try
again."). The box is an alert only on the first failure, when the
keyboard isn't moved; after "Try again" (which always moves the keyboard,
#451) it isn't, so the message isn't read twice. No new words. (VoiceOver
reads a description as a hint, which a user can turn off; the button's
name still says what to do.)

Screen: no change.

Tests:

- On a failure, "Try again" has the message as its description.
- A second failure after "Try again": the keyboard is on "Try again", its
  description is the message, and there's no alert.
- The first failure as the page opens still moves nothing (#451).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Names QA Wolf uses: "Sign in", "Log out", "Let someone else write", "Try again", the account button, headings | existing tests; no names in the diffs | |
| After a log-out that works, the keyboard goes to "Sign in" and "You're logged out." is said once | existing NavbarComp tests | |
| After a failed log-out, the keyboard goes back to the account button, with the alert | existing tests | |
| Signed out with the keyboard lost (#451): it goes to "Sign in" | #451's tests | |
| Closing the sign-in pop-up gives the keyboard back to what opened it, when that's still there | existing tests, plus a new one | |
| A mouse user's keyboard place and scroll stay put after a sign-in or a 401 | new tests; browser | |
| Nothing is said or moved when the site opens with an old session | new test | |
| "Let someone else write" opens the pop-up, which is read, with no status line over it | existing tests | |
| A kid's refused save never signs them out | existing interceptor tests | |
| The Gallery's first failure at page open moves nothing; "Try again" moves the keyboard to the page (#451) | #451's tests | |
| The status line's order: "Logging out..." over "You're logged out." over the new line over "Loading" | new and existing tests | |
| The pop-up's own keyboard steps (a refused tap puts it on "Who's writing?"; the greeting first) | existing Login tests | |
| The account button's description after a failed log-out (`logout-failed`) | existing tests | |
| Nothing you can see changes in either color mode | browser screenshots before and after (Today, My sentences, Gallery) | |
| American spelling, short plain words | `wording.test.ts` | |

## Older, for the owner (from Audit A)

- Another request's 401 during Log out, then `/Logout` failing on the
  network: the person is signed out and the failure alert doesn't show
  (it only shows while signed in), so nothing is seen or said. Fix 2's
  flag keeps the new line quiet there too. Not in this plan.

## Tools

Defaults. No mockup (nothing you can see changes).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 3 / 8 / 1 | Important, all changed in the plan: (1) a disabled or hidden button in the pop-up drops the keyboard and #451 forgot it, so fix 1 did nothing on the measured path (measured in Chromium; `focusout` now keeps what's in the pop-up; a browser check before the PR); (2) when the "asked for" flag clears (used up by the sign-out; cleared by a failed log-out); (3) "site opened with an old session" is `session.checked`, not the first check's answer. Nits taken: no "button that stays" test (sign-in navigates), "Write one too" test instead; Google's frame measured; the new line before "Loading", said whether the keyboard moved; wording A; the alert only on the first failure; the id named; three rows added to the list. Older: a 401 during Log out with a failed `/Logout` is silent (listed). |
| 2 | C: fix 1 (code review, accessibility) | 1 / 5 / 3 | Important (accessibility), fixed: signing in from the Gallery opens home part way down, so the focused account button was out of sight (now it scrolls into sight after a sign-in; a test, and Chromium: scroll 0, the button at 14px). Nits taken: the `focusout` exception only for a disabled or hidden button in the pop-up; nothing moves while the pop-up is open; a test for the mouse case. Nits for the owner: nothing says "you're signed in, this is home" after a sign-in that moves to home; "Loading" may be said after the focus move. Older, for the owner: a failed tap (network) leaves the keyboard on the body inside the pop-up; every page's title is "Show ME"; signing in keeps the old page's scroll. |
| 3 | C round 2: fix 1 | 0 / 0 / 1 | All four fixed (Chromium: the account button at 14px after the Gallery sign-in; sign-out still doesn't scroll). Older, found by the round and fixed here, with a test: in Chromium, Shift+Tab then Tab back onto the account button left a stale "forget it" check from the first move, which cleared what #451 remembers, so a 401 left the keyboard on the body. The check now leaves alone what has the keyboard again. |

## The owner's OKs

- Asked for: 13 December 2026 (Pacific), in chat: "Plan those three".
- Plan: 13 December 2026 (Pacific), in chat: "Plan OK use A".
- Words for fix 2: A, "You were logged out. Sign in again to keep going."
| 4 | C: fix 2 (code review, accessibility) | 2 / 7 / 1 | Important (code review), fixed: nothing tested that "Let someone else write" and "Forget me" stay quiet (two tests; removing the "asked for" flag from `leave()` now fails both). Important (accessibility, manual, not confirmed): VoiceOver may drop a polite update made 100ms after the keyboard moves; the same pattern Log out has used since #444, so it goes on the owner's screen-reader list. Nit taken: a test that the site's own session check (a 401 at open) says nothing, with the real interceptor. Nits for the owner: sighted users see no note; the line clears after 10 seconds; "Loading" may be said again on a slow page; a polite status, not an alert; a JAWS double-read check; the "asked for" flag can stay set if the log-out code's catch path runs. Older, for the owner: a 401 during a failing Log out leaves a signed-out kid with no line. |
| 5 | C round 2: fix 2 | 0 / 0 / 0 | Both fixes confirmed by mutation: removing the flag from `leave()` fails exactly the two new tests; dropping the `checked` guard fails the new session-check test. |
