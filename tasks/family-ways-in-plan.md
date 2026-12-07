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
   slip" (kids), "I'm a grown-up" (grown-ups), "I sign in with Google"
   (today's students, as a small link that looks like it is for grown-ups
   too), and "Not now". Task 16 will add a fourth, "I have a number from my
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
| A grown-up | returning | Sign in with Google, to reach My kids |
| One of today's Google students, not yet moved | returning | Google, without looking like it is for grown-ups only |

## Three directions for the mockups

Each shown on the home page, the pop-up's first step, the code step, and a
returning kid's device, at phone (390px) and web (1280px).

- **A. "Who's here?"** The home page button becomes a plain "Sign in"
  (with "Sign up" for grown-ups beside it). The pop-up first asks: "I'm a
  kid" or "I'm a grown-up", two big picture buttons. A kid then picks how:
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
  "Grown-ups" ("Sign up", "Sign in with Google"). The home page button
  becomes "Sign in". Today's Google students get "I use Google" under
  Kids.

In all three: "Who's writing?" names come first on a device that knows
kids; "I forgot" is on every kid step; there is still exactly one coral
button on a screen; nothing after the code step changes (tap your name,
secret words, the family-device question).

## What changes (once a direction is picked)

- `client/src/pages/Login.tsx`: the first step, and the words on the code
  step. The steps after it stay.
- `client/src/pages/Welcome.tsx`, `client/src/components/WelcomeFilm.tsx`,
  `client/src/components/loginPopup.ts`: the home page button and where it
  opens the pop-up.
- `client/src/pages/MyKids.tsx`: the printed slip's "Tap ..." line.
- `backend/controllers/auth.ts`: the `NO_ACCOUNT` message names the new
  button. Nothing else in the file.
- `client/src/theme/paper.css` (tokens only), a small slip picture (inline
  SVG, no outside file).
- `spec/SPEC-family-sign-up.md`: the "Kid-facing buttons" line and the
  ways in, so the spec matches.
- Tests first: `client/src/pages/Login.test.tsx`, `Welcome.test.tsx`,
  `WelcomeFilm.test.tsx`, `Home.test.tsx`, `MyKids.test.tsx`,
  `backend/tests/auth.test.ts` (the message), `client/src/wording.test.ts`.

**Task 16 fits in, not on top:** the number door is drawn in every
mockup. It is built hidden until task 16a's server routes are merged, and
task 16b then only adds the number step behind it. So this redesign goes
before 16b.

## Questions for the owner (Understand)

1. **Keep the word "slip"?** Options: keep "slip" and always show its
   picture; or call it something a kid already knows, such as "sign-in
   card" (the printed page, My kids and the spec would all follow).
   Recommended: keep "slip" with the picture (parents already have printed
   ones), unless the mockups show otherwise.
2. **The home page button:** recommended a plain "Sign in" for everyone,
   with "Sign up" for grown-ups beside it, instead of a kid-only button.
3. **Task 12's choice (decision c in the handoff):** the home page's
   button opened the pop-up straight on the code step. This redesign
   replaces that. OK?
4. **Order:** recommended this before task 16b (the number screens), so
   the number door is designed once.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `classCodes` off: the home page's "Sign in with Google" and the Google pop-up exactly as today | the existing flag-off cases in `Login.test.tsx`, `Welcome.test.tsx`, `Home.test.tsx` pass with no edits | |
| From the code step on, a slip sign-in works as today: tap your name, secret words, waits, "I forgot", the family-device question, closing it counts as "No" | the existing `Login.test.tsx` cases for those steps pass; only the names of the first-step buttons are edited | |
| "Who's writing?" shows the device's kids first, and nobody can forget another kid from it | `Login.test.tsx` | |
| Google never offers itself: no One Tap, its script loads only on the grown-up (or Google student) path | `Login.test.tsx` (script not loaded on the first step) | |
| The birth-year question comes before Google for a grown-up, and the under-18 answer holds for a day | the existing `Login.test.tsx` cases | |
| An unmoved Google student still gets in exactly as today, without the birth-year question | `Login.test.tsx` | |
| A grown-up's home page still shows "My kids" | `Welcome.test.tsx` | |
| One coral button per screen, with dark ink text | `Login.test.tsx`, `contrast.test.ts`, a look at the page | |
| The pop-up keeps the keyboard inside, closes on Escape, gives focus back, and its sheet stops moving under reduced motion | the existing dialog cases in `Login.test.tsx`; the browser look with reduced motion | |
| The printed slip, the "No account yet" message and the button use the same words | `MyKids.test.tsx`, `backend/tests/auth.test.ts` | |
| Nothing else in `backend/controllers/auth.ts` changes | `git diff staging -- backend/controllers/auth.ts` is one string | |
| The test login QA Wolf uses still works | `testlogin.test.ts`; existing QA Wolf flows outside quiet hours | |
| House rules: plain American words (and no "your class" or "class code"), tokens, 44px targets, real buttons and labels | `wording.test.ts`, `contrast.test.ts`, Audit B, the accessibility auditor | |
| Names QA Wolf flows use: "Hi! Ready to write?", "Not now", "Who's writing?", "Start writing", "I forgot", "Close" stay; every name that changes ("I have my slip", maybe "I'm a grown-up", "I sign in with Google", "Type the code on your slip") is listed in the pull request and tried in a real browser for clashes | the pull request; a browser check with loose name lookups | |
| `backend/reviewer/`, `backend/tagger/` | `git diff --stat staging` shows neither | |
| PR #247 (`claude/sign-in-json-only`) also edits `backend/controllers/auth.ts` | rebase on it if it merges first; touch only the message string | |

## Tools

| Job | Tool |
|---|---|
| All | the playbook's defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- Mockup:
