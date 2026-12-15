# Plan: three older items: the film button's words, Write's "sent" words, Today's Tell heading

The three the owner picked from the older list (15 December, "yes, lets do
it" after the list in the chat). Two pull requests: PR 1 holds two CSS fixes
(the film and Write), both "big text fits the screen", like #460; PR 2 the
heading. Say if you'd rather have three.

## Size

Each is Normal: a screen changes. PR 1 is CSS only. PR 2 changes Today's
markup (a label becomes a heading). Nothing on the server, the reviewer,
sign-in or workflows, so no security scan.

## What's wrong today (measured on staging, 15 December)

Built staging, Chromium, reduced motion, a student with three sentences.

1. **The film button's words are cut off (WCAG 1.4.4, 1.4.10).** On a film's
   picture, "Watch the film · 34 seconds" sits at the bottom of a 16:9 box
   that hides anything outside it. At 320px with 200% text the words take 3
   lines and their top is 29px above the box, cut off. Every film shows
   this: the Films page, the refresher pop-up and the Welcome film.
2. **Write's "sent" words run off the screen.** After Ask Scribbles, "Scribbles
   is checking!" and "Come back later! ..." sit beside Scribbles, and can't
   get narrower than their longest word. With 200% text they run to 440px on
   a 320 or 390px phone.
3. **Today's Tell card has no heading (WCAG 1.3.1, 2.4.6).** Headings on Today
   are "Hi Maya!", "My sentences", "Films". A screen reader jumping by
   headings skips the card with "Start showing". "Your next Tell" (and "All
   done") is a plain label.

## PR 1: the film button's words and Write's "sent" words fit with big text

All in `client/src/theme/paper.css`.

- **Film:** before it plays, the film's box stacks the picture and the button
  in one grid cell instead of laying the button over a fixed 16:9 box. The
  picture keeps its 16:9 shape; if the words need more room, the box grows
  taller instead of cutting them. The words stay at the bottom left and are
  drawn over the play circle, as now. Only 320px with 200% text changes
  (Welcome film too): the box goes from 137 to 176px, and the words, 156px
  tall, cover nearly all of the picture and the play circle (the film
  sheet). They say what the button does; the whole box is still the
  button. The
  big phone view (playing, full screen) is left as it is: it doesn't show
  the button.
- **Write "sent":** the row of Scribbles and the words wraps, the words'
  box can get narrower (`min-width: 0`), and goes under Scribbles once it
  would be under 9rem wide (at 320px with normal text it has 160px, so
  there's room to spare). The heading gets the same size cap as the big
  headings in #460 (`min(..., calc(0.5rem + 11vw))`), and may break a word
  as a last resort.

### Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every film at normal text size | Pixels the same as staging: Films page at 320, 390, 768, 1280px; the refresher pop-up's film; the Welcome film | Yes: Films (student, visitor) at 320/390/768/1280 and 150% too; the Welcome film at 320/390/768/1280; the refresher (Audit C). Only 320 at 200% changes: box 137 to 176px, words 10..166, none cut |
| A playing film, and the big phone view (both ways round) | A look at 390px: plays, fills the screen, "Back to the page" works | Yes: big view pixel-same at 390x800 and 800x390 (390x219, 693x390); playing inline at 1280 the same (Audit C) |
| "The film can't play here" message | A look with the video missing: still on the picture | Yes: pixel-same at 390/100 and 768/200; at 320/200 the same box, only the other films below grew |
| Write's sent view at normal size | Pixels the same at 320, 390, 600, 768px | Yes, and 1280; at 200% 600px and up the same. 320/200: words end at 273 (were 440); 390/200: 360 (were 440) |
| Write's sent view: what's said and focused | The heading still takes focus after sending (existing test) | Yes, in the browser at every size and in the test |
| No sideways scroll at 320 and 390px, 100% to 200% | The width check from #460 | Yes: page width equals the screen at 320 and 390, 100% to 200% |
| QA Wolf names | No wording changes | Yes: CSS only |
| Safari (iPhone, iPad) | Can't be checked here (no WebKit). A look on an iPhone or iPad at Films and the Welcome film before merge, including a film after the phone's own player closes; or the PR says it's unchecked | Not here: the PR asks for it |

### Tests first

`client/src/theme/bigText.test.ts` (the CSS checks from #460): the film's
grid rules, `.paper-write__checking` wrapping (`flex-wrap`, `flex: 1 1 9rem`,
`min-width: 0`) and the heading's cap.

## PR 2: "Your next Tell" is a heading

- `client/src/pages/Today.tsx`: the "Your next Tell" label becomes an `h2`
  with the same classes, and so does "All done" on the finished card.
- `paper.css`: `h2.paper-status` keeps the label's look (no heading margin,
  font or line height).

Today's headings then read: "Hi Maya!", "Your next Tell", "My sentences",
"Films".

### Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| How Today looks | Pixels the same as staging at 320, 390, 768, 1280px, and "All done" | |
| The words | "Your next Tell", "All done" unchanged | |
| QA Wolf names | No name changes, but two new headings. The flow "Today leads the student into writing" can't be read from here: if it finds the label as a `span`, or takes the first level-2 heading as "My sentences", it would break. The QA Wolf run on the PR is the check, and the PR says so | |
| Today's other tests | Pass unchanged (there's no Today snapshot) | |

### Tests first

`client/src/pages/Today.test.tsx`: a level-2 heading named "Your next Tell",
and "All done" on the finished card (today's test finds the words only, so
it passes without the change).

## Mockup

Staging with the change added, in the scratchpad: the film sheet (320 and
390px at 200%, before and after) and the Write sent sheet (the same). The
Today heading looks the same, so no sheet; its proof is the heading list.

Other option for the film, not picked: at big text, put the words under the
picture instead of on it. It needs the button rebuilt around both, a
bigger change for the same result.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (the plan) | 0 / 7 / 3 | Nits: name the tests, added; no Today snapshot, row reworded; check the QA Wolf Today flow, can't read it, so the PR run is the check and the PR says so; describe the 320/200% film as it looks, done; Write's 10rem had no slack at 320px, now 9rem; Safari can't be checked here, row added; `line-height: inherit` "does nothing": kept, it measured 15.4px without it against 19.2px on staging; two fixes in PR 1, said above. Older: at 320px normal text the film's words wrap to 2 lines over the play circle and touch the right edge; the "can't play" message nearly fills the box at 768/200%; the film after the iPhone's own player (in the Safari row). |
| 1 | B (the mockup, accessibility auditor) | 0 / 2 / 3 | No break of the list; the film's words fit and its ring goes round the grown box; Write fits at 125% to 200% and the heading keeps focus; Today's headings read h1 then h2s. Nits: at 320/200% the words hide the picture, so it reads as a white card (the "words under the picture" option avoids it, owner's call); the capped Write heading grows to 168% at 320px (as in #460), said in the PR. Older: the film's words cover its focus ring on the right (padding it changes normal-size wrapping, so left); the play circle sits under the words at 200%; the sent heading hides its focus ring. |
| 1 | C, PR 1 (code review) | 0 / 4 / 2 | Approved. Nits: the film rules are three classes deep, so a later plain `.paper-film__*` rule would lose to them, said in the CSS comment; the tests only check the rule text, as the test file says; Safari unchecked (posters are all 16:9, so at worst a short jump), in the PR; on an iPhone the box drops back to 16:9 when its own player opens, harmless. Older: Write's "My sentences" link runs 7px past the screen at 320/200%; the play circle under the words. |
| 1 | C, PR 1 (accessibility auditor) | 0 / 2 / 2 | Both goals met, normal size byte-same, focus, names, 44px and order kept. Nits: the words cover the ring's right side at 320/200%, `padding: 10px` would fix it but changes normal-size wrapping at 320, so left (as in B); the capped heading (168%), in the PR. Older: the same "My sentences" link; the sent heading has no ring (normal for a heading focused by script). |

## Older, for the owner

- The film's words cover the right side of its focus ring, and at 320px
  with normal text they wrap over the play circle (Audits A and B).
- "The film can't play here" nearly fills the picture at 768px with 200%
  text (Audit A).
- Write's sent heading shows no ring when it takes focus after sending
  (Audit B).
- Write's sent view: the "My sentences" link runs 7px past the screen at
  320px with 200% text (Audit C).

## The owner's OKs

- Asked: "yes, lets do it", 15 December, in the chat (the three items).
- Plan: "Plan OK", 15 December (words kept on the picture)
