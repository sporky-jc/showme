# Plan: the phone's bottom bar fits its words

## Size

Normal, because it changes how a screen looks and the bar's links are names
QA Wolf flows use (the names themselves don't change).

## Goal

On phones (under 768px wide), every word in the bottom bar fits inside its
button, at any text size the phone is set to, for kids, teachers, grown-ups
and visitors. Nothing on the page hides behind the bar.

How we'll know it worked after merge: on staging at 320 and 360px, with text
at 100% and 200%, and at 188px wide (page zoom), no bar label runs past its
button (a browser check), and the QA Wolf flows that use the bar still pass.

## What's wrong today (measured on staging, 12 December)

- "My sentences" runs out of its button from 150% text at 320 to 390px, and
  from 175% at 430px. At 200% "Gallery" does too at 360px.
- A teacher's bar has four links. At 360px it overflows even at normal
  text size ("My sentences" needs 85px, gets 78px). From 175% text, "Home"
  and "Gallery" overflow too.
- The page leaves 84px under its last line for the bar, but at 200% text the
  bar is 92px tall, so the last 8px hide behind it.
- Breaking words anywhere ("Hom e", "Galle ry") was tried and looks wrong,
  so it is not an option.

## What changes (option A, the recommendation; the owner picks from the mockup)

- `client/src/theme/paper.css`, phone rules only (under 768px):
  - The bar lays its buttons in a row that can wrap (`display: flex;
    flex-wrap: wrap`, each item `flex: 1 1 0; min-width: min-content`).
    A button is never narrower than its longest word, so when the words
    don't fit in one row the bar goes to two rows. At normal text size it
    stays one row. The side padding moves to a `--paper-bar-pad` value
    that the Teacher link's wrapper (`.paper-nav__badged`) also takes,
    with the Teacher link pulled back out by the same amount
    (`.paper-nav__badged a { margin-inline: calc(-1 * var(--paper-bar-pad)) }`),
    so all four of a teacher's links come out the same width (the links
    themselves measured: 71 to 72px at 320, 82px at 360; at 400 "My
    sentences" is 91px, its longest word, and the rest 87px). Rows get a 14px gap, so the Teacher badge on a second
    row doesn't cover the button above it.
  - A teacher's four-link bar uses the narrow-phone size (0.82rem text,
    2px side padding) up to 399px wide, not only under 360px. NavbarComp
    adds a `paper-nav__links--four` class when there are four links
    (like its `--away` class), so no `:has()` is needed.
  - The page's room under its last line follows the bar's real height:
    `padding-bottom: calc(var(--paper-bar-h, calc(72px + env(safe-area-inset-bottom))) + 12px)`.
    The measured height already holds the iPhone home-bar gap, so it is
    not added twice.
  - Whatever you Tab to scrolls clear of the bar, on every page:
    `html { scroll-padding-bottom: calc(var(--paper-bar-h, ...) + 12px) }`
    under 768px. This replaces the privacy page's own fixed 96px, and
    the 96px `scroll-margin-bottom` on the review page's owner box and
    Save and on the My kids buttons is removed: the page-wide padding
    covers them. With no bar at the screen's foot (the Write page, or a
    tall bar at the page's end) the scroll padding is 0.
    (Today two buttons on My sentences already hide behind the bar at
    320x568; tried: 0 hidden with this rule, at 100% and 200% text.)
  - **A bar too tall for the screen sits at the end of the page.** When
    the bar is taller than a third of the window (a phone on its side
    with big text, or a page zoomed to about 190px wide), it is no longer
    fixed: it sits under the page's last line (`position: absolute; bottom: 0`
    inside `.paper-shell`, which is already positioned) and scrolls with
    the page. Checked:
    568x320 teacher at 200% (bar 152px, 47%) and 188x333 student (132px,
    40%) both land at the end of the page, whole.
