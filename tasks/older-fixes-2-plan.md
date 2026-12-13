# Plan: older problems, second batch (December 2026)

Recent audits (#435 to #442) found problems that were there before. The
owner asked for them next ("Older items next", 12 December 2026). Four
pull requests into `staging`, in this order. One plan, one round of audits
and one OK cover all four. Each pull request gets its own build, check and
Audit C.

Left for a later plan (bigger, or a design choice first):

- At 320px with 200% text, pages scroll sideways: the My sentences heading
  and Edit links, "See all my sentences", the Newest toggle, the Gallery's
  sense row, and the header's logo and account button. The stamp's words
  also spill out of its box at 200% text. One plan for large text.
- On a phone, Tab after the page's last control goes to the top of the page
  before the bottom bar, because the bar is in the top bar in the page's
  order. Moving it is a design choice for the owner.

## Size

Each is Normal: each changes what a page does or how it looks, in a small
way. None touches the server, the reviewer, sign-in code on the server or
workflows, so no security scan.

## Goal

Keyboard and screen reader users don't lose their place after logging out
or while a page loads; every focus ring is whole and easy to see; a
"Loading..." cover dims only what it should.

How we'll know it worked after merge: QA Wolf passes on each pull request;
on staging, Tab after logging out starts from "Sign in", and the Gallery's
loading cover leaves the phone's bottom bar bright.

## The four

### 1. Logging out: where the keyboard lands, and an old alert

Measured on staging (12 December, 1280 and 390, a teacher):

- **After a log-out works, the focus is on the page's body.** The account
  button goes away and nothing takes its place. A screen reader hears
  "You're logged out." but is then nowhere on the page. (Tab happens to go
  to "Sign in" next.)
- **Log out after the session has already run out (a guard).** If the
  server ever answered the log-out with 401, the 401 handler
  (`api/interceptors.ts`) would sign them out on screen, but `logoutUser`
  would count it as a failure: nothing said, the focus on the body, the
  failure flag left set. (Corrected in Audit C: today's server answers
  `/Logout` with 200, 500 or 429, never 401, so this wasn't measured; it is
  a guard.)
- **An old failure alert can come back.** Once that flag is set and nobody
  is signed in, the alert hides. The next person to sign in on that device
  sees "We couldn't log you out..." at once, and it is read out with their
  account button.

Change:

- `actions/user.ts`: a 401 from the log-out counts as logged out (the
  server is saying nobody is signed in, so the cookie no longer works: the
  reason a failure keeps someone signed in doesn't apply). Any other error
  is still a failure, as today.
- `NavbarComp.tsx`: after **Log out** or a kid's **Forget me** works, the
  focus moves to the **Sign in** button, now in the account button's place
  (a ref on it, and an effect after the page has drawn). Screen readers can
  drop a polite message when the focus moves, so the focus moves first and
  "You're logged out." is set right after (a moment later, not in the same
  draw). Not after "Let someone else write": its sign-in pop-up takes the
  focus itself.
- `NavbarComp.tsx`: when someone signs in or out by any route, the failure
  flag is cleared (where "You're logged out." is already cleared on
  sign-in).

Screen: no change you can see.

Tests:

- `logoutUser`: a 401 answers "logged out" and signs out; a network error
  or a 500 answers "failed" and doesn't.
- After Log out works (from "/" and "/Gallery"), after a 401 log-out, and
  after Forget me: the focus is on "Sign in", and the status says "You're
  logged out.".
- After "Let someone else write", the focus is in the sign-in pop-up, as
  today.
- A failed log-out, then a 401 on some other request, then a new sign-in:
  no alert.
- Browser: at 1280 and 390, after a log-out (200 and 401),
  `document.activeElement` is "Sign in". A real screen reader check (the
  owner, by hand): "You're logged out." is still heard.

### 2. Focus rings that are whole and easy to see

Measured on staging (390 and 1280):

- **The Gallery's sense buttons (See, Hear, Feel, Smell, Taste) have no
  ring of their own.** They get the browser's thin default ring, not the
  site's 3px ink ring. Their row scrolls sideways on a phone, and its 2px
  of room at the ends would cut a 3px ring with a 2px gap. Worse, at 390 a
  button that is partly out of the row ("Smell") stays partly hidden when
  you Tab to it: the browser doesn't scroll it in.
- **The current page's link in the phone's bottom bar barely shows focus.**
  It already has a 3px ink outline (a box shadow) to mark the page you're
  on; the focus ring sits 2px out, right on top of it, so focus adds only a
  thin 2px line.
- **The stamp hides a corner of a focused Today note's ring.** After a
  sentence joins the Gallery, the stamp sits on the note's top right corner.
  The stamp is inside the note, so it is drawn over the note's ring.

Change:

- `paper.css`: `.paper-finder__sense:focus-visible` joins the site's ring
  rule (3px ink, 2px gap). Its row gets 5px of room on every side (from
  `4px 2px 8px`) and `scroll-padding-inline: 5px`. The buttons move 3px
  right; the row is 2px shorter, so what's under it moves up 2px.
- `SenseFinder.tsx`: when a sense button gets focus, the row scrolls it
  fully into sight (`scrollIntoView({ block: "nearest", inline: "nearest"
  })`, from the row's `onFocus`). The page itself doesn't jump: "nearest"
  only moves what has to move.
- `paper.css`, phone only: while the current page's bar link has focus, its
  ink outline turns into a 2px white one, and the usual ink ring sits around
  it. Focused, it's white then ink; not focused, ink alone. It needs no more
  room than every other link's ring (2px gap, 3px ring), so it fits at 320
  and in a teacher's four-link bar. The Teacher badge still sits on the
  corner, over the ring's corner, as it sits over the outline today.
- `paper.css`: a focused note that has the stamp draws its ring as its own
  layer above the stamp (`::after` with a 3px ink `border`, not a box
  shadow, so it still shows in high-contrast mode; 2px out; its corners
  rounded 5px more than the note's so they follow it; presses pass through
  it). The note's own outline becomes `3px solid transparent` (not `none`),
  so high-contrast mode still draws one. The stamp doesn't move or change, and
  its reduced-motion rule is untouched.

Screen: the rings only (and the sense row 2px shorter). Mockup: before and
after for the sense row (390, "See" and "Taste" focused), the bar's current
link (390 kid, 320 teacher; focused and not), and a focused Today note with
its stamp.

Tests:

- `SenseFinder` test: focusing a sense button calls `scrollIntoView` on it
  with "nearest".
- Browser, at 320, 390 and 1280: each sense button reached by Tab is whole
  inside the row, ring included; the current link's ring is inside the
  screen and doesn't reach the next link; the focused note's ring is drawn
  above the stamp (the screenshot's pixel at the ring's top right is ink,
  not the stamp's red).

### 3. "Loading" is said out loud

Measured on staging: while the Gallery loads (and while a page's code
downloads, or the Teacher page or a frame loads), the "Loading..." cover
has no status: a screen reader hears nothing, and someone browsing finds
the cover's words and an unnamed spinner picture.

Change:

- The top bar's status line (the one that says "Logging out..." and
  "You're logged out.") also says **"Loading"** while any page's cover is
  up, and goes quiet when it goes. The same word as the cover, without the
  dots: a test or QA Wolf step that finds the text "Loading..." still finds
  just the cover's words, not two. Nothing new for a kid.
- Which line wins: "Logging out..." first, then "You're logged out." (for
  its 10 seconds), then "Loading". So the page that loads after a log-out
  doesn't cut "You're logged out." off, and it isn't read twice.
- How a page tells it: a small hook, `useSayLoading(active)`, through a
  context that `NavbarComp` provides; it counts covers, so two at once stay
  "Loading" until both are gone. `PageLoading` (code downloading, the
  Teacher page, a frame) and the Gallery call it.
- Each page cover's own box (the overlay, not its wrapper, which holds the
  page) is hidden from screen readers (`aria-hidden`), set in a layout
  effect each time the cover comes up, as the logging-out cover's is. So
  "Loading..." isn't heard twice and there's no unnamed picture.
- QA Wolf: the flows' code couldn't be read from here (the Chi Sandbox
  environments have no flows branch to list). The pull request says the
  status line now says "Loading", and its full QA Wolf run is the check: a
  step that finds the bare word "Loading" would find two.

Screen: no change you can see.

Tests:

- The status says "Loading" while the Gallery loads, and is empty when it's
  done; the same for `PageLoading`.
- Two covers at once, then one goes: still "Loading" until both are gone.
- Logging out while a page loads: "Logging out...". A page loading in the
  10 seconds after a log-out: "You're logged out." stays.
- The page cover's box has `aria-hidden`; the page's content doesn't.
- The existing `getByText("Loading...")` and `findByText("Loading...")`
  tests still pass unchanged.
- Browser: Chromium's accessibility tree has one "Loading" (the status),
  and no unnamed image, while the Gallery loads. (Not promised for the very
  first load of the site, whose own "Loading..." is in `index.html`.)

### 4. What a cover dims, and what it blocks

Measured on staging:

- **On a phone, a page's "Loading..." cover dims the top part of the bottom
  bar.** The Gallery's cover reaches 20 to 33px into the bar and sits over
  it, so the bar is part dim, part bright. Every page's cover does this.
- **While the Gallery loads, its heading and the Shuffle and Newest buttons
  under the cover can still be reached** with Tab and a screen reader.
- **On a wide screen, the logging-out cover leaves the footer bright.** The
  footer can't be used while logging out (it is inert, #435), but it looks
  like it can.

Change:

- `paper.css`: a page's cover (`.paper-page ._loading_overlay_wrapper >
  ._loading_overlay_overlay`) gets `z-index: 10`: above everything on the
  page (the highest there is 2) and under the bottom bar (20). The bar stays
  bright and usable while the page loads, like the top bar. The
  logging-out cover keeps the library's 800, so on a phone it still dims
  the whole window, bar too. The sense refresher (50) and a playing film
  (60) would sit above a page's cover, as they're pop-ups.
- `Collection.tsx`: the Gallery's content under its cover is `inert` while
  it loads.
- `paper.css`: a new token, `--paper-scrim`, the cover's dim color (the
  library's `rgba(0, 0, 0, 0.7)`). While logging out on a wide screen, the
  footer is dimmed with it (an `::after` over the footer, only while it is
  inert). It shows and goes at once, with no fade: nothing new moves.
  Page covers use the same token for their dim, so the two can't drift
  apart. (The footer clears the moment the log-out ends, a little before
  the page's cover finishes fading; the pull request says so.)

Screen: yes. Mockup: the Gallery loading at 390 (before and after), and
logging out at 1280 (before and after).

Tests:

- `Collection` test: the Gallery's content is inert while it loads, and not
  after.
- Browser: at 390 and 320, the bar's pixels are the same while the Gallery
  loads as after, and a press on a bar link works during the load; a press
  on the page under the cover does nothing. At 1280 the footer is dimmed
  while logging out and not after.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Names QA Wolf uses: "Sign in", "Log out", "Loading...", the sense names, the bar's links | existing tests; no names in the diffs | |
| "You're logged out." and "Logging out..." are said as today | existing NavbarComp tests | |
| After a failed log-out the focus goes to the account button, and the alert is read with it | existing tests | |
| "Let someone else write" opens the sign-in pop-up with its own focus | existing tests | |
| Rings everywhere else look the same | screenshots at 390 and 1280 of the Gallery, Today and the bar, before and after (the Gallery's content 2px higher under the sense row) | |
| Tests and QA Wolf steps that find "Loading..." still find one | existing tests unchanged; the pull request's full QA Wolf run | |
| Other pop-ups and the sign-in pop-up stay above every cover | browser: z-order of the refresher and sign-in pop-up while a page loads | |
| The sense row still scrolls sideways on a phone, and its buttons stay 44px tall; the last button's ring isn't cut off | browser at 390, in Chromium and WebKit | |
| The stamp lands the same way, in the same spot, and its reduced-motion rule holds | browser: its box before and after; reduced motion shows it still | |
| Every cover still blocks presses on what it dims, and lets them through as it fades | existing tests; browser: a press on the page under the cover does nothing | |
| The logging-out cover on a phone still dims the whole window, bar too | browser at 390 | |
| Nothing new moves; reduced motion stays still | diff: no animation or transition added | |
| Colors from the paper.css tokens; contrast tests pass | `contrast.test.ts`; diff | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 6 / 6 / 3 | Important, all changed in the plan: (1) the note's ring can't be lifted over a stamp inside it (now a ring layer of its own, `::after`, tried); (2) 5px of room doesn't stop a partly hidden sense button staying hidden (now the row scrolls a focused button into sight); (3) a ring 5px out doesn't fit at 320 or in a teacher's bar (now a white outline inside the usual ring, no more room needed, tried at 320 and 390); (4) a hidden "Loading..." would make tests and QA Wolf steps find the text twice (now the status says "Loading", and the flows get read); (5) which line wins after a log-out (now "You're logged out." beats "Loading"); (6) how the cover goes under the bar (now `z-index: 10` on page covers only). Nits taken: the "today" for the old alert corrected (it isn't focused, it's read); focus moves before "You're logged out." is set; no promise for the very first load; the overlay's `aria-hidden` set each time it comes up; a scrim token, and the footer's dim shows at once; the 2px move under the sense row. Older taken: a log-out after the session ran out (401) now counts as logged out (fix 1); the Gallery's content is inert under its cover (fix 4). Older left: the startup "Loading..." in `index.html` isn't said. |
| 2 | A: the fixes | 0 / 3 / 1 | All six fixed, tried in Chromium; no fix breaks the list. Nits taken: the note-ring test checks a pixel's color (a pseudo-element can't be found by point); the ring's corners follow the note's (5px more round). Nit noted: the ring layer sits in the page's stacking order (under the cover and the bar, as wanted). Older, listed for the owner: after the Gallery's "Try again", the focus falls to the page's body. |
| 3 | B: the mockup | 0 / 4 / 2 | Nothing important; every "after" shows its fix, rings at least 5.8:1, no new motion, targets unchanged. Nits taken: check the last sense button's ring in WebKit too (old Safari leaves out a scroll row's end padding; if cut, 5px more room on the last button); page covers use the scrim token; the note's ring is a `border` with a transparent outline left for high-contrast mode; the footer clearing a moment before the cover is noted in the pull request. Older, listed for the owner: the Teacher badge over the ring's corner (already listed); the current page isn't marked in high-contrast mode (its mark is a box shadow). |
| 4 | C: pull request 1 (code) | 0 / 3 / 1 | Nothing important; the new tests fail on the old code. Nits: the server never answers `/Logout` with 401, so that part is a guard (the plan and the pull request say so now); a sign-in within the 100ms before "You're logged out." would still say it (fixed, with a test). Older, listed for the owner: a 401 on another request while a log-out is under way, then the log-out failing, leaves the focus on the page's body (safe: the cookie no longer works). |
| 5 | C: pull request 1 (accessibility) | 0 / 1 / 3 | Nothing important; at 1280 and 390, with and without reduced motion, focus lands on Sign in and "You're logged out." is set once, about 100ms later; failures still go back to the account button. Nit fixed, with a test: pressing Sign in within those 100ms would say it over the sign-in pop-up. Older, listed for the owner: closing the pop-up after "Let someone else write" drops the focus to the body; the failure message may be read twice (alert plus the button's description; check by ear); a 401 while the account button has focus drops the focus to the body. |
| 6 | C: pull request 2 (code) | 1 / 3 / 0 | Important, fixed: jsdom has no `scrollIntoView`, so the Gallery's tests threw (the call is optional now, as elsewhere). Nits taken: only the keyboard's focus scrolls the row (a press near a half-hidden button's edge was lost; checked by mouse and tap at 390); the test's stand-in is put back after. Nit noted: Safari before 14 doesn't take the scroll's options (keyboard only). Changed from the plan on purpose: the far end's room is the last button's margin, not end padding (Audit B's Safari worry; WebKit can't be run here). |
| 7 | C: pull request 2 (accessibility) | 0 / 2 / 2 | Nothing important at 320, 390 and 1280, with reduced motion and in high-contrast mode. Nits accepted: the note's ring crosses the stamp's words (the stamp is decoration, and isn't to change); the Teacher badge over the ring's corner (already accepted). Older, listed for the owner: in high-contrast mode the phone bar doesn't mark the current page; at 1280 a note Tab brings in at the window's bottom has the bottom of its ring cut off. |
| 8 | C: pull request 4 (code) | 0 / 4 / 0 | Nothing important. One nit taken: an `inert` on the failure message, which could never apply, was dropped. The others were noted in the pull request. |
| 9 | C: pull request 4 (accessibility) | 0 / 1 / 4 | Nothing important: nothing under the cover is left in the accessibility tree, Tab skips it, and high-contrast mode shows the dim on the cover and the footer. Older, listed for the owner: in high-contrast mode the cover's words sit over the page's words with no box. |
| 10 | C: pull request 3 (code) | 0 / 4 / 0 | Nothing important; the new tests fail on the old code. Nits taken: a changed test checks `^(Loading)?$` again, not just "no log"; the "You're logged out." test now also checks the line says "Loading" once its 10 seconds end (so it fails if a cover stops counting); the lines inside the new provider are indented, and a long comment is wrapped. Nit noted: each cover coming up or going draws the top bar again (twice per load, cheap). |
| 11 | C: pull request 3 (accessibility) | 1 / 2 / 2 | Important, fixed with a test: logging out while a page loaded said "Loading" for a moment between "Logging out..." and "You're logged out." (the page takes its cover off the count a draw later). Now the line doesn't say "Loading" while the keyboard moves to Sign in; checked in the browser at 1280 and 390. "Let someone else write" didn't show it, and a test keeps it so. Nits: a short load says "Loading" and then nothing (left as is: harmless, not a 4.1.3 problem); the pull request names the status's bare "Loading" for QA Wolf steps. Older, listed for the owner: after the Gallery's "Try again", the focus falls to the body (already listed). |

## The owner's OKs

- Asked for: 12 December 2026 (Pacific), in chat: "Older items next".
- Plan: 13 December 2026 (Pacific: 12 December), in chat: "Plan OK build it".
- Mockups: https://claude.ai/artifact/AvpC8msqUR1s3psxi6DFiD — OKd with the plan: "Plan OK build it" (the "after" designs).
