# Plan: Films titles break with a hyphen, and Today's "Start showing" back on top

(Also Write's "sent" view, found in Audit A: same cause.)

Two older items left by the big-text work (`tasks/large-text-tab-plan.md`,
"Older, for the owner"). Two pull requests, one for each.

## Size

Each is Normal: CSS only, in `client/src/theme/paper.css`, and a screen
changes. Nothing on the server, the reviewer, sign-in or workflows, so no
security scan.

## PR 1: Today's "Next Tell" card (and Write's sent card) back in order on a phone

### What's wrong today (measured on staging, 14 December)

Built staging, Chromium, a student with three sentences. On a phone (under
576px wide), the "Your next Tell" card, with its "Start showing" button, is
drawn **last**, under My sentences and Films. But it's first in the page's
code, so:

- Tab goes top bar, then "Start showing" (drawn at the bottom, 1012px down
  at 390px wide), then back up to "See all my sentences", and down again.
- The main button a student needs is off the first screen. Today's own code
  says the button should "stay on a phone's first screen".

Why: a rule meant for the Welcome page, `.paper-stack { order: 2 }` in the
phone-only block for Welcome, isn't limited to Welcome. Today's card is a
`.paper-stack` in a column, so it moves to the end.

The same rule moves Write's "sent" view (after Ask Scribbles): its card
with the sentence is drawn under "Back home" and "My sentences" on a phone,
but above them in the code and on a wide screen. Measured at 390px: the
buttons at 295px, the card at 443px. About and Write's form use
`.paper-stack` too, but there it's already last, so nothing moves.

### What changes

- That rule becomes `.paper-welcome .paper-stack { order: 2; }`, so it only
  acts on Welcome.
- "All done" Today on a phone: Scribbles hangs 40px below the card, which
  was empty space while the card was last. Moved up, his box would overlap
  the "My sentences" heading (Audits A and B). On a phone his drop becomes
  18px (`bottom: -18px`), which keeps him clear at 320 and 390px, 100% and
  200% (measured: his box ends 4 to 12px above the heading). The rule goes
  after the base `bottom: -40px` rule in paper.css, in its own phone block
  (the same weight, so an earlier spot would lose).

On a phone Today then reads: Hi, the Next Tell card with "Start showing",
My sentences, Films. Write's sent view reads: Scribbles is checking, the
card, then "Back home" and "My sentences". Each is the order of the code,
of Tab, of a screen reader, and of a wide screen.

### Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Welcome on a phone: the example card, then the buttons, then the dots (the order the rule is for) | Full-page shots of Welcome at 320, 390 and 575px, before and after: pixels the same | |
| Write's form and About on a phone | Full-page shots at 390px, before and after: pixels the same | |
| Write's sent view: only the card and the buttons swap | Shots at 320 and 390px, 100% and 200%, before and after | |
| The fix works | Tab stops at 320 and 390px, 100% and 200%: "Start showing" right after the top bar, and drawn near the top | |
| Today at 576px and up | Full-page shots at 576, 768 and 1280px: pixels the same | |
| Today's Tab stops at 768 and 1280px | The same list before and after | |
| "All done" Today (no next Tell) | Shots at 320, 390 and 575px, 100% and 200%: the card first, Scribbles' box clear of "My sentences"; from 576px up, pixels the same | |
| Scribbles' corner on Today's card (phone) | A look: he sits on the card's picture, not on My sentences | |
| No sideways scroll at 320px, 100% to 200% text | The width check from the big-text PR | |
| Today and Write from 576px up (the rule is phone-only) | Shots at 600px, before and after: pixels the same | |
| QA Wolf names ("Start showing", "My sentences", "Back home", headings) | Not renamed; QA Wolf run on the PR, with the `qa-wolf` label added only outside quiet hours (weekdays 8:30am to 5:30pm PT), and no push while it's on | |

### Check (PR 1, 14 December)

Built staging and PR 1, Chromium, reduced motion on (Scribbles' idle
animation makes two shots of the same page differ otherwise; a control of
staging against itself came out the same).

- Pixels the same as staging: Welcome at 320, 390, 575px; Write's form and
  About at 390px; Today at 576, 600, 768, 1280px; "All done" Today at 600
  and 768px; Write's sent view at 600 and 768px.
- Tab at 768 and 1280px: the same stops as staging.
- The fix, at 320 and 390px, 100% and 200%: Tab goes Skip, Show ME, the
  account button, then "Start showing" (494px down at 390/100%, was 1012px),
  then My sentences. Write's sent view: Scribbles is checking, the card,
  then "Back home". No page wider than the window.
- "All done" Scribbles: 12px clear of "My sentences" at 100%, 4px at 200%,
  at 320, 390 and 575px.
- Tests: 1004 pass, two new (`bigText.test.ts`).

## PR 2: Films titles break with a hyphen

### What's wrong today

On the Films page at 320px with text at 150% and up (and 360px at 200%),
"Personification" and "Onomatopoeia" (and at 200% "Hyperbole" and
"Alliteration") don't fit in their card. They break mid-word with no
hyphen: "Personific / ation". Since the big-text PR they no longer run off
the screen; this is about reading.

### Options (mockup: the Films sheet below)

- **A, hyphen (recommended):** `hyphens: auto` on the card titles (the page
  is `lang="en"`), with `-webkit-hyphens: auto` for older iPads (there's no
  autoprefixer). Phone browsers break as "Personifi- / cation", at full
  size. No `hyphenate-limit-chars`: Audit A found it would stop
  "Hyperbole" (9 letters) from breaking, and every title but "How Show ME
  works" is one long word. This test browser has no hyphen dictionary, so the mockup fakes it with
  soft hyphens; a real check needs a phone (or BrowserStack).
- **B, size cap:** like the big headings, cap the title's size so it stays
  on one line. It works, but at 200% the title ends up smaller than the
  words under it (29px against 32px), and it stops growing at 120%, which
  goes against the 200% text rule (WCAG 1.4.4). Not recommended.

### Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Titles at normal text size: one line, no hyphen | Shots of Films at 320, 390, 768, 1280px: pixels the same here; this browser can't hyphenate, so also a look on a real phone (or BrowserStack) at 100% and 200%, at 320 and 390px | |
| The soft hyphens used for the mockup | Never in `films.ts` or `Films.tsx` (the diff is CSS only) | |
| A title that doesn't fit still never runs off its card | `overflow-wrap: anywhere` stays as the fallback; the width check at 320px, 100% to 200% | |
| The film's name read out by a screen reader | The heading's text doesn't change (CSS only) | |
| The welcome film's title "How Show ME works" | A look at 320px, 200%: no hyphen added to short words | |
| QA Wolf names on Films | Not renamed | |

## Mockup

Real staging pages with the change added, in the scratchpad (not
committed): the Today sheet and the Write sent sheet (390px at 100%,
320px at 200%, each before and after) and the Films sheet (320px at 200%:
now, A, B).

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C, PR 1 (code review) | 0 / 2 / 0 | Nits: the order test passed with the base Scribbles rule deleted, fixed (it now checks `bottom: -40px` too); the "no order on .paper-stack" test only checks that exact selector, for the owner. |
| 1 | C, PR 1 (accessibility auditor) | 0 / 1 / 3 | The fix works at 320, 390, 575px, 100% and 200%: Tab, the code and what's seen agree; targets, rings, the bar, reduced motion fine. Nit: on "All done" Today, Scribbles now covers 50x44px of the corner of "See the gallery" and its focus ring (was 50x22); the words and the button still work, for the owner. Older: Welcome's Tell/Show switch comes after "Watch how it works" in Tab (kept on purpose); Welcome at 320/200%, the wrapped header's Tab order; Write's sent heading and "Come back later" cut at 390px too. |
| 1 | C, PR 2 (code review and accessibility look) | 0 / 2 / 0 | Nits: no test that `index.html` keeps `lang="en"`, for the owner; Safari's choice between a hyphen and `overflow-wrap: anywhere` can't be seen here, so the real-phone check (the split may differ: "Person- / ification" is fine). |
| 2 | A and B fixes (fresh agent) | 0 / 2 / 0 | Both important fixed (Write's sent view listed and shot; `hyphenate-limit-chars` dropped); Scribbles' 18px drop leaves 4 to 12px clear at 320, 390, 575px. Nits: say where the -18px rule goes (after the base rule), added; check "All done" at 575px too, added. |
| 1 | B (the mockup, accessibility auditor) | 0 / 3 / 3 | Recommends Films A (B fails WCAG 1.4.4: the title stops at 120%). Today after the fix: what's seen, Tab and the code match at 320/390, 100 to 200%; targets, focus rings, bottom bar clear. Nits: "All done" Scribbles' box overlaps "My sentences" (fixed: an 18px drop on a phone); check hyphens on a real iPhone and Android with VoiceOver and TalkBack, added; ship CSS only, never soft hyphens, in the list. Older: "Watch the film" label cut at 320/200%; Today's Next Tell card has no heading for screen-reader jumps; at 320/200% the focused "Skip the menu" covers the account button. |
| 1 | A (the plan) | 2 / 5 / 2 | Important: Write's sent view moves too (added to PR 1, with shots); `hyphenate-limit-chars: 10 4 4` would stop "Hyperbole" breaking (dropped). Nits: add `-webkit-hyphens`, done; check hyphens on a real phone at 100% too, added; Tab stops at 320/390 as the fix's proof, added; QA Wolf quiet hours in the list, added; "All done" Scribbles sits 2px above "See all" on a phone (same as 576 to 767px today), for the owner. Older: "All done" Scribbles over the end of "See the gallery"; Films' "Watch the film" button's first line is cut at 320px, 200%. |

## Older, for the owner

- "All done" Today at 320px with 200% text: "sentence!" in "You showed
  every sentence!" reaches the card's right edge (the same on staging).
- Write's sent view at 320 and 390px with 200% text: "Scribbles is
  checking!" and "Come back later! ..." run off the right edge (seen while
  shooting the mockup, and Audit C).
- Welcome on a phone: Tab goes from "Watch how it works" back up to the
  Tell/Show switch and Pause; at 320px, 200%, the wrapped header's Tab order
  jumps up too (Audit C).
- Films at 320px, 200%: the top of "Watch the" in "Watch the film · 34
  seconds" is cut off (Audit A).
- "All done" Today: Scribbles stands over the right end of "See the
  gallery" (Audits A and B).
- Today's "Your next Tell" card has no heading, so a screen reader jumping
  by headings skips from "Hi Maya!" to "My sentences" (Audit B).
- At 320px with 200% text, the focused "Skip the menu" link covers the
  account button (Audit B).

## The owner's OKs

- Asked to plan: "Plan the films title breaks and Start showing Tab order",
  14 December, in the chat.
- Plan and mockup: "Plan OK use A", 14 December, in the chat. Today and
  Write as planned; Films option A (hyphen).
