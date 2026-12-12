# Plan: the footer sits at the bottom of the window

## Size

Normal, because it changes the layout of every page (CSS and one class
name). Nothing on the server, no names QA Wolf flows use.

## Goal

On a short page on a big screen, the footer (the green hills, the copyright
and Privacy link) sits at the bottom of the window, not in the middle of it
with an empty band below. The owner saw this on My kids on staging
(11 December 2026).

How we'll know it worked after merge: a look at My kids on staging on a big
screen; QA Wolf's staging run stays green.

## What is there today

- The page is `#root` holding two boxes: the top bar and page (inside the
  logging-out overlay's wrapper, in `NavbarComp.tsx`), then the footer
  (`Footer.tsx`).
- `client/public/styles.css` already makes `body` a column
  (`display: flex`, `min-height: 100%`), but it does nothing: `html` has no
  height, so `body` is only as tall as the page.
- Five pages patch it with their own height: `min-height: 80vh` on Write,
  My sentences, the Teacher page and `.paper-frame`, and `79vh` on Home
  (`.contenthome`). My kids, About, Gallery and Privacy have none.
- On phones (below 768px) this footer is hidden; the bottom bar is fixed.

## What changes

- `client/src/theme/paper.css`, only on screens 768px and wider (where the
  footer shows; phones and print don't change): `body` is at least the
  window's height (`100vh`, then `100dvh` where the browser knows it),
  `#root` grows to fill it and stacks its two boxes in a column, and the
  top bar and page box grows (`flex: 1 0 auto`, nothing else: no
  `overflow` or `position`, which the overlay and Write's sticky coach
  need left alone), so the footer lands at the bottom.
- `client/src/components/NavbarComp.tsx`: the overlay's wrapper gets a class
  name of ours (`paper-shell`), so the CSS can find it. The overlay's own
  generated class names are not used.
- A test that the wrapper carries `paper-shell`.
- The five `vh` rules stay as they are (ponytail: build what was asked).
  Removing them is the smaller follow-up, once this is in.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A long page scrolls as today, with the footer after the content | Look: About at 1280 and 1920 wide | yes |
| Phones: footer hidden, bottom bar fixed and clear of the content | Look: My kids and Write at 320 and 390 wide | yes |
| The Write page on a phone with the keyboard (bar away, no footer) | Look: Write at 390 wide | yes |
| The logging-out overlay still covers the page while it works | Test (NavbarComp) and a look | yes (the accessibility audit logged out with a slow answer: the cover grows with the page) |
| The film player's full screen (`html.paper-film-open`) | Look: a film opened on About | not looked; the code audit read it: it only sets the page's overflow, which this change doesn't touch |
| No sideways scroll at any width | Look: `scrollWidth` equals the window width at 320, 390, 1280, 1920 | yes |
| The footer's bottom is the window's bottom on short pages | Look at 1911x943 and 1280x720: My kids, Home, Gallery, Privacy | yes |
| The 768px edge (tablet: footer shown, no bottom bar) | Look at 768 and 767 wide | yes |
| Write and My sentences at 1280x720 scroll no more than today | Compare page height before and after | yes |
| About's top and bottom spacing | Before and after screenshots | yes |
| The sign-in pop-up | One look | yes |
| The logging-out spinner on a short page | One look | yes |
| Printing Privacy: no blank second sheet | Print preview (PDF) before and after | yes |
| Every client test, type check and lint | `npm run check` in `client/` | yes |
| QA Wolf names | No headings, buttons or labels change | yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (the plan) | 0 / 9 / 3. Nits: `body` is already a column with a rule that does nothing; Home has its own `79vh`; the rule is no use on phones and risks scroll on old iPhones and the keyboard; print could add a blank sheet; the wrapper class must set only flex values (the overlay and Write's sticky coach); the overlay is fine; the class test proves nothing about layout; checks missing (768px edge, print, sign-in pop-up, spinner, short desktop height); margins may stop collapsing. Older: the vh rules already make short desktop windows scroll; the logging-out cover leaves the footer's link clickable; the footer's Show ME link is `href="#"`. | All nits taken: facts fixed, the rule only on screens 768px and wider, flex values only, the checks added. Older: left; the `href="#"` link is noted for a later small fix. |
| 1 | B (mockups A, B, C) | 6 / 3 / 3, A picked. A: target a class of ours, not the overlay's first child (already planned); the `80vh` rules make short desktop windows scroll (older). B: content jumps as a page grows, a big gap under the top bar, and it moves phones too. C: a dark band on phones, 30% solid green, green ink in print, a green flash on Safari's bounce. Nits: `100dvh` can jump on a tablet's scroll; C's green isn't a token. Older: no skip link; the vh rules. | My pick is A too. The `vh` rules stay (older, and they also shape the phone layout); their removal is the follow-up. |
| 1 | C (the code, medium) | 0 / 3 / 1. Approved. Nits: the test guards the class, not the layout (the Playwright numbers are the proof); a smaller way exists (`.site-footer` already has `margin-top: auto`, so `#root` alone would do, but then the logging-out cover wouldn't reach the empty space); `100dvh` may shift a little on a tablet's scroll. Older: the `vh` patches now overlap this rule. | Noted in the pull request; nothing changed. The `vh` patches are the follow-up. |
| 1 | C (accessibility) | 0 / 2 / 3. Every check passes before and after: short windows, 200% and 400% zoom, the 767/768 edge, Tab order and rings, landmarks, the sign-in pop-up, text spacing, reduced motion. Nits: `100dvh` on a tablet is for a hand check; the test checks the class. Older: the logging-out cover leaves the footer clickable and "Logging out..." isn't announced; My sentences scrolls sideways at 320px with wide text spacing; no skip link. | Nothing changed. The older ones are for later small fixes. |

## The owner's OKs

- Asked for: 11 December 2026 (Pacific), in chat: "Fix the footer".
- Plan: 11 December 2026 (Pacific), in chat: "Plan OK build A".
- Mockup: the same message: A (hills at the bottom, page at the top).
