# Plan: a clearer way in, for kids and grown-ups

Asked by the owner on 2026-12-07: "I have my slip seems confusing, let's
redesign this to make it UI/UX friendly for both new and existing users."
Part of the family sign-up work (`spec/SPEC-family-sign-up.md`); everything
here is behind the `classCodes` flag. With it off, the site and its Google
pop-up stay exactly as today.

## Size

Big, because it redesigns a flow (the way in for kids and grown-ups),
changes names QA Wolf flows use, and changes one message in
`backend/controllers/auth.ts` (so a Claude Security "scan changes" at low,
with the owner's Yes).

Stops: this plan, Audit A, the owner's OK, 3 mockups (phone and web) with
Audit B and the owner's pick, then build (tests first), the check, Audit C
at high with the accessibility auditor, the scan, the pull request, and a
look at staging after merge.

## What is confusing today

Read from the code (`client/src/pages/Login.tsx`, `Welcome.tsx`,
`WelcomeFilm.tsx`, `MyKids.tsx`, `backend/controllers/auth.ts`):

1. **The home page's main button says "I have my slip".** Everyone sees it
   first: a grown-up who came to sign up, a kid with no slip yet, and one
   of today's Google students. Only a kid holding a slip knows what it
   means.
2. **"Slip" is a word only this site uses.** Nothing on the screen shows
   what a slip looks like or where its code is.
3. **The pop-up's first step mixes three people in one stack:** "I have my
   slip" (kids), "I'm a grown-up" (which only leads to sign-up), "I sign in
   with Google" (a small link that is the only way back in for every
   returning grown-up, the owner included, and for today's Google
   students), and "Not now". Task 16 will add a fourth, "I have a number from my
   grown-up".
4. **Returning kids:** on a device that knows them, "Who's writing?" shows
   their names first (good), but the same three-way stack sits under it.
5. **Words don't match across places:** the printed slip says "Tap 'I have
   my slip'", and so does the "No account yet" message from the server.
   Whatever the button becomes, both must follow.

## Who comes in, and what each needs

