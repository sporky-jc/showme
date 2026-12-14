# Plan: big text on a narrow phone, and the phone's Tab order

Two older items, set aside in batches 2 to 4 for their own plan. Two pull
requests, one for each.

## Size

Each is Normal. PR 1 changes how pages look with big text, in CSS only. PR 2
changes the order the keyboard and screen readers move through on a phone,
in `NavbarComp` and `usePhoneBar`. Neither touches the server, the reviewer,
sign-in on the server or workflows, so no security scan.

## Goal

- **PR 1:** with the phone's text at 150% to 200%, no page scrolls sideways
  at 320px, and nothing changes at normal text size.
- **PR 2:** on a phone, Tab (and a screen reader's swipe) goes top bar, then
  the page, then the bottom bar, in the order they're seen.

How we'll know it worked after merge: on staging, the same browser checks
as below (320px, 100% to 200% text: page width; 390px: the Tab stops in
order), and the QA Wolf flows still pass.

## PR 1: big text at 320px

### What's wrong today (measured on staging, 13 December)

Built staging, Chromium, a 320x640 window, text at 100%, 150%, 175% and 200%
(the page's root text size, like a phone's text-size setting). At 100%
nothing runs off. At 200%:

| Page | How wide it gets | What runs off, and why |
|---|---|---|
| About | 418px | The title "Write sentences that paint pictures." is 77px text; "sentences" alone is 398px wide |
| Films | 420px | The list's one column is `1fr`, which can't get narrower than its widest word, so every card is 400px |
| Today | 348px | "See all my sentences" (its row doesn't wrap); "Watch a film" (it never shrinks); the tilted "Your next Tell" card's pink shadow pokes 3px past the edge |
| My sentences | 389px | The heading "My sentences" (61px text; "sentences" is 315px); a card's "Sentence 3" label (its row doesn't wrap); the Edit and Pick a frame buttons (their box never shrinks, so they never go to a new line) |
| Gallery | 339px | The Shuffle / Newest toggle (its row doesn't wrap) |
| Teacher's review page | 328px | "We couldn't load the sentences..." (the message box can't be narrower than its widest word) |
| My kids (family sign-up, off in production) | 479px | The family code never wraps |

At 150%: the Films cards (329px). At 175%: About (368px), Films (375px), My
sentences (350px). At 360px wide with 200%, the same pages run off. The
header, the bottom bar, Write, the sign-in pop-up and the privacy page fit
at every size.

(Batch 2 also listed the header's logo and account button, and the stamp's
words: both fit now.)

### What changes

All in `client/src/theme/paper.css`. Each rule only acts when something
doesn't fit, so at normal text size nothing moves.

- Films: the list's columns become `minmax(0, 1fr)` (one column on a phone,
  two from 768px, as today), and a card's title and words can break a word
  that's longer than the line.
- Today: the "My sentences" row (heading and "See all my sentences") wraps.
  The films row wraps, with its words allowed to get as narrow as 5rem
  before "Watch a film" goes under them. The page's box clips sideways
  (`overflow-x: clip` on `.contenthome`), so the tilted card's shadow can't
  widen the page.
- My sentences: a card's top row (its status and "Sentence 3") wraps, its
  status shrinking to 5rem first. The Edit / Pick a frame box can shrink to
  the card's width, so its buttons go on two lines.
- Gallery: the Shuffle / Newest toggle wraps.
- The review page's message (`.page-message`): it can shrink, and break a
  word longer than the line.
- My kids: the family code can wrap between its groups of letters (never
  inside a group). Measured with a real-shaped code ("QWER TYUP"): 340, 392
  and 444px wide today at 150, 175 and 200%; 320px at every size with the
  change, and the same boxes at normal size.
- Today's box (`.contenthome`) also holds the Welcome page; Welcome was
  checked and looks the same at normal text.
- Welcome: the Tell / Show toggle (the same toggle as the Gallery's) and,
  with reduced motion, Pause: with big text Pause goes under the toggle
  (today Pause runs past its row, and the toggle squeezes onto two lines).
- "Nothing moves at normal text" holds from 320px wide up. Narrower (280
  to 300px), Today's films row and My sentences' Edit / Pick a frame now
  wrap where they used to squeeze or poke out 4px.
- **The big headings (the owner picks one, see the mockup):**
  - **A. Long words break.** The headings keep growing with the text, and a
    word too long for the line breaks onto the next ("senten / ces").
  - **B. Big headings grow less (my pick).** The About title and "My
    sentences" are already big. With big text on a narrow phone they stop at
    `0.5rem + 11vw` (51px at 320px with 200% text; the About title is 38px
    at normal text), so every word fits whole. At normal text they're the
    same size as today on any window 276px or wider. A word that still
    doesn't fit breaks, as in A, as a safety net (B ships A's rule too;
    checked together: 320 wide at 150, 175 and 200%).
  - B's catch: a heading that stops growing doesn't fully follow the
    phone's text size (WCAG 1.4.4 wants text to reach 200%). At 320px the
    About title reaches about 134% of its normal size, at 390px about 155%.
    It's still far bigger than the body text, which grows to 200%. If that
    matters more than whole words, pick A. Audit B: not an AA failure (1.4.10
    is measured at normal text, and pinch zoom works), but near F94 (text
    sized by the window); the PR says so.

Tried as a stand-in (the rules added to the built page): with either A or
B, nothing runs off at 320px with 150%, 175% or 200% text on any page above,
and at 100% every element's box is the same as before at 320, 390, 768 and
1280 (the two boxes that do change, an invisible status line and a words
box with no background, give the same pixels: full-page screenshots
compared).

### Tests

- A test in `client/src/theme/` that reads `paper.css` and checks each new
  rule is there (as the contrast test reads the tokens). jsdom has no
  layout, so the real check is the browser one.
- The browser check below, in a script kept in the PR's notes.

## PR 2: the phone's Tab order

### What's wrong today (measured on staging, 13 December)

On a phone (under 768px) the main links are the bar fixed to the screen's
foot, but in the page's code they're inside the top bar. So at 390x844,
Tab goes:

1. Skip the menu (top)
2. the Show ME logo (top)
3. **Home, My sentences, Gallery: the bottom bar**
4. the account button (top again)
5. the page, top to bottom
6. then out of the page (the footer is hidden on a phone)

A screen reader's swipe goes the same way: the bottom bar is read before the
account button and the page. A visitor on About is the same (Home, Gallery,
About, then Sign in).

### What changes (the owner picks one, see the mockup)

- **A. The bottom bar comes after the page (my pick).** On a phone, the
  `<nav>` is drawn right after `</main>`, still inside the page's shell and
  still `inert` while logging out, so Tab and a screen reader go
  Skip the menu, logo, account (or Sign in), the page, then the bar. On a
  wide screen it stays in the top bar, where it's seen, exactly as today.
  - `NavbarComp` asks a media query (`max-width: 767.98px`, the bar's own
    edge, already in `usePhoneBar`) where to draw the nav. It reads it before
    the first draw, so a phone never draws the nav in the top bar first, and
    redraws when it changes (a phone turned, a window resized; one frame out
    of step is fine). Where there's no `matchMedia` or no
    `addEventListener` on it (jsdom, the test stub in
    `NavbarComp.test.tsx`), it keeps today's place. There's only ever one
    nav in the page, so tests and QA Wolf find each link once, by the same
    name.
  - `usePhoneBar` watches whichever nav is drawn: today it only looks once,
    at the start.
  - If a bar link had the keyboard when the nav moves (a window resized
    across 768px), the same link in its new place gets it back.
  - #451's rule that sends the keyboard to Sign in when it's lost counts the
    nav as part of the bar wherever it's drawn (today it checks "inside the
    header").
  - The bar looks the same and stays fixed at the foot. A bar too tall for
    the screen already sits at the end of the page; now that's also its
    place in the code.
  - The privacy page prints with no menus: its print rule hides
    `.paper-nav`, and the moved nav is no longer inside it, so the rule
    names `.paper-nav__links` too.
  - "Skip the menu" stays, and still goes to the page. On a phone it now
    skips the logo and account button only, so its words are a little off
    there. It's a name QA Wolf uses, so it stays unless the owner says.
  - QA Wolf: four flows work at phone size ("Visitor uses phone navigation
    and sign-in dialog", "A student on a phone-size screen reaches My
    sentences through the bottom navigation...", the phone Gallery and
    phone Write flows). Their code lives in QA Wolf, not here. If any looks
    for a bar link inside the header (the `banner`), it would break; the
    nav keeps its name "Main" and its links keep theirs. The PR's QA Wolf
    run checks it.
  - The cost: on a long page the bar comes late (Gallery at 390: about 30
    stops). The logo still goes home in 2.
  - To check in the browser at build time: the logging-out cover still
    sits over the moved bar. Not done here and left for the owner: TalkBack
    on an Android phone at 200% text (swipe order: Skip the menu, logo,
    account, the page, the bar). A screen reader's place isn't kept when
    the phone is turned across 768px; only the keyboard's is.
- **B. Leave it.** Many sites keep their menu first, and "Skip the menu"
  already jumps it. Nothing changes.

### Tests

- New `NavbarComp` tests, with `matchMedia` set to a phone: the nav comes
  after `<main>` in the page; with a wide screen, before it (as today). A
  change of the media query moves it and keeps the keyboard on the same
  link.
- #451's "keyboard lost after a sign-out goes to Sign in" test, with the
  keyboard on a bar link on a phone.
- `usePhoneBar`: it measures the nav drawn after a move.
- Browser: the Tab stops at 390 for a student and a visitor, before and
  after; a 768px window shows the top bar as today.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| At normal text size, every page looks exactly as today at 320, 390, 768 and 1280 | every element's box compared before and after; full-page screenshots where a box moved | |
| Names QA Wolf uses (links, buttons, headings, labels) | no name in the diff | |
| The bottom bar: one row at normal text, two rows with big text, fixed at the foot, a tall bar at the page's end, the page keeps room for it, the Write page has no bar | existing `usePhoneBar` and NavbarComp tests; browser at 320 and 390, 100% and 200% | |
| What Tab brings in isn't under the bottom bar | browser at 320x568, 100% and 200% | |
| Wide screens (768px and up): the top bar and its Tab order as today | screenshots and Tab stops at 768 and 1280 before and after | |
| "Skip the menu" goes to the page | existing test; browser | |
| The privacy page prints with no menus | browser: print media on Privacy at 390 and 1280 | |
| After a sign-out nobody asked for, or a pop-up sign-in, the keyboard goes where #451 and #456 send it | existing tests, plus one with the keyboard on a phone bar link | |
| The logging-out cover dims and blocks the bar too | existing test; browser at 390 | |
| The Gallery's sense row still scrolls sideways on a phone | browser at 320 and 390 | |
| The tilted "Your next Tell" card and its shadow look the same | screenshot at 320 and 390, normal text | |
| Focus rings are whole (`overflow-x: clip` mustn't cut one on Today) | browser: Tab through Today at 320, 100% and 200% | |
| Every target at least 44px | browser at 320, 200% | |
| Colors from paper.css tokens; contrast tests pass | `contrast.test.ts` | |
| Nothing new moves; reduced motion stays still | diff: no animation or transition added | |
| American spelling, short plain words | `wording.test.ts` | |

## Older, for the owner

- iPhone Safari doesn't grow a page's text with the phone's text size; an
  iPhone user zooms instead. These fixes help zoom too (a zoomed 390px
  iPhone is a narrower window), but the measures above are for text size.
- The About title grows only to 120% with browser zoom on a wide screen
  (its size follows the window). Text size still reaches 200%, so it passes.
- "Skip the menu" names a menu that, under Tab option A, isn't there on a
  phone. A rename is the owner's call later (QA Wolf finds it by name).
- Films card titles ("Personification", "Onomatopoeia") break mid-word
  with no hyphen at 150% and up on a narrow phone. A hyphen (`hyphens:
  auto`) or a size cap like the big headings would read better; the owner's
  call.
- Today on a phone: "Start showing" is the first Tab stop in the page but
  is drawn near its end (the layout swaps their order).
- The Write page is 2 to 5px wider than a 320 to 360px phone with big text
  (its own box hides it; staging is the same).
- The family code's groups would look odd if a code kept its dash (the
  test data does; real codes don't).
- The Gallery's sense row scrolls sideways on purpose; with big text its
  buttons get wider, so it scrolls more.

## Tools

| Job | Tool |
|---|---|
| Mockup | https://claude.ai/artifact/9FCpiZ6ndBAPZsa16wRWfw, a design page with real screenshots (before, A, B), as the page itself can't be drawn by hand at 200% |
| The rest | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (fresh agent, plan and stand-in) | 1 / 8 / 0 | Important: option A broke the privacy print rule; added to the plan and the must-not-change list. Nits: where the nav goes; read the query before the first draw; jsdom has no `matchMedia`; My kids re-measured with a real code; B's text-size catch told; "Skip the menu" words; QA Wolf phone flows; `.contenthome` holds Welcome. All taken. |
| 1 | B (accessibility auditor, plan and mockup) | 1 / 6 / 1 | Important: the mockup said the title "gets 134% bigger"; now "reaches 134% of its normal size". Nits: B tested with its safety net (all 320); "from 276px up"; F94 note; A's cost (about 30 stops on Gallery) on the mockup and plan; Films alt text; "Skip the menu" rename for later. Older: About title under browser zoom, noted. Picks: headings B, Tab order A. |
| 1 | C, PR 1 (code review) | 1 / 5 / 0 | Important: Welcome's Pause ran past its row with big text (staging too, hidden by a clip); the row now wraps. Nits: a comment moved back; "same at normal text" holds from 320px up (noted); the invisible boxes that grow; the CSS test can't see overrides (said in it); `clip` needs Safari 16 (older Safaris keep the 3px shadow). |
| 1 | C, PR 1 (accessibility auditor) | 0 / 2 / 3 | Nits: "Watch a film" poked 9px out of its card at 320/200%, fixed; Films titles break with no hyphen, for the owner. Older, for the owner: Today's Tab order, Write 2 to 5px wide, family code dashes. |
| 2 | C, PR 1 (code review, the two fixes only) | 0 / 1 / 0 | Both fixed; nothing changes at normal text. Nit: "Watch a film" goes on two lines at 320/200%, reads fine. |
| 1 | C, PR 2 (code review) | 1 / 2 / 2 | Important: on a phone the Main nav is no longer inside the header (banner); said in the PR for QA Wolf (all 42 flows passed). Nits: a test comment moved back; plain `.focus()` scrolls to the link after a resize (meant). Older: Safari before 14 keeps the old order; other pages print the fixed bar. |
| 1 | C, PR 2 (accessibility auditor) | 0 / 2 / 2 | Nits: "Skip the menu" words on a phone (owner's call later); a phone screen reader meets the links last (intended). Older: while logging out, Tab can land on the cover's box (staging too); Playwright lists the inert nav during log-out (check with a real screen reader). |

## The owner's OKs

- Asked for: 13 December 2026 (Pacific), in chat: "Plan large text at
  320px and phone Tab order".
- OK: 14 December 2026 (Pacific), in chat: "Plan OK use B and A" (headings
  B, Tab order A).
