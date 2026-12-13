# Plan: older problems, third batch (December 2026)

Audits in the second batch (#444 to #447) listed older problems. The owner
asked for them next ("Older items next", 13 December 2026). Three pull
requests into `staging`, in this order. One plan, one round of audits and
one OK cover all three. Each pull request gets its own build, check and
Audit C.

Left for a later plan:

- Large text at 320px (pages scroll sideways; the stamp's words spill out)
  and the phone's Tab order (the bottom bar comes before the page): both
  already set aside for their own plan.
- The site's very first "Loading..." (in `index.html`) isn't said. It's up
  for a moment, before the app runs, and a status that's there from the
  start isn't read; making it read needs a script in `index.html`.
- The failure message after a failed log-out may be read twice (the alert,
  then the account button's description). It needs a check by ear first.
- The Teacher badge over a ring's corner, and the phone bar's rings poking
  past its rounded corners: looks only, already accepted as nits.

## Size

Each is Normal: each changes what a page does or how it looks, in a small
way. None touches the server, the reviewer, sign-in code on the server or
workflows, so no security scan.

## Goal

The keyboard never falls to the page's body when the thing it was on goes
away; in high-contrast mode the page you're on is marked and a cover's
words are easy to read; a note's focus ring is never cut off by the
window's edge.

How we'll know it worked after merge: QA Wolf passes on each pull request;
on staging, closing the sign-in pop-up after "Let someone else write" puts
the keyboard on "Sign in".

## The three

### 1. The keyboard doesn't fall to the page's body

Measured on staging (13 December, Chromium, 1280):

- A kid presses "Let someone else write"; the sign-in pop-up opens with the
  keyboard on its greeting. Closing it (Escape, or "Not now") drops the
  keyboard to the page's body: the menu item that opened it is gone.
- The Gallery fails to load; pressing "Try again" by keyboard drops it to
  the page's body (the button goes away while it loads), and it stays there
  after the Gallery loads. The next Tab goes to Shuffle.
- From Audit C of #444: a 401 on any request while the account button (or
  its menu) has the keyboard signs the student out here; the button goes
  away and the keyboard falls to the body.

Change:

- `NavbarComp`: when the keyboard lands on the page's body because what it
  was on went away, and that was in the top bar or in the sign-in pop-up,
  it goes to the top bar's "Sign in" button. How:
  - A `focusin` listener remembers what has the keyboard now, and whether
    it's inside the top bar or the pop-up (worked out then: once it's gone
    from the page, that can't be asked).
  - A `focusout` listener forgets it when the keyboard leaves it while it's
    still on the page (checked a moment later: the browser fires `focusout`
    as an element is removed, while it still counts as on the page). So a
    mouse click on the page, or Tab out of the bar, forgets it.
  - In a `useEffect` after a draw where someone signed out or the pop-up
    closed (after the pop-up's own give-the-keyboard-back, which runs
    first): if the keyboard is on the body and something is still
    remembered (so it went away while it had the keyboard), "Sign in" gets
    it.
  - Nothing else moves the keyboard: someone who opens the site with an old
    session (a 401 before they touch anything), or who clicked the page with
    the mouse before a 401, keeps the keyboard and the scroll where they
    were.
  - A 401 while a main link has the keyboard: measured in the build, the
    link isn't removed but reused for the signed-out bar (Gallery becomes
    About, a teacher's Teacher link goes and the keyboard goes to "Sign
    in"), so the keyboard isn't lost; the test checks it stays in the top
    bar.
  - During Forget me or "Let someone else write", "Sign in" is out of reach
    under the cover when the sign-out lands; `justLeft` (from #444) or the
    pop-up's closing finishes the move, as today.
- After a log-out that worked, the keyboard already goes to "Sign in" (from
  #444); this doesn't change that.
- `Collection` (the Gallery): "Try again" moves the keyboard to the page
  itself (`<main>`, as "Skip the menu" does), so it isn't lost while the
  Gallery loads and the next Tab goes into the Gallery. The status line
  says "Loading" meanwhile (from #447). `<main>` shows no ring while it has
  the keyboard, as after "Skip the menu".
- If it fails again after "Try again", the new "Try again" gets the
  keyboard (new code; today nothing does). Not on the first failure when
  the page opens: the keyboard isn't moved then.

Screen: no change you can see, except the focus ring on "Sign in".

Tests:

- "Let someone else write", then "Not now" (and Escape): the keyboard is on
  "Sign in", with the Login code loaded ahead and not.
- A 401 while the account button has the keyboard: the keyboard is on
  "Sign in". The same with the menu open and "Log out" focused; with the
  Gallery link focused it stays in the top bar.
- A visitor whose first request answers 401: the keyboard isn't moved.
- The account button pressed with the mouse, then a mouse click on the
  page, then a 401: the keyboard and the scroll stay where they were.
- Closing the pop-up opened from "Sign in", or from About's "Join Us!":
  the keyboard goes back to what opened it, as today.
- Gallery: "Try again" puts the keyboard on the page; after it loads, the
  next Tab is the first control in the Gallery; failing again puts it on
  "Try again"; the first failure at page open moves nothing.

### 2. High-contrast mode: the page you're on, and a cover's words

Measured on staging (Chromium's forced colors, 390 and 1280): the page
you're on looks the same as the other links in the top bar and in the
phone's bottom bar (its mark is a coral background and a shadow, which
high-contrast mode removes). A "Loading..." cover's dim turns into a
see-through sheet, so its words sit over the page with no box.

Change (`paper.css`, inside `@media (forced-colors: active)` only; nothing
changes in normal colors):

- The page you're on gets a mark high-contrast mode keeps. Mockup options:
  A, one 3px line under the whole link (drawn with `::after`, 4px above
  the link's bottom edge), so on the phone's two-line "My sentences" it
  sits under both lines, not between them; a text underline touched the
  second line even at 3px; B, a box.
  Recommended: A. It moves nothing and doesn't look like a focus ring; B
  is the same shape as the focus ring and makes the current link 6px wider
  (the bar shifts between pages, and the phone's links stop being the same
  width). Its focus ring stays as it is and still shows around it.
- A cover's words (`._loading_overlay_content`) sit in a box with the
  system's background and a border, so they read clearly over the page.
  The spinner's line (white, which high-contrast mode doesn't change) gets
  the system's text color, so it shows in the box in a light theme. (The
  overlay's own style sets white on the circle, so the rule needs the
  long selector: `._loading_overlay_wrapper > ._loading_overlay_overlay
  ._loading_overlay_spinner svg circle`.)

Screen: only in high-contrast mode (Windows "Contrast themes"); the mockup
shows before and after.

Tests:

- `contrast.test.ts` and the existing tests pass (no new colors; system
  colors like `CanvasText` only, inside the forced-colors rules).
- Browser: Chromium with forced colors, light and dark, at 320, 390 and
  1280 (a student and a teacher): the page you're on is marked in the top
  bar and the bottom bar, the line under the link clear of the words; with
  focus, the ring shows; nothing moves between pages; a cover's words and
  spinner are in a box, for the logging-out cover and a page's own
  "Loading..." cover. In normal colors, screenshots before and after are
  the same.

### 3. Focus rings aren't cut off at the window's edge

From Audit C of #445, and measured again in Audit A: at 1280, when Tab
brings in something half hidden at the window's bottom, Chromium scrolls
just enough to show its box, and its focus ring (5px to 8px outside the
box) is cut off. It happens to every control with a ring outside its box:
the buttons (`.paper-btn`), the main links, "See all my sentences", and on
My sentences the Edit buttons (the notes themselves aren't Tab stops).

Change: every control Tab reaches gets `scroll-margin` of 12px (one rule
for links, buttons, form fields and `[tabindex]`), so whatever scrolls it
into sight leaves room for its whole ring. It adds to the room the phone's
bottom bar keeps (`scroll-padding`), so on a phone what Tab brings in still
stops clear of the bar, 12px higher.

Screen: only where the page stops when Tab scrolls (12px more room). A
control that was all the way out of sight now stops 12px from the edge
(before, Chromium sometimes brought it to the middle).

Tests:

- Browser at 1280 and 390: Tab to an Edit button, a `.paper-btn` and a main
  link at the window's bottom: the whole ring is in sight.
- On a phone, what Tab brings in isn't under the bottom bar.
- "Skip the menu" and the Gallery's cards (moved to from script, not by
  Tab) behave as today.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Names QA Wolf uses: "Sign in", "Log out", "Let someone else write", "Try again", "Loading...", headings, the bar's links | existing tests; no names in the diffs | |
| After a log-out that works, the keyboard goes to "Sign in" and "You're logged out." is said once | existing NavbarComp tests | |
| After a failed log-out, the keyboard goes back to the account button, with the alert | existing tests | |
| Closing the sign-in pop-up gives the keyboard back to what opened it, when that's still there | existing tests, plus new ones | |
| Nothing moves the keyboard when someone opens the site (an old session answering 401 included) | new test | |
| A mouse user's keyboard place and scroll stay put when a 401 lands | new test; browser | |
| Normal colors look exactly the same | screenshots before and after at 390 and 1280 (Today, My sentences, Gallery, the bar) | |
| The top bar and bottom bar don't shift between pages, in either color mode | browser: link positions on each page | |
| Focus rings show in high-contrast mode, on top of the new mark | browser with forced colors | |
| On a phone, what Tab brings in isn't under the bottom bar | browser at 390 | |
| Nothing new moves; reduced motion stays still | diff: no animation or transition added | |
| Colors from the paper.css tokens (system colors only in forced-colors rules); contrast tests pass | `contrast.test.ts`; diff | |

## Tools

Defaults. Mockup: before-and-after screenshots from Chromium's forced
colors, with the options drawn on the built site.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 2 / 7 / 1 | Important, both changed in the plan: (1) the remembered element wasn't forgotten when a mouse click moved the keyboard off it, so a later 401 could pull the keyboard and the page up to "Sign in" (now `focusout` forgets it while it's still on the page, with a test); (2) "Try again" doesn't get the keyboard back after a failure today (now new code does, only after a "Try again"). Nits taken: "in the bar" is worked out at `focusin`; a `useEffect`, after the pop-up's own give-back; the cover's `inert` during Forget me; the lazy Login, tested both ways; a 401 on a main link, said and tested; "Not now", not "Maybe later"; which properties survive in high-contrast mode (no border mark, see Audit B); the spinner's line; `<main>` shows no ring. Fix 3 widened: the notes aren't Tab stops, and every control with an outside ring is cut the same way (the older finding), so one rule for all; Gallery cards left out (moved to from script, centered). |
| 2 | B: the mockup | 2 / 2 / 0 | Important: (1) option A as drawn (4px line, 6px below) cut through "sentences" on the phone's second line (3px and 3px still touched it, so now one line under the whole link, drawn with `::after`; checked at 320 (teacher), 390 and 1280, light and dark, with focus: nothing moves and the ring shows); (2) option B makes the current link 6px wider, so the bar shifts between pages and the phone's links stop being the same width (so A is recommended). Nits taken: the spinner's white line vanishes in the new box in a light theme (now the system's text color, with a long selector, since the overlay's own style won over a short one); an underline can read as "the only link" (noted; the owner picks). Checked fine: the cover's box hides nothing more than the cover does, focus rings show around either mark, 44px targets hold, a teacher's bar fits at 320 and 390, and normal colors are unchanged. |
| 3 | C: fix 1 (code review, accessibility) | 2 / 3 / 3 | Important, both fixed with tests: (1) a mouse click, or a press that closed the account menu, left something remembered, so a later 401 moved the keyboard to "Sign in" and scrolled the page up (now only what the keyboard moved to is kept, a press elsewhere forgets it, and the move doesn't scroll); (2) the pop-up path wasn't really tested, since test browsers ignore `inert` (the kid's tests now treat the cover as a real browser does). Nits: Try again no longer scrolls; two tests pass without the change (kept: they guard the main link's reuse and the site-open case). Older, for the owner: nothing says why after a 401; signing in through the pop-up leaves the keyboard on the body; a second Gallery failure's alert may not be read again. |
| 4 | C round 2: fix 1 | 0 / 2 / 0 | (2) fixed. (1) mostly fixed: a press on the top bar's blank space still kept the remembered item (now any press off that control forgets it, with a test). Nits: `:focus-visible` is only checked in Chromium (test browsers count every focus as visible); the "Not now" test now presses by keyboard, as a real browser needs. |

## The owner's OKs

- Asked for: 13 December 2026 (Pacific), in chat: "Older items next".
- Plan: 13 December 2026, in chat: "Plan OK use A".
- Mockup: option A, one line under the whole link (same message).