| Who | New or returning | What they need first |
|---|---|---|
| A kid with a new slip | new | To know their slip is the thing to use, and where the code is on it |
| A kid on their family's device | returning | Their name to tap, and nothing else in the way |
| A kid with a number from their grown-up (task 16) | either | A clear door for the number |
| A kid with nothing (no slip, new device) | either | "Ask your grown-up" (today's "I forgot"), not a dead end |
| A grown-up | new | "Sign up" for their kids, plainly not for kids |
| A grown-up, the owner included | returning | Sign in with Google, to reach My kids or the Teacher page, never asked their birth year |
| One of today's Google students, not yet moved | returning | Google, without looking like it is for grown-ups only |
| A signed-out kid on My sentences or Write ("Sign in" there, or Write's "This computer doesn't know you" way back) | returning | The kid's first step, and to stay on that page after |

## Three directions for the mockups

Each shown on the home page, the pop-up's first step, the code step, and a
returning kid's device, at phone (390px) and web (1280px).

Every direction keeps the grown-up's two paths apart: "Sign up" asks the
birth year first (and honors the day-long under-18 answer); "Sign in" goes
straight to Google, never asks the year, and is never blocked by that
answer. The home page's main button gets a name no other control on the
page uses (the navbar already has "Sign in"); the mockups suggest one,
such as "Let's write", tried with loose name lookups.

- **A. "Who's here?"** The home page button opens the pop-up's first step. The pop-up first asks: "I'm a
  kid" or "I'm a grown-up", two big picture buttons ("I'm a kid" is the coral one). A kid then picks how:
  "I have a paper from my grown-up" (with a picture of the slip),
  "My grown-up gave me a number", or "I use Google" (only while a Google
  student is unmoved). A grown-up picks "Sign up" or "Sign in". One more
  tap for a kid, but every screen has one kind of person on it.
- **B. Code first.** The pop-up opens with the code box itself: "Kids:
  type your code", with a small picture of the slip and the code circled
  on it. Under it, plain links: "Have a number from your grown-up?",
  "Grown-ups: sign up or sign in", "I use Google". Fastest for the most
  common kid; grown-ups read past one box.
- **C. Two sections, least change.** The first step keeps one screen but
  splits it under two headings, "Kids" (the one coral button, renamed
  "Sign in with my code", the slip picture, and the number door) and
  "Grown-ups" ("Sign up", "Sign in"). One Google way only: "Sign in" under
  Grown-ups says "Grown-ups and Google students"; no second Google button.

In all three: "Who's writing?" names come first on a device that knows
kids; "I forgot" is on every kid step; there is still exactly one coral
button on a screen; nothing after the code step changes (tap your name,
secret words, the family-device question).

## What changes (once a direction is picked)

- `client/src/pages/Login.tsx`: the first step, and the words on the code
  step. The steps after it stay.
- `client/src/pages/Welcome.tsx`, `client/src/components/WelcomeFilm.tsx`,
  `client/src/components/loginPopup.ts`, `client/src/components/NavbarComp.tsx`
  (which `start` values it passes on): the home page button and where it
  opens the pop-up. `start: "slip"` keeps meaning "a kid's first step"
  (the code, or "Who's writing?" on a device that knows kids), so
  `client/src/pages/Write.tsx`'s way back for a forgotten kid lands where
  it does today. A grown-up's "Sign up" gets its own `start` value only
  if the picked direction needs one.
- `client/src/pages/MyKids.tsx`: the printed slip's "Tap ..." line.
- `backend/controllers/auth.ts`: the `NO_ACCOUNT` message names the new
  button. Nothing else in the file.
- One client constant holds the kid's button name; Login, Welcome,
  WelcomeFilm and the printed slip use it. A client test checks the slip
  says it, and a backend test checks `NO_ACCOUNT` holds the same words
  written out (not by importing the constant), so a mismatch fails. The
  client test also checks the constant against the same words written
  out, so changing the constant alone fails a test until the server
  message follows.
- If the owner renames "slip" (question 1), these also follow:
  `backend/controllers/kidLogin.ts` (`NOT_KNOWN`), `Login.tsx` (`I_FORGOT`
  and the code step), `NavbarComp.tsx` (the forget question), `Write.tsx`,
  and My kids' "Print slip for …", "Old slips stop working", "Keep this
  slip safe.", "… slip is ready to print." and the "Slip for …" label,
  with their tests. That puts `kidLogin.ts` in the scan too.
- `client/src/theme/paper.css` (tokens only), a small slip picture (inline
  SVG, no outside file).
- `spec/SPEC-family-sign-up.md`: the "Kid-facing buttons" line and the
  ways in, so the spec matches.
- Tests first: `client/src/pages/Login.test.tsx`, `Welcome.test.tsx`,
  `WelcomeFilm.test.tsx`, `Home.test.tsx`, `MyKids.test.tsx`,
  `backend/tests/auth.test.ts` (the message), `client/src/wording.test.ts`.

**Task 16 fits in, not on top:** the number door is drawn in every
mockup, but not built here. Task 16b builds it in the picked layout; its
plan's line "I have my slip stays the one coral button" is changed to
match once a direction is picked. So this redesign goes before 16b.

**Printed slips:** `classCodes` is off in production, so only slips
printed on staging (the owner's tests) carry the old "Tap 'I have my
slip'". Reprinting them is enough; nothing keeps the old name.

## Questions for the owner (Understand)

These change the approved spec (its kid-facing buttons, spec line 56,
and the server message it quotes, lines 93-94); the spec is edited to
match in the same pull request.

1. **Keep the word "slip"?** Options: keep "slip" and always show its
   picture; or call it something a kid already knows, such as "sign-in
   card" (the printed page, My kids and the spec would all follow).
   Recommended: keep "slip" with the picture (parents already have printed
   ones), unless the mockups show otherwise.
2. **The home page button:** recommended one button for everyone that
   opens the pop-up's first step, with a name the navbar's "Sign in"
   doesn't share (such as "Let's write").
3. **Task 12's choice (decision c in the handoff):** the home page's
   button opened the pop-up straight on the code step. This redesign
   replaces that. OK?
4. **Order:** recommended this before task 16b (the number screens), so
   the number door is designed once.
5. **One pull request or two?** Recommended two once a direction is
   picked: (a) the layout of the first step and the home button; (b) the
   words, the printed slip, the server message and the spec.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `classCodes` off: the home page's "Sign in with Google" and the Google pop-up exactly as today | the existing flag-off cases in `Login.test.tsx`, `Welcome.test.tsx`, `Home.test.tsx` pass with no edits | |
| From the code step on, a slip sign-in works as today: tap your name, secret words, waits, "I forgot", the family-device question, closing it counts as "No" | the existing `Login.test.tsx` cases for those steps pass; the only edits allowed are the click that reaches the code step and, if renamed, the code box's label | |
| "Who's writing?" shows the device's kids first, and nobody can forget another kid from it | `Login.test.tsx` | |
| Google never offers itself: no One Tap, its script loads only on the grown-up (or Google student) path | `Login.test.tsx` (script not loaded on the first step) | |
| The birth-year question comes before Google on sign-up, and the under-18 answer holds for a day | the existing `Login.test.tsx` year cases; the only edit allowed is the click that reaches the year | |
| A returning grown-up (the owner included) and an unmoved Google student sign in without the birth-year question, even on a device holding the under-18 answer | the existing Google-link cases with only the click edited, plus a new case with the under-18 answer stored | |
| Signing in from Write or My sentences stays on that page | a new `Login.test.tsx` case: a kid signs in through the new first step at `/write` and stays there (today's one `onMyPage` case covers only Google with the flag off) | |
| Write's way back for a forgotten kid opens the kid's first step | `Write.test.tsx` (`openLogin("slip")`) passes; the only edit allowed, if "slip" is renamed, is the words "Sign in with your slip to keep going." | |
| "Let someone else write" goes back to "Who's writing?" | `NavbarComp.test.tsx` passes; the only edit allowed, if "slip" is renamed, is "You will need your slip to get back in." | |
| A grown-up's home page still shows "My kids" | `Welcome.test.tsx` | |
| One coral button per screen, with dark ink text | `Login.test.tsx`, `contrast.test.ts`, a look at the page | |
| The pop-up keeps the keyboard inside, closes on Escape, gives focus back, and its sheet stops moving under reduced motion | the existing dialog cases in `Login.test.tsx`; the browser look with reduced motion | |
| The printed slip, the "No account yet" message and the button use the same words | the new client test (slip says the constant) and backend test (`NO_ACCOUNT` holds the words written out) in `backend/tests/grownUpSignUp.test.ts` | |
| Nothing else in `backend/controllers/auth.ts` changes | `git diff staging -- backend/controllers/auth.ts` is one string | |
| The test login QA Wolf uses still works | `testlogin.test.ts`; existing QA Wolf flows outside quiet hours | |
| House rules: plain American words (and no "your class" or "class code"), tokens, 44px targets, real buttons and labels | `wording.test.ts`, `contrast.test.ts`, Audit B, the accessibility auditor | |
| Names QA Wolf flows use: "Hi! Ready to write?", "Not now", "Who's writing?", "Start writing", "I forgot", "Close", the navbar's "Sign in" stay, and no new button shares one of them; every name that changes ("I have my slip", maybe "I'm a grown-up", "I sign in with Google", "Type the code on your slip") is listed in the pull request and tried in a real browser for clashes | the pull request; a browser check with loose name lookups | |
| `backend/reviewer/`, `backend/tagger/` | `git diff --stat staging` shows neither | |
| PR #247 (`claude/sign-in-json-only`) also edits `backend/controllers/auth.ts` | rebase on it if it merges first; touch only the message string | |

## Tools

| Job | Tool |
|---|---|
| All | the playbook's defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent, doubt-driven) | 7 important: Write's and the navbar's `"slip"` way in were missing; a home "Sign in" would clash with the navbar's; a returning grown-up's sign-in wasn't kept apart from the birth year; the "same words" check couldn't catch a mismatch; "no edits" claims that can't hold; old words only half found; printed slips would go wrong. 4 nits: the hidden number door; two Google buttons in C; one pull request is big; say the spec changes. 1 older: the spec says Google loads only after "I'm a grown-up", but the Google link already loads it. | All 7 fixed in this plan (printed slips: the flag is off in production, so only staging test slips, reprinted). Nits: door drawn not built; C has one Google way; split offered as question 5; spec change said. Older: the spec line is reworded in the words pull request. |
| 2 | A: fixes only (fresh agent) | 3 of 7 fixed. 4 important: no test that a kid signing in from `/write` stays there; the button constant and the server message weren't tied by one written-out string; two "no edits" rows would break if "slip" is renamed; three more "slip" strings on My kids. 1 nit: name the new test. | All 4 fixed in this plan after the round, and the nit taken. These last fixes are not audited: after 2 rounds it's the owner's call. |
| B | B: the mockups (fresh accessibility auditor) | 5 important: "I forgot my badge" would match loose lookups for "I forgot" (B, C); C's "Sign in with my badge" would match the menu's "Sign in"; three steps replaced the pop-up's "Hi! Ready to write?" heading; the phone sheets had no Close; B's "Back" under 44px. 7 nits: white notes on the dim fail contrast (design notes only, never app text); the coral ring around the code is 2.8:1; "Start writing" reused on the number step; "Who's writing?" must stay a list; long words at 200% text on a 320px phone (A); C's long sheet needs today's scrolling. 1 older: "Sign in with Google" contains "Sign in", as today's link does. Its view: A is clearest for kids and grown-ups. | All 5 fixed on the canvas; the ring uses the darker coral token. The other nits are for the build. Fixes not audited again. |
| B2 | B: A restyled in the app's look (fresh accessibility auditor) | 0 important; round 1's fixes all hold. 4 nits: two-column buttons and long sheets at 200% text on a 320px phone; step questions should be h3, not p; keep the teal and violet labels large and add them to `contrast.test.ts`; sub text inside a button changes its name ("I'm a kid I want to write"). 4 older: white buttons' edge is 1.29:1, as today's `.paper-btn`; "Sign in with Google" and "Sign in to save" hold "Sign in", as today; #ece6ff, #ffb3a8 and Scribbles' fills are hard-coded today; "Who's writing?" is a p today. | All 4 nits go into the build: one column and the scrolling sheet at large text, h3s, the contrast test, the sub text as `aria-describedby` so "I'm a kid" stays the exact name. |

## The owner's OKs

- Plan: 2026-12-07, in the chat. The owner answered every question and
  said "use your recommendations"; taken as the OK on the plan.
  1. The word: "sign-in badge" (short: "badge") in place of "slip". So the
     rename list under "What changes" applies, `kidLogin.ts` included, and
     the scan covers it.
  2. The home page button: "Let's write".
  3. Task 12's "opens on the code step" is replaced: yes.
  4. This goes before task 16b: yes.
  5. Two pull requests (layout; then words, the printed badge, the server
     messages and the spec): yes.
- Mockup: 2026-12-07, the owner picked A ("A seems good but UX/UI looks too plain?"). A was restyled in the app's own look on the same canvas, https://claude.ai/artifact/3FKErGocLrAoPqBNZMvVpV; waiting for the owner's OK on the restyle.