- `client/src/components/NavbarComp.tsx`: a `ResizeObserver` on the bar,
  plus the window's resize, measures the bar's whole box
  (`getBoundingClientRect().height`, padding and home-bar gap included).
  While the bar is fixed at the bottom (under 768px, not on the Write
  page) it sets `--paper-bar-h` on `<html>`, and the `paper-nav__links--tall`
  class when the height is over a third of the window. The window height
  it compares with is the tallest seen at this width, so the iPhone's
  toolbar showing and hiding while scrolling can't flip the bar back and
  forth. Otherwise, and on
  unmount, it clears both. No observer where the browser has none (the
  fallback stays today's 72px plus the gap).
- Option B, if the owner picks it instead: the bar's words stop growing
  past their normal size (`font-size: min(0.95rem, 15.2px)`). One row,
  no JavaScript. But it only stops the root text size from growing them:
  when a phone zooms the whole page (iPhone Safari's aA, Chrome's zoom),
  the page gets narrower instead, and at 188px wide "My sentences" and
  "Gallery" still run out of their buttons. Kids who set big text also
  get small words in the bar. It also needs the same cap in the
  under-360px rule, or kids' bars there still overflow. So B does not
  fix the bug everywhere.
- Test first: `NavbarComp.test.tsx` checks, with a fake `ResizeObserver`
  and a phone-width window, that the bar's height is written to
  `--paper-bar-h`, the `--tall` class is added over a third of the
  window, the `--four` class is on a teacher's bar only, and all are
  cleared on unmount. Layout is checked in a browser, since jsdom has
  none.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The links' names: Home, My sentences, Gallery, Teacher, My kids, About | existing NavbarComp tests; the PR says no names change | ✓ all 64 NavbarComp tests pass; no name changed in the diff |
| At normal text size, the bar is one row and looks the same for kids, grown-ups and visitors at 320, 360, 390 and 430px; a teacher's is one row with four equal buttons (smaller text from 360 to 399px is the one change) | screenshots before and after, compared; button widths measured | ✓ 72px tall at 320/360/390/430 for every role, before and after; bar crops compared by eye. Teacher buttons equal: 71–72 at 320, 82 at 360, 89 at 390, 96 at 430 |
| Nothing on the page hides behind the bar: its last line, and whatever you Tab to on Today, My sentences, Gallery, the privacy page, the review page and My kids | browser at 320x568 and 390, 100% and 200%, and on an iPhone-sized window with a 34px home-bar gap | ✓ Tab at 320x568 and 568x320, 100% and 200%: 0 hidden on Today, My sentences, Gallery, privacy, review (/admin), My kids, About. Focus from code with the control just under the bar: 0 hidden (0 padding control: all hidden). 34px gap stand-in at 390: 0 hidden |
| A bar too tall for the screen doesn't cover it | browser at 568x320 (on its side) and 188x333 and 160x300 (page zoom): the bar sits at the end of the page | ✓ tall at 568x320 (teacher 200%), 188x333 and 160x300: the bar ends exactly at the page's end (0px) every time |
| Wide screens (768px and up) unchanged | screenshots at 768 and 1280 before and after | ✓ header pixels identical at 768 and 1280, every role |
| The Write page has no bar and no room for one | browser at 390: bar hidden, page bottom padding 0 | ✓ bar away, page padding 0, no --paper-bar-h |
| The Teacher badge sits on the link's corner, doesn't cover another button, and is still heard as the link's description | existing tests; browser look at 320 and 390, one and two rows | ✓ badge clear of other buttons at 320, 360, 390, 568x320; existing badge tests pass |
| Every bar button is at least 44px each way, and the page you're on keeps its ink outline | browser at 320 and 390, 100% and 200% | ✓ smallest 50px tall, 71px wide; ink outline on the current page |
| Focus rings in the bar are whole | browser: Tab to each link at 320 | ✓ each link at 320, 100% and 200%: ring inside the screen and the bar |
| The phone's home-bar gap (`safe-area-inset-bottom`) is kept | the rule is still in the built CSS | ✓ still in the padding and in the fallback; the bar's whole box is watched, so the gap is counted (found in the check, test added) |
| Nothing new moves under reduced motion | no animation or transition added (diff) | ✓ no animation or transition in the diff |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 5 / 4 / 1 | Important, all fixed in the plan: the home-bar gap was counted twice (now the measured height alone, whole box); three 96px scroll margins would let a focused button hide behind a two-row bar (now use the bar's height); no limit on the bar's height (now it sits at the end of the page when over a third of the window, tried at 568x320 and 188x333); a teacher's four buttons came out unequal (now one shared padding, measured 71 to 72px at 320); option B was described as one row always, but page zoom still overflows it (now said). Nits taken: a row gap (10px, later 14px) so the badge doesn't cover the button above; a `--four` class instead of `:has()`; the height is written only while the bar is fixed. Nit left for the owner: a lone last button on a second row is full width. Older: the 96px scroll margins already miss the iPhone home-bar gap today (fixed by the same change) |
| 2 | A: the fixes | 0 / 3 / 0 | Fixed: 1, 2, 3, 5. Partly: 4, the equal teacher links needed the Teacher link's negative margin written into the plan (now there; the links themselves measured). No fix breaks the list. Nits taken: the window height used for the one-third test is the tallest seen at that width (the iPhone toolbar can't flip the bar); which box the bar sits in is named (`.paper-shell`). Nit left: while the bar sits at the end of the page, the scroll margins still leave room for it (harmless) |
| 1 | B: the two options | A: 2 / 2 / 0; B: 2 / 1 / 0; older 3 | Picks A. A important, both fixed: a two-row bar hid 7 of 22 Tab stops on the Gallery at 320x568, 200% text (now one page-wide `scroll-padding-bottom` from the bar's height: 0 hidden, tried); the Teacher badge on a second row covered the ring above (the 10px row gap from Audit A). A nits: the home-bar gap counted twice (fixed in Audit A); a lone last button is full width (left for the owner). B important: it needs the cap in the under-360px rule too, and page zoom still overflows it (both now said in the plan). Older: today two buttons on My sentences already hide behind the bar at 320x568 (fixed by the same rule); the focus ring on the current page's button barely shows over its ink outline; today's teacher bar runs off the screen at 200% text |
| 1 | C: code review and accessibility | review 2 / 6 / 0; accessibility 0 / 3 / 3 | Review important, both fixed and tried in the browser: the Write page kept 84px of scroll room with no bar (now 0); a tall bar at the page's end still kept its height as scroll room (now 0; the page's bottom padding keeps it). Nits taken: a comment back on its own test block; a note on why the window's tallest height is kept; the wide-screen test also checks the bar is never tall. Nits left: one frame of the 72px guess before the first measure; a tall bar on a short page sits under the content, not at the screen's foot. Accessibility nits taken: after turning the phone, a focused bar link at the page's end is scrolled into sight (centered, tried: 184 to 234 of 320); the row gap is 14px so the badge clears the ring above (ring 497, badge 498). Nit left: Tab past a tall bar jumps to the page's end and back (it is where the owner's pick puts it). Older: the current page's ring barely shows over its outline; the page scrolls sideways at 320 with 200% text (Today, Gallery, header); the first and last links' rings poke past the bar's round corners |

## The owner's OKs

- Asked for: 12 December 2026 (Pacific), in chat: "Fix bottom bar".
- Plan: 12 December 2026 (Pacific), in chat: "Plan OK build A".
- Mockup: the same message, option A (https://claude.ai/artifact/T84JRoNX79sfBhkDHxKK32). The lone full-width last button is accepted as is.
