# Plan: five small fixes the audits found (December 2026)

The audits for task 10 and the footer fix (#423) found five small problems
that were there before. The owner asked for them next ("Small fixes first",
11 December 2026). Each is its own pull request into `staging`, in this
order. One plan, one round of audits and one OK cover all five.

## Size

Each is Normal: each changes what a page does or how it looks, in a small
way. None touches the server, the reviewer, sign-in or workflows, so no
security scan.

## The five

### 1. The footer's "Show ME" link goes home properly

- Today: `Footer.tsx` has `<a href="#" onClick={() => navigate("/")}>`.
  A press adds `#` to the address and jumps to the top before it goes
  home; a middle-click or "open in new tab" opens the same page with `#`.
- Change: a router `<Link to="/">Show ME</Link>`, the same as the logo.
- Screen: no change. QA Wolf name: "Show ME" stays.
- Test: the link's `href` is `/`, and a press shows Home (the test adds a
  route that shows where it went). The unused `useNavigate` import goes.

### 2. "Logging out..." is read out

- Today: the logging-out overlay shows "Logging out..." on screen, but no
  screen reader hears it (no live region).
- Change: a hidden `role="status"` line, always there in `NavbarComp.tsx`,
  that says "Logging out..." while it works and nothing otherwise (the
  overlay's own words, so nothing new to read). It sits inside
  top bar's `<header>` (the overlay sets no `aria-hidden` on its content). It speaks for every way out: Log
  out, a kid's "Let someone else write" and "Forget me".
- Screen: no change.
- Test: found by `getByRole("status")` in the nav (the words are on the page
  twice, so not by text): "Logging out..." while the log-out waits, empty
  after.

### 3. My sentences' buttons wrap on a narrow phone

- Today: each sentence's foot is a row: the Tell sentence, then the buttons
  ("Pick a frame", "Edit" and the like). The buttons can't shrink, so at
  320px wide with the bigger text spacing some readers set (WCAG 1.4.12)
  the row runs past the screen and the page scrolls sideways.
- Change: the foot wraps (`flex-wrap: wrap` on `.paper-mine__foot`), and
  the buttons keep to the right (`margin-left: auto` on
  `.paper-mine__actions`; without it a wrapped line starts on the left).
  When the buttons don't fit beside the Tell sentence they go on the next
  line, on the right. The buttons stay side by side ("Pick a frame" and
  "Edit" fit at 320 with text spacing; checked).
- Screen: on phones (320 and 390) a card with two buttons changes even
  without text spacing: today the Tell sentence is squeezed to a thin
  column beside the buttons; after, the buttons sit on their own line
  under it, on the right (that card's foot grows from 46px to 79px). Cards
  with one button, and wide screens (768 and up), don't change. Mockup:
  before and after, the two-button card at 320 with text spacing and at
  390 without.
- Test: none in jsdom (layout); checked in a browser.

### 4. A "skip to the page" link

- Today: a keyboard user tabs through the logo and every top link on each
  page before reaching it (WCAG 2.4.1).
- Change: the first thing on every page is a link that shows only when it
  has the keyboard's focus, at the top left, white with the house focus
  ring (`:focus`, so it also shows if script moves focus; no slide-in).
  Colors are tokens: `var(--paper-white)` background, `var(--paper-ink)`
  text and ring. It sits above the top bar but under the logging-out
  cover (`z-index: 100`; the bar is 30, the cover 800), and it is hidden
  in print. It is absolutely placed, inside `.paper-shell` before the top bar,
  so it takes no room. It is `<a href="#main">` (works without script)
  with a press handler that stops the `#main` going into the address, then
  gives `main` (which gets `id="main"`) a `tabIndex` of -1, moves focus there, and takes the
  `tabIndex` off again when focus leaves. So a mouse click on blank page
  space still leaves focus on the page as today (MyKids' "Try again" focus
  needs that). `main` shows no ring when it has focus this way (`outline:
  none`, as the other focus-only targets do); the next Tab goes to the
  page's first link or button.
- Words (the owner picks; kids read them): "Skip the menu" (says what is
  skipped; Audit B's pick), "Skip to the page" (plain, my first pick) or
  "Skip to main content" (the usual words, but "main content" is a grown-up
  phrase).
- Screen: only when it has focus. Mockup: the link shown, at 1280 and 390.
- Test: it's the first link, its words, a press puts focus on `main` and
  leaves the address alone, and `main` has no `tabIndex` before the press.
  `wording.test.ts` checks the words.
- QA Wolf: a new link only; no names change. A flow that presses Tab and
  expects the logo first would now meet this link first.

### 5. The pages' own height rules go

- Today: seven rules give pages a height tied to the window, to keep the
  footer down: `80vh` on Write, My sentences, the Teacher page and Pick a
  frame (`paper.css`), and `79vh` Home, `87vh` Gallery and the page loader
  (`client/public/styles.css`). Two more, `.contentlogin` (`88vh`) and
  `.content` (`84vh`), are used by nothing. Since #423 the page fills the
  window on a wide screen by itself, so these only add a needless scroll on
  short windows (at 1280x600 an empty My sentences scrolls).
- Change: remove seven: the four in `paper.css`, Home's `79vh` and the two
  unused ones. Keep the page loader's (`.page-loading`) and the gallery's
  (`.contentcollection`) heights: the loader has nothing inside it, so
  without a height its "Loading..." would have no room, and the gallery's
  loading cover should stay the same size as it. The `.contenthome` class
  stays on Home's element (a test finds it); only its rule goes. Nothing
  on the other pages is pushed down by the page's height (no `margin-top:
  auto` or growing part inside them).
- Screen: on a wide screen, short windows stop scrolling for nothing; a
  short page's footer stays at the bottom (#423). On a phone, a short page
  ends after its content instead of at 80% of the screen; the sky color
  fills the rest, as today.
- Mockup: before and after, Write and My sentences at 1280x600 and 390;
  the Teacher page, Pick a frame and Home at 1280x600. Measured at
  1280x600: My sentences 667 to 600 and the Teacher page 667 to 604 (no
  more scroll for nothing); Write, Pick a frame and Home don't change.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The footer sits at the bottom of a short page on a wide screen (#423) | Look at 1911x943 and 1280x720: My kids, Home, Gallery, Write, My sentences | |
| Long pages scroll as today | Look: About, Gallery at 1280 | |
| Phones: bottom bar fixed and clear of the content | Look at 320 and 390 | |
| The Write page on a phone (bar away, the coach sticky) | Look at 390 | |
| The gallery's "Loading..." hand-over doesn't jump | Look: Gallery while it loads | |
| The page loader shows, the same size, on a lazy page load | Look, and `PageLoading.test.tsx` | |
| MyKids' "Try again" focus moves as today | `MyKids.test.tsx`, and a click on blank space then "Try again" in a browser | |
| The address never gains `#` or `#main` | Press the footer link and the skip link in a browser | |
| Print looks the same | Print preview of Privacy and My sentences | |
| No sideways scroll at 320, 390, 1280, also with WCAG text spacing | Measure `scrollWidth` | |
| The logo is still a way home; the logging-out cover still covers | Tests and a look | |
| Every client test, type check, lint, build | `npm run check` in `client/` | |
| QA Wolf names | None change; the skip link is listed in its PR | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (plan) | 4 / 7 / 2 | Fix 5 keeps the loader's and gallery's heights; fix 3 keeps buttons right; fix 4: no `#main` in the address, `tabIndex` only while skipping, no ring on `main`, placed absolutely; fix 2 test by role, place and every way out; fix 1 test route; four new must-not-change rows. Older: no other `id="main"`, nothing announces log-out today, QA Wolf names unchanged. |
| 1 | B (mockups) | 4 / 4 / 1 | Fix 3 re-shot on the two-button card, 390 added, its "Screen" line now says phones change; fix 4 uses `--paper-white`, `z-index: 100` under the logging-out cover, `:focus`, no transition, hidden in print, `id="main"` listed; fix 5 adds the Teacher page, Pick a frame and Home; a third word choice, "Skip the menu". Older: screenshots use a fallback font (same before and after). |
| Fix 1 | C (medium) | 0 / 3 / 1 | Approved. Test reads `useLocation` once and says the `href` is the real guard; left the shared helper as is. Older: `import React` may be unused (later). |
| Fix 2 | C + a11y | 0 / 2 / 2 | Approved (#427). Plan line now says the status line is in the top bar. Manual screen-reader check listed in the PR. Older: the cover's spinner ignores reduced motion; Tab still reaches buttons under the cover (later fixes). |
| Fix 3 | C + a11y | 0 / 1 / 0 | Approved (#428). Nit (a long Tell wrapped the buttons at 768) fixed with `flex: 1 1 6rem` on the Tell (12rem also wrapped one-button cards on phones). |
| Fix 4 | C + a11y | 0 / 2 / 1 | Approved (#430). Comment moved; the new first Tab stop is called out for QA Wolf. Manual: VoiceOver/NVDA, and iPhone VoiceOver swipe. Older: two pop-ups use `aria-modal` only. |
| Fix 5 | C + a11y | 0 / 1 / 1 | Approved (#431). Nit left: on a phone the logging-out dim ends with a short page. Older: the phone's bottom bar stays clickable while logging out (later fix to the cover). |

## The owner's OKs

- Asked for: 11 December 2026 (Pacific), in chat: "Small fixes first".
- Plan: 12 December 2026 (Pacific), in chat: "Plan OK Skip the menu".
- Mockup and the skip link's words: the same message; the words are "Skip
  the menu".
