# Plan: older problems the audits found (December 2026)

The audits for the small fixes (#426 to #431) and the logging-out cover
(#433) found problems that were there before. The owner chose them next
("Older items next", 12 December 2026). Four pull requests into `staging`,
in this order. One plan, one round of audits and one OK cover all four.

## Size

Each is Normal: each changes what a page does or how it looks, in a small
way. None touches the server, the reviewer, sign-in code on the server or
workflows, so no security scan.

## The four

### 1. The footer during log-out, and its "Show ME" link's size

- Today: the footer sits outside the logging-out cover. On 768px and wider
  (and a phone turned sideways) Tab still reaches its "Show ME" link (and
  "Privacy" when family sign-up is on) while "Logging out..." shows. And
  the "Show ME" link is only about 20px tall (house rule: 44px), with no
  focus ring of its own.
- Change:
  - `Footer` takes an `inert` prop, put on the `<footer>` itself. `<Footer/>`
    moves out of `App.tsx` into `NavbarComp`'s own fragment, right after the
    cover's box, as `<Footer inert={loading} />`. The page's DOM doesn't
    change: it is still the next thing after `.paper-shell` in `#root`, so
    #423's layout holds.
  - "Show ME" gets a full-size target like the Privacy link (a class
    `paper-footer__home`: `display: inline-flex; align-items: center;
    min-height: 44px`, no side padding, so the words don't move), and the
    same 3px ink focus ring as Privacy, drawn right at its edge
    (`outline-offset: 0`) so it doesn't touch the "Copyright:" colon.
- Screen: on 768 and up, with family sign-up off, the footer's white label
  grows from 36px to 56px tall. With sign-up on it is already 56px (the
  Privacy link), so nothing moves. Phones hide the footer. Mockup: before
  and after at 1280.
- Older, listed for the owner: on wide screens the cover dims only the
  page's box, so the footer looks bright and pressable while it is inert.
- Test:
  - Footer test: `<footer>` has `inert` when given, not otherwise.
  - NavbarComp test: the footer (contentinfo) is inert while logging out,
    and not after.
  - App test: exactly one footer (contentinfo) on the page.
  - Browser: Tab at 1280 during a slow log-out stays on the page's body; the
    link is 44px tall; the footer still sits at the window's bottom on a
    short page, with sign-up off and on.

### 2. Logging out, for screen readers and the keyboard

Three small things in `NavbarComp.tsx`, all about the same moment:

- **"Logging out..." heard once.** Today the cover's own words and the
  hidden status line (#427) are both in the screen reader's tree, so a
  reader browsing the page hears it twice, and the spinner's picture shows
  as an unnamed image. Change: the logging-out cover's box is hidden from
  screen readers (`aria-hidden="true"`). The library takes no prop for it,
  so a layout effect sets it through the wrapper's ref, on
  `:scope > ._loading_overlay_overlay` only (a page's own "Loading" cover
  inside `<main>` has the same class and is left alone). The cover's box is
  removed when it ends, so nothing needs undoing. The status line is in the
  header, outside the cover, so it still says "Logging out...".
- **A finished log-out is said out loud.** Today the status line goes
  quiet and the page moves home: a screen reader hears "Logging out..."
  and nothing after. Change: after **Log out** or a kid's **Forget me**
  works, the status line says **"You're logged out."** *New words a kid can
  hear: the owner picked one line for everyone.* Only read out, not on screen.
  - Not after "Let someone else write": the sign-in pop-up opens at once
    and puts the rest of the page out of reach, so the line wouldn't be
    heard; the pop-up's own name ("Hi! Ready to write?") is read instead.
  - How NavbarComp knows Log out worked: `authService` takes one more
    callback, called only after the server said yes (not from a signed-out
    session check, which would say it when nobody pressed anything).
  - When it goes quiet: after 10 seconds, or as soon as someone signs in
    again, whichever comes first. The timer is cleared if the top bar goes
    away (tests). (Not "on the next page change": the
    log-out's own move home would wipe it at once.)
- **After a failed log-out, the keyboard goes back to the account
  button.** Today the account menu closes when Log out is pressed, so the
  keyboard is left on the page's body; after the "We couldn't log you out"
  alert, Tab starts again from the top. Change: an effect after the page
  has drawn (so the button is no longer inert) moves the focus to the
  account button when a log-out has just failed. `AccountMenu` takes a ref
  for its button and uses it as its own button ref (the one Escape and
  "Keep me" already use), not a second one. The effect runs only when the
  failure first shows (keyed on the failure alone), so a later redraw never
  pulls the keyboard back.
  - Screen readers often stop speaking when the focus moves, which could cut
    off the "We couldn't log you out" alert. So while the alert shows, the
    account button points at it (`aria-describedby`), and the button is read
    with the message. The alert stays a `role="alert"`. A real screen reader
    check (owner, by hand) confirms it's heard.
- Screen: no change you can see.
- Test:
  - The cover's box has `aria-hidden` while it is up; a page's own Loading
    cover doesn't.
  - The status says "You're logged out." after Log out (starting from "/"
    and from "/Gallery") and after "Forget me"; it is empty after 10
    seconds, and right away when someone signs in again; it stays empty
    after "Let someone else write".
  - The #427 test's last line changes from empty to "You're logged out.";
    its "Logging out..." part stays.
  - After a failure the account button has the focus (Log out and both kid
    choices), and its description is the alert's words; after the focus
    moves elsewhere and the top bar redraws, the focus stays there. jsdom doesn't make `inert` stop focus, so this is also
    checked in a browser: failed log-out at 1280, then
    `document.activeElement` is the account button.

### 3. Every "Loading" spinner holds still with motion turned down

- Today: the "Loading..." cover (a page's code loading, the Gallery's data
  loading) spins and fades even with `prefers-reduced-motion: reduce`
  (house rule: every animation stops). #433 stopped only the logging-out
  cover's. And the "Loading..." the site shows while its code first
  downloads (`#app-loading` in `index.html`, styled in
  `public/styles.css`) spins, dashes and fades in with no reduced-motion
  rule at all.
- Change:
  - In `paper.css`, the reduced-motion rules from #433 start at
    `._loading_overlay_wrapper > ._loading_overlay_overlay` in place of
    `.paper-shell > ...`. The wrapper class is on every cover from the
    library, and two classes still beat the library's one-class rules
    (which come later in the page, so a one-class rule of ours would lose).
  - In `public/styles.css`, a reduced-motion block for `#app-loading`: its
    fade-in keeps its 0.3s wait but takes no time
    (`animation-duration: 0s`; not `animation: none`, which would leave it
    at opacity 0 and never show it), and the same still arc.
  - The rule that lets presses through a cover while it goes away
    (`-exit-active`, #433) also moves to the wrapper start, so a page's own
    "Loading" cover doesn't catch presses for half a second after it's gone
    (the fade is gone with reduced motion, so nothing shows it's there).
  - The comment above these rules says which ones are for every cover and
    which only for the logging-out one (the phone `position: fixed` stays
    on `.paper-shell >`).
- Screen: only with reduced motion: a still arc on every "Loading...".
- Test: none in jsdom (CSS); browser with reduced motion on the built site:
  on the logging-out cover, a page loader (the Gallery with a slow load)
  and the startup loader, `animation-name: none` on the arc and
  `transition-duration: 0s` on the cover; the startup loader still
  shows (opacity 1 after about 0.3s); a press right after the Gallery's
  "Loading" goes reaches the page.

### 4. The "In the gallery!" stamp doesn't make the page scroll sideways

- Today: when a sentence has just joined the gallery, its note on My
  sentences and Today gets a stamp near its top right corner, and five
  little bits fly out of it. The bits land up to 7px past the screen's
  right edge at 320 and 390 (measured: the page scrolls sideways by 7px;
  QA Wolf saw the same). They fade out but stay where they landed.
- Measured frame by frame (slowed down): the stamp itself starts at 2.2
  times its size and grows from its middle, so in its first frames it
  reaches 23 to 38px past the screen's edge at 320 to 768. The bits stay
  7px past after they fade (`both` keeps their last spot).
- Change (owner's pick, Fix B, 13 December): the stamp's animation, not the
  page. The stamp grows from its bottom right corner
  (`transform-origin: 100% 100%`), so it never reaches right of where it
  lands. The bits keep their first spot only (`backwards`), so after they
  fade they go back inside the stamp. Under 960px wide, the bits that fly
  right go 40px at most, not 46 and 50px (`--paper-bit-right`).
- Not clipping (the first plan): `overflow-x: clip` on `main` also cut
  real content when a 320px phone uses 200% text (the My sentences
  heading, the Edit links, "See all my sentences", the Gallery's Newest
  button), which today can still be reached by scrolling sideways.
- Screen: the stamp drops in from a little up and to the left, and lands
  3px further left and 4 to 5px lower (its tilt now turns on its corner); on screens under 960px the two right-hand bits fly 40px.
  Nothing else (picture shown to the owner in chat).
- Test: none in jsdom (layout); browser at 320, 390, 768 and 1280 on My
  sentences and Today with a just-joined sentence (the fake answers mark
  one sentence approved and `showme:seen-approved:<id>` as `[]`):
  `scrollWidth <= clientWidth` during and after the animation; the stamp,
  its landing and its glow are whole; a Today note's focus ring is whole.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Logging out still works three ways, and a failure still shows its alert | the log-out tests pass | Fix 1: yes (923 tests pass); Fix 2: yes (932 tests pass); Fix 3: #433's cover checks rerun on the built site: phone fill at 320 and 390, wide sizes unchanged, a tap 100 ms after a failure works; Fix 4: 932 tests pass (`npm run check`) |
| "Logging out..." still read out by the status line | the #427 test's "Logging out..." part passes unchanged | Fix 2: yes, only its last line changed; browser: "Logging out..." during, at 390 and 1280 |
| Nothing is inert or hidden when not logging out | tests: no `inert`, no `aria-hidden` on the cover's box or footer on a normal page | Fix 1: the footer test checks no `inert` when not told; browser: after log-out ends, Tab reaches the skip link again; Fix 2: `aria-hidden` only on the top bar's cover while it is up (test: a Gallery's own Loading cover has none) |
| Footer layout on wide screens (at the window's bottom on a short page, #423) | browser at 1280 on a short page | Fix 1: footer bottom = window bottom (900) on My sentences |
| The footer links still go where they did | Footer tests pass | Fix 1: yes |
| Phones still hide the footer | browser at 390 | Fix 1: footer `display: none` at 320 and 390 |
| The sign-in pop-up after "Let someone else write" still opens and takes the focus | the kid test passes; the focus move on failure only runs on failure | Fix 2: the kid test passes, and the status stays empty after it |
| Spinners still spin without reduced motion | browser: animation names kept | Fix 3: motion on, the Gallery, startup and logging-out arcs keep their animations and the covers their 0.5 s fade |
| The stamp still shows, and with reduced motion still just shows | browser at 390 and 1280, both motion settings | Fix 4: shows at 320, 390, 768 and 1280 on My sentences and Today, whole; with reduced motion at 390 and 1280 it just shows (no animation, no bits) |
| No sideways scroll anywhere | `scrollWidth <= clientWidth` at 320, 390, 768, 1280 on My sentences, Today, Gallery | Fix 4: before, up to 23 to 38 px during the stamp at 320 to 768; after, 0 at every size on My sentences and Today (sampled every frame: the stamp at most 16px inside the edge, the bits at most 3px inside) |
| The new rules survive the build | browser checks on `vite preview` | Fix 1: `.paper-footer__home` is in the built CSS; Show ME 81x44 at 768 and 1280 (4px each side for its ring); Fix 2: built site at 1280 and 390: cover `aria-hidden="true"`; "You're logged out." then empty after 10 s; after a failure the focus is on the account button with `aria-describedby="logout-failed"`; Fix 3: the wrapper rules are in the built CSS and `animation-duration` in `styles.css`; with reduced motion every arc is still (`animation-name: none`, dash 89 200) and every cover's `transition-duration` is 0 s; the startup loader is hidden at first and shown (opacity 1) at 0.6 s; while the Gallery's cover goes, a press in the page reaches the page; Fix 4: `transform-origin:100% 100%` and `--paper-bit-right` are in the built CSS |
| One footer on the page | App test: exactly one contentinfo | Fix 1: yes; browser: one `footer` at 768 and 1280 |
| Nobody hears "You're logged out." who didn't log out | test: a signed-out session check says nothing | Fix 2: test: a visitor's status line is empty; the line only follows a Log out or Forget me that worked |
| Today's note focus ring, the stamp's landing and glow whole | browser at 390 and 1280 | Fix 4: stamp, glow and a Today focus ring whole at 320, 390, 768 and 1280 |
| The Write page's coach still sticks | browser at 1280 and 390, scrolled | Fix 4: no layout rule changes; at 1280 it still sticks at 16 px; page heights the same as before on Write, My sentences, Today and Gallery |
| QA Wolf names | no visible words change ("You're logged out." is only read out); flows run on each PR | |
| Fix 1: Tab reaches nothing while logging out on wide screens | browser at 768 and 1280, slow log-out: four Tabs stay on the page body | Fix 1: yes |
| The #423 footer layout with sign-up off and on | browser at 1280 on a short page | Fix 1: both at the bottom; label 251x56 (off), 331x56 (on) |

## Tools

| Job | Tool |
|---|---|
| Plan | `planning-and-task-breakdown`, written here |
| Audit A: the plan | a fresh agent with the `doubt-driven-development` brief |
| Mockup | a design page: the footer before and after at 1280 (only fix 1 changes a screen anyone sees by default) |
| Audit B, and built screens | `accessibility-auditor` agent |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` by a fresh agent, medium |
| Security | none (no CLAUDE.md path) |
| Check a screen | Playwright on the built site; QA Wolf on each PR (weekend or after 5:30pm PT) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan | 6 / 7 / 2 | Important: fix 3 without `.paper-shell >` would lose to the library's later fade rule (now starts at `._loading_overlay_wrapper >`, fade checked); fix 4 at the list would cut the stamp, glow and Today's focus rings (now at `main`, after measuring); "until the next page change" would be wiped by the log-out's own move home (now 10 seconds or a new sign-in); the #427 test's last line changes on purpose; "You're logged out." wouldn't be heard under the sign-in pop-up (left out there); focus on an inert button does nothing (moved in an effect after drawing, checked in a browser). Nits taken: sign-up off and on; Show ME's focus ring; footer test on `<footer>` and one footer; how `aria-hidden` is set; how Log out's success is known; alert and focus checked by hand; how a just-joined sentence is made. Older: the startup "Loading..." (now in fix 3); the bright, inert footer on wide screens (listed) |
| 2 | A: the fixes | 0 / 4 / 1 | All 6 fixed. Nits taken: the startup loader keeps showing with reduced motion (`animation-duration: 0s`, not `none`); one button ref in AccountMenu; the 10-second timer cleared on unmount; the cover rules' comment reworded. Older taken into fix 3: a page's own fading "Loading" cover no longer catches presses |
| 1 | B: plan and mockup | 1 / 5 / 1 | Important: the failed log-out alert could be cut off when the focus moves (the account button now points at it with `aria-describedby`; tested). Nits taken: the startup loader must show (opacity 1 at 0.6s); 768 added to the stamp checks; Show ME's ring at offset 0; the focus effect keyed on the failure only (tested); a kid line after "Forget me" offered to the owner. Older: a page's "Loading..." cover says nothing to screen readers (listed). Checked fine: clip on `main` cuts no focus ring or control at 320 to 1280 on seven pages; reduced-motion rules win; `aria-hidden` scope; footer target 73x44 |
| 1 | C: fix 1 code, and its built screens | 0 / 4 / 4 | Code review approved; accessibility audit found nothing important (footer out of reach and out of the screen reader tree while logging out, one footer, 44px targets, ring 13:1 on white). Nits taken: two comments said the cover lies over the footer (reworded); Show ME's ring sat on the text and Privacy's ring overlapped its "E" (4px side padding on Show ME). Nits left: the footer test only checks the prop (the cover tests check the real thing). Older, listed: the bright inert footer; focus falls to the page when log-out starts; Privacy's ring offset 2px vs Show ME's 0 |
| 1 | C: fix 2 code, and its built screens | 0 / 4 / 3 | Code review approved (mutation checks: the cover, sign-in reset and redraw tests each fail without their code); accessibility audit found nothing important at 390 and 1280, student and kid ("Logging out..." once in Chromium's tree, no unnamed image; "You're logged out." then quiet; after a failure the focus and description are right and the alert is still a live alert; Escape and the menu still work). Nit taken: the unmount test now checks the 10-second wait itself is cleared (it fails without the clean-up). Nits left for the owner's screen reader check: the failure message may be read twice; whether "You're logged out." is heard during the move home (VoiceOver on iOS most of all). Nit left: `aria-hidden` rests on the library's class name (the test would catch a rename). Older, listed: focus lands on the page body after logging out; on a phone, Tab after the page wraps to the top before the bottom bar; an old failure alert can come back after a later sign-in |
| 1 | C: fix 3 code, and its built screens | 0 / 2 / 1 | Code review approved (every cover's overlay is matched once, through its own wrapper; ours beat the library's one-class rules in any order; presses pass only while a cover leaves; the startup loader's 0 s animation shows it at 0.3 s). Accessibility audit found nothing important at 390 and 1280: with reduced motion nothing on the three loaders moves, up or leaving; the still arc reads as a loader (8:1); "Loading..." text 8.5:1; motion on is unchanged; no other animation runs on Today, Gallery, My sentences or Write. Nits taken: the build's keep-list comment now says every cover; the PR says presses pass through a leaving cover for everyone, not only with reduced motion. Older, listed: the Gallery's own cover doesn't dim the footer or the phone's bottom bar |
| 1 | C: fix 4 code, and its built screens | 0 / 5 / 2 | First build clipped `main`; the accessibility audit found it cut real content at 320 with 200% text (important), so the owner picked Fix B (the stamp's animation) after a picture of both. Fix B: code review approved; accessibility audit found nothing important (0 px sideways at 320 to 1280, sampled every 10 ms; nothing clipped; reduced motion still; the stamp stays out of the screen reader tree). Nits taken: a comment on the corner rule; the 3 to 5px resting shift said in the plan and PR. Nits left: the bits stop 3px from the edge at 320 (no jsdom test can check layout; the browser check is in the PR); at 200% text the first 100 ms add a little width to a page that already scrolls sideways (staging added more); two bits land close together under 960px. Older, listed: the stamp's words spill out of its box at 200% text; the stamp covers the top right corner of a focused Today note's ring (as on staging) |

## The owner's OKs

- Asked for: 12 December 2026 (Pacific), in chat: "Older items next".
- Plan: 12 December 2026 (Pacific), in chat: "Plan OK, build it".
- Words for fix 2: the same message: "You're logged out." for everyone,
  after Log out and after a kid's "Forget me".
- Mockup: the same message (https://claude.ai/artifact/NtEmYJFqM6jyKK3ma2Nkcq).
