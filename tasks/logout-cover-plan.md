# Plan: the logging-out cover, four small fixes (December 2026)

While someone logs out (Log out, a kid's "Let someone else write" or
"Forget me"), the top bar puts a dark cover over the page with a spinner and
"Logging out...". The audits for the small fixes (#426 to #431) found four
problems with it that were there before. The owner chose these next
("Logging-out cover fixes", 12 December 2026). One pull request into
`staging`.

## Size

Normal: it changes what the page does while logging out and how the cover
looks on a phone. Only `client/src/components/NavbarComp.tsx`, its test,
`client/src/theme/paper.css` and the build's keep-list in
`client/vite.config.ts`. No server, reviewer, sign-in code or
workflows, so no security scan.

## Goal

While the cover is up, nothing under it can be pressed or reached with Tab,
the cover fills the whole window on every screen, and its spinner holds
still for people who turn motion down.

How we'll know it worked after merge: on staging, log out at 390px on a
short page (My sentences with no sentences) with a slow network: the cover
reaches the bottom, the bottom bar can't be tapped, and Tab goes nowhere
under the cover. QA Wolf's log-out flows still pass.

## The build keeps the cover's rules

The production build drops every CSS rule whose class isn't written in our
own code (PurgeCSS, `client/vite.config.ts`). The cover's classes are made
by the library at run time, so rules on them would work with `npm start`
and vanish on Netlify. So `/^_loading_overlay_/` and
`/^_loading-overlay-transition/` go in `addedByLibraries`, and every browser
check below runs on the built site (`npm run build` then `vite preview`),
not the dev server.

## The four

### 1. The spinner holds still under reduced motion

- Today: the cover comes from `react-loading-overlay-ts`. Its spinner spins
  forever and its fade takes 0.5s, even with `prefers-reduced-motion:
  reduce` (house rule: every animation stops).
- Change, in `paper.css`, inside `@media (prefers-reduced-motion: reduce)`:
  the spinner's `svg` and `circle` get `animation: none`, the circle keeps
  a still arc (`stroke-dasharray: 89, 200; stroke-dashoffset: -35px`, the spinner's own middle shape,
  so it doesn't shrink to a dot), and the cover's `transition: none`. Every
  rule starts `.paper-shell > ._loading_overlay_overlay`, so it wins over
  the library's one-class rules and only touches the logging-out cover,
  not the pages' own "Loading" covers inside `<main>` (those still spin:
  an older finding, listed for the owner).
- While the cover goes away it stays in place, see-through, for the fade
  (0.5s). With the fade gone (reduced motion) it would block taps for that
  half second with nothing to show for it, so the cover takes
  `pointer-events: none` while it leaves, for everyone. The rule names
  `._loading-overlay-transition-exit-active`: the library's redraw wipes the
  plain `-exit` at once, and `-exit-active` is the one on the cover for the
  rest of the fade (checked by round 2 in jsdom).
- Screen: only with reduced motion: a still arc in place of a spinning one;
  the cover comes and goes without a fade.
- Test: none in jsdom (CSS); checked in a browser with reduced motion
  turned on (the arc's `animation-name` is `none`).

### 2. Tab can't reach what's under the cover

- Today: the cover is a box on top. The page under it is still there for
  the keyboard: Tab reaches the skip link, the logo, the main links, the
  account button and the page's own buttons and links.
- Change: while logging out, the parts under the cover get the `inert`
  attribute (React 19 takes `inert` as a prop): the "Skip the menu" link,
  the logo, the main links (`<nav>`), the account button or "Sign in"
  button, and `<main>`. `inert` also hides them from screen readers and
  stops clicks.
- Not made inert: the hidden `role="status"` line in the `<header>` (it
  must still say "Logging out...", and a live region inside an inert part
  is not read out). That is why `inert` goes on each part and not on the
  whole `<header>` or the cover's box.
- Where the keyboard is: pressing Log out already closes the account menu,
  which takes away the focused button, so the keyboard was already on the
  page's `<body>` (no change; after a failed log-out, Tab starts again
  from the top: an older finding). If logging
  out fails, nothing is inert any more and the "We couldn't log you out"
  alert shows as today.
- The footer: on a wide screen it sits outside the cover's box, so its two
  links ("Show ME", "Privacy") can still be reached today. Making it inert
  would mean moving `loading` up into `App`; not in this change (older,
  listed for the owner). On phones the footer is hidden.
- Test: while the log-out waits, the skip link, logo, main links, account
  button and `<main>` each have `inert`; the status line doesn't; after it
  ends, none do. The same for a kid's "Let someone else write" and "Forget
  me". jsdom shows the attribute but doesn't move focus, so Tab is checked
  in a browser: with a slow log-out, Tab never lands under the cover at 390,
  and at 1280 only reaches the footer (older).

### 3. The phone's bottom bar can't be tapped while logging out

- Today: on a phone the main links are a bar fixed to the window's bottom
  (z-index 20, under the cover's 800). On a short page the cover stops
  where the page stops (fix 4), so the bar sits outside it and can be
  tapped.
- Change: none of its own. Fix 2 makes the links inert, and fix 4 makes the
  cover reach the bar.
- Test: covered by fix 2's test (the `<nav>` is inert); checked in a
  browser at 390 (a tap at the bar's middle lands on the cover).

### 4. The cover fills the window on a short page

- Today: the cover is `position: absolute` over the page's box. On a phone
  that box is only as tall as the page (the footer fix only grows it on
  768 and up), so on a short page the dim ends partway down.
- Change, in `paper.css`, only under 768px (`@media (max-width:
  767.98px)`): `.paper-shell > ._loading_overlay_overlay { position: fixed;
  inset: 0; width: auto; height: auto; }` (the library sets 100% width and
  height, which would win over `inset`'s bottom edge). On a phone the cover now always fills the window, whatever
  the page's height and wherever it is scrolled. On 768 and up nothing
  changes: the page's box already reaches the footer (#423), and a fixed
  cover there would sit over footer links that Tab can still reach.
- Screen: on a phone, on a short page, the dim reaches the bottom of the
  window and covers the bottom bar. Nothing else moves; wide screens don't
  change.
- Test: none in jsdom (layout); checked in a browser at 320 and 390 on a
  short page and a long one (scrolled down), and at 1280 (unchanged).

## What changes

- `client/src/components/NavbarComp.tsx`: `inert={loading}` on five parts;
  `AccountMenu` passes it to its own outer box.
- `client/src/components/NavbarComp.test.tsx`: the inert tests.
- `client/src/theme/paper.css`: the fixed cover on phones, the leaving
  cover's `pointer-events: none`, and the reduced-motion rules, with a
  comment.
- `client/vite.config.ts`: the two class patterns in `addedByLibraries`, and
  `circle` in the kept tags (today it is only kept because the word turns
  up in other files).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| "Logging out..." still read by screen readers, then empty | the status test from #427 still passes; the status line has no `inert` | Yes: the #427 test passes; new tests show the status line is in no inert part |
| Log out, "Let someone else write" and "Forget me" still work, and a failed one still shows its alert | the existing log-out tests pass | Yes: all log-out tests pass (921 of 921) |
| After a failed log-out, everything can be pressed again | test: no `inert` after it fails | Yes: test "gives everything back when logging out fails"; browser: 0 inert parts after the alert |
| Nothing is inert when not logging out | test: none of the five parts has `inert` on a normal page | Yes: the new tests check all five before log-out |
| "Skip the menu" still works | its test from #430 passes | Yes: the #430 test passes |
| The cover's look (dark, white spinner, "Logging out...") without reduced motion | a browser look before and after at 1280 | Yes: browser at 1280 matches the mockup's before; without reduced motion the arc still spins (animation names kept) |
| The pages' own "Loading" covers and pop-ups (sign-in, refresher) are not affected | the existing tests pass; selectors all start `.paper-shell >`; the sign-in pop-up opens above the cover after "Let someone else write" | Yes: all tests pass, every rule starts `.paper-shell >`, the kid's sign-in pop-up test passes |
| The new rules survive the build | `npm run build`, then the built CSS holds each new selector (`.paper-shell>._loading_overlay_overlay`, the spinner `svg` and `circle` rules, `_loading-overlay-transition-exit-active`); browser checks on `vite preview` | Yes: the built CSS holds all of them; every browser check ran on `vite preview` |
| Wide screens: the cover looks and sits as today | a browser look at 1280, before and after | Yes: at 768 and 1280 the cover is `absolute`, top 0 to the footer's top (684), as today |
| Right after the cover goes, a tap works | browser: a press on the bottom bar 100ms after a failed log-out lands on the link | Yes: at 390, 100ms after a failed log-out, with and without reduced motion, the tap lands on Home and goes home |
| The footer stays at the bottom on a wide screen | a browser look at 1280 on a short page | Yes: at 1280 the footer's top is at 684 of 800, as today |
| No sideways scroll | `scrollWidth <= clientWidth` at 320, 390, 768, 1280 with the cover up | Yes: no sideways scroll at 320, 390, 768 and 1280 with the cover up |
| QA Wolf names | none change (no words change). `inert` hides the page from roles only while "Logging out..." shows; the QA Wolf run on the PR checks no flow looks for a button in that moment | No words change; QA Wolf on the PR (#433): 42 of 42 passed |

## Tools

| Job | Tool |
|---|---|
| Understand an unclear ask | `interview-me` (not needed: the ask is the audit's list) |
| Plan | `planning-and-task-breakdown`, written here |
| Audit A: the plan | a fresh agent with the `doubt-driven-development` brief |
| Mockup | a design page: before and after on a phone (a screen changes on phones only) |
| Audit B, and the built screen | `accessibility-auditor` agent |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` by a fresh agent, medium |
| Security | none (no CLAUDE.md path) |
| Check a screen | Playwright on the built site; QA Wolf on the PR (weekend or after 5:30pm PT) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 2 / 7 / 3 | Important: the build would drop the rules (keep-list added, checks on the built site); a fixed cover on wide screens sits over footer links Tab still reaches (fixed only under 768; footer listed as older). Nits taken: `>` selectors so page loaders don't change; `pointer-events: none` while the cover leaves; Tab checked in a browser; a "Forget me" test; `inset: 0`; tools table and mockup; QA Wolf check. Older: focus on body after a failed log-out; the cover's own words heard twice in browse mode; footer links reachable during log-out on wide screens; page loaders still spin under reduced motion |
| 1 | B: plan and mockup | 1 / 2 / 3 | Important: the same `-exit` class problem as A round 2 (confirmed in a browser: the plan's first selector let an invisible cover swallow a tap; `-exit-active` lets it through); already fixed. Nits: the still arc now matches the mockup (`stroke-dashoffset: -35px` too); a real screen reader check of "Logging out..." with the page inert (NVDA and VoiceOver, by the owner, noted in the PR). Older: the spinner's picture has no name for screen readers; "Logging out..." is in the tree twice; a finished log-out is never said out loud. Checked fine: Tab, the live region, contrast (about 8.5:1), reduced motion, the phone cover |
| 2 | A: the fixes | 1 / 4 / 0 | 8 of 9 fixed. Important: `pointer-events: none` named `-exit`, which the library's redraw wipes at once; now names `-exit-active` too. Nits taken: `circle` in the build's kept tags; `width/height: auto` so `inset` decides the fixed cover's size; the build check greps the real selectors; wording matched |
| 1 | C: code review (medium) | 0 / 3 / 0 | Approved. Nits taken: the lone comment before `return` moved onto the parts it explains; the one-frame `-exit` selector dropped. Nit left: jsdom tests can't show Tab or presses blocked; that rests on the browser checks here |
| 1 | C: accessibility, built site | 0 / 0 / 4 | Passed: Tab and Shift+Tab stay on the page at 390 (also 320 and 640x400) for Log out and both kid choices; the status line stays in the tree; after a failure or a success the leaving cover blocks no press; still arc; contrast 8.5:1 and up; no new small targets; no sideways scroll. Older: on 768 and up (and a phone turned sideways) Tab reaches the footer's "Show ME"; that link is 20px tall; "Logging out..." twice in the tree; focus on body after a failed log-out |

## The owner's OKs

- Asked for: 12 December 2026 (Pacific), in chat: "Logging-out cover fixes".
- Plan: 12 December 2026 (Pacific), in chat: "Plan OK build it".
- Mockup: the same message (one option: before and after, https://claude.ai/artifact/DWSwHkCApwxiCTHA5SZJph).

## Check (built site, `vite preview`, 13 December 2026)

- 320 and 390, short page: the cover is 0 to 780 of 780; the bottom bar's
  middle hits the cover; 6 presses of Tab stay on the page's body.
- 390, Gallery scrolled 1500px down: the cover is 0 to 780 of the window.
- 768 and 1280: the cover is `absolute`, as today; Tab reaches only the
  footer's "Show ME" link (older, listed).
- Reduced motion: the arc's `animation-name` is `none` on the svg and the
  circle, `stroke-dasharray` 89 200, no fade. Motion on: still spins.
