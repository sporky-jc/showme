# Plan: a number from the grown-up (family sign-up, task 16)

Task 16 of `tasks/family-sign-up-plan.md`; the spec is
`spec/SPEC-family-sign-up.md` ("A number from your grown-up"). Everything
stays off unless the `classCodes` flag is on.

## Size

Big, because it touches `backend/controllers` (a new way to sign a kid in),
kids' safety, new screens on My kids and in the join pop-up, and will pass
300 changed lines.

Stops still to make, in order: this plan, Audit A, the owner's OK on the
plan, the mockups with Audit B and the owner's pick, then build (tests
first), the check, Audit C at high with the accessibility auditor, the
Claude Security "scan changes" at low (with the owner's Yes), the pull
request, and after merge the look at staging.

## Goal

A grown-up on My kids gets a 6-digit number. Typed on the kids' device, it
gets a kid in with no secret words: either "Just this once" (one kid, the
device remembers nothing) or "This is our device" (the ticked kids are
known there for a year from last use).

How we'll know it worked after merge: on staging, the test parent gets a
number of each kind and a test kid gets in with it (by hand first, then the
owed QA Wolf flow "a kid joins with a number", outside quiet hours). Spec
success criteria 7 and 9.

## What changes

Two pull requests, so each stays small and the server part can be scanned
before any screen uses it (as tasks 4 and 5 came before 12 and 13).

**16a, the server (no screen changes, so no mockup):**

- `backend/models/class.ts`: one `number` on a family: a scrambled copy
  (HMAC with the server's secret, since 6 digits alone could be guessed
  from a plain hash), when it ends, the kind (`once` or `ours`), the kid
  ids, wrong tries so far, and whether it died from wrong tries.
- `backend/controllers/classes.ts`, `backend/routes/routes.ts`:
  `POST /Family/:id/number` (role `grownUp`, own family and own kids only):
  body `{ kind, kidIds }`, exactly one kid for `once`, one to six for
  `ours`. Answers the number once; a new number replaces the old one.
  Refused while the family is paused. `GET /Family` also says whether a
  number is live, until when, and whether the last one died from wrong
  tries (never the number itself). "New secret" and "New code" clear a
  live number. (Pause will too, in task 17: this plan only leaves the one
  function for it to call.)
- `backend/controllers/kidLogin.ts`, `backend/routes/routes.ts`,
  `backend/contract/api.ts`: `POST /auth/number` (`classCodesOn`,
  `fromSite`): body `{ number, code? }`.
  - **Which family.** From the code. With no code, from the kids this
    device knows, counting only entries a tap would work for
    (`deviceEntry`: key on the kid's list, date ahead), and only when
    they are all of one family. `GET /auth/device` gains `oneFamily`
    (true or false), so the pop-up knows whether to ask for the code
    without the sign-in answer giving anything away. A paused family's
    kids don't count, as the list itself leaves them out. When the code
    is skipped, the number step always has a plain "Use a code" button,
    so a kid from another family on a friend's computer can still type
    theirs.
  - **Count first, in one step.** Every try first adds one to the
    number's own count, in a single update that only matches a live
    number (not ended, not dead, family not paused, count under 5). Only
    a try that got its count is then compared. So tries sent together
    can never get more than 5 looks. The fifth wrong one marks it dead.
  - **A right number is used up in one more single step** (find the
    number by its scrambled copy and clear it together), so two devices
    can't both use it.
  - **Then, each stored kid is checked again** (still role `kid`, still
    of this family). `once` starts a one-hour session for the kid and
    touches no device cookie or device list. `ours` uses a new
    many-kid form of `knowKid` that reads the cookie once and writes it
    once, so every ticked kid is kept, kids the device already knew stay
    (up to 8, newest first; a kid pushed past 8 has this device's key
    taken off their list, as today), and each ticked kid gets exactly
    one new device. It starts a session only when exactly one kid is
    left after the check;
    with more, any session cookie already on the device is ended and the
    answer says to show "Who's writing?".
  - A kid who gets a session is marked `signedIn`, as a slip and a tap
    do, so "Pick another name" stops. A ticked kid who has only become
    known is marked on their first tap, as today.
  - A database failure after the number is used up loses the number;
    the grown-up makes a new one. Accepted.
  - If no stored kid is left, the number is still used up and the answer
    is the one failure answer. If some are left, those are set up.
  - One answer (401, under `/auth/`, which the client's log-out rule
    skips) for wrong, used, ended, dead, no family and paused (paused
    gets its own words in task 17). It never reads or writes the
    secret-word counts.
- `backend/controllers/testLogin.ts`: the test parent's `fresh` also
  clears a number and its "died" mark.
- `GET /Family` only gains fields; the My kids page as it is today keeps
  working between 16a and 16b. The pull request says the two new routes
  are live on staging with no screen yet.
- Tests first: `backend/tests/kidLogin.test.ts` (right, wrong, used,
  ended, dead after 5, two right requests at once, 20 wrong at once then
  the right one is refused, another site, not JSON, flag off, paused, a
  kid who is in a wait on secret words, `once` leaves nothing, `ours`
  lasts a year, 3 ticked and all 3 show in `GET /auth/device` with one
  new device each, 6 ticked on a device already holding 8, a device
  signed out everywhere can't use the no-code way, the clock moved 31
  minutes),
  `backend/tests/classes.test.ts` (own family only, another family's kid,
  "New secret" and "New code" clear it), `backend/tests/privacy.test.ts`
  (no answer holds the stored number).

**16b, the screens (mockups first):**

- `client/src/pages/MyKids.tsx`: "Get a number for your kid": pick "Just
  this once" (one kid) or "This is our device" (tick kids), then the
  number shown big in two groups of three with how long it lasts, and
  "Someone tried wrong numbers. Press New code." when one died.
- `client/src/pages/Login.tsx`: "I have a number from my grown-up" on the
  kid's "How do you get in?" step (#355), under "I have my badge", which
  stays the one coral button there; then the code (skipped when the device
  knows kids of one family, with "Use a code"), then the number. "I
  forgot" stays as it is. The button's words go in `client/src/wayIn.ts`.
- `client/src/api/index.ts`, `client/src/theme/paper.css` (tokens only).
- Tests first: `client/src/pages/MyKids.test.tsx`,
  `client/src/pages/Login.test.tsx`, and one case in
  `client/src/api/interceptors.test.ts` (a refused number logs nobody out).

## Questions for the owner (Understand)

1. **Split into 16a and 16b?** Recommended: yes. 16a can then be built,
   audited and scanned while the mockups for 16b are looked at.
2. **"This is our device" with more than one kid ticked:** after the
   number, show "Who's writing?" and let a kid tap. A ticked kid whose
   notebook is kept private would then type their secret words on that
   tap, as on any other day. The spec says "Nobody types a secret word."
   Recommended: keep it that way (private stays private; with one kid
   ticked they go straight in). The other choice: a name list right after
   the number where any ticked kid goes in once without words.
3. **How does the pop-up know to skip the code?** Planned: the list for
   "Who's writing?" also says whether this device's kids are all of one
   family. Nothing else is told.
4. **"Someone tried wrong numbers. Press New code."** Recommended: it
   goes away on "New code" or when the next number is made.
5. **Should "Sign out on every device" also end a live number?** The
   spec lists only "New secret", "New code" and pause. Recommended:
   leave it as the spec has it.
6. **The scrambling key:** recommended: the server's existing secret
   with the family's id mixed in, so no new secret is needed.
7. **After "Just this once", when the hour runs out** the kid is asked for
   their secret words (task 14's rule for a device that doesn't know
   them), or needs a new number. Recommended: leave it; the message
   already says to ask their grown-up.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `classCodes` off, the new routes answer "Not found" and the site is as today | `kidLogin.test.ts`, `classes.test.ts`, `features.test.ts` | |
| Slip sign-in, tap your name, "Yes, it's ours" and forget work as today | the existing `kidLogin.test.ts` cases pass; the only edit is `oneFamily: true` in the one case that matches a whole answer listing kids of one family (`oneFamily` is sent only when true, so every other answer stays as it is) | |
| The waits on wrong secret words: a number, right or wrong, never reads or changes them | a new `kidLogin.test.ts` case, both ways | |
| No session lasts longer than an hour | a test on the session cookie after each kind of number | |
| A kid's sign-in by number never raises `tokenVersion` (nobody is signed out elsewhere) | `kidLogin.test.ts` | |
| A grown-up reaches only their own family and kids | `classes.test.ts`: another family's id, another family's kid in `kidIds` | |
| No answer holds secret words, the stored number or a parent's email | `privacy.test.ts` | |
| "Just this once" leaves nothing on the device or the kid's device list | `kidLogin.test.ts`: no device cookie set, `devices` unchanged | |
| A device holds 8 kids at most, a kid 10 devices at most | `kidLogin.test.ts`: 6 ticked on a device already holding 8; a kid with a full list | |
| Kids a device already knows stay known after an "ours" number (up to 8 in all, newest first) | `kidLogin.test.ts` |  |
| "Sign out on every device" still ends devices a number set up | `kidLogin.test.ts` | |
| "Pick another name" stops once a kid has got in, by number too | `classes.test.ts` | |
| My kids as it is today still loads between 16a and 16b | `MyKids.test.tsx` passes with no edits on 16a | |
| The test parent's `fresh` leaves no number behind | `testlogin.test.ts` | |
| Requests from another site, or not JSON, change nothing | `kidLogin.test.ts` | |
| Test accounts still work: the test parent gets a number for a `test-kid-` | `testlogin.test.ts` | |
| `backend/reviewer/` and `backend/tagger/` | `git diff --stat staging` shows neither | |
| Names QA Wolf flows use on My kids and the pop-up ("My kids", "Add a kid", "Show secret for …", "Print badge for …", "New code", "Let's write", "I'm a kid", "I have my badge", "Who's writing?", "Start writing", "I forgot", "I'm a grown-up", "Not now") | the existing component tests pass with no edits; new names listed in the pull request; new names tried in a real browser for clashes | |
| One coral button per pop-up step ("I'm a kid" on "Who's here?", "I have my badge" on the kid's step) | `Login.test.tsx`; a look at the page | |
| House rules: plain American words, paper.css tokens, 44px targets, real buttons and labels, reduced motion | `wording.test.ts`, `contrast.test.ts`, Audit B and the accessibility auditor on the built screens | |

## Tools

| Job | Tool |
|---|---|
| All | the playbook's defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent, doubt-driven) | 7 important: `knowKid` in a loop loses kids; parallel wrong guesses pass 5; a number never set `signedIn`; the pop-up can't know when to skip the code; stale cookie entries counted for the no-code way; used up but no kid left; gaps in the list. 8 nits: pause inside the one step; which key scrambles; a left-over session under "Who's writing?"; when the "wrong numbers" line goes; "Sign out on every device" and a live number; routes live with no screen; a client test for the 401; owner questions. 1 older: "New secret" and the number-clear are two writes (as today's code). | All 7 fixed in this plan. Nits: pause, left-over session, routes note and client test taken into the plan; the rest are questions 3 to 6. Older: listed for the owner. |
| 2 | A: fixes only (fresh agent) | 5 of 7 fixed. 2 important: with the code skipped, a kid from another family on a friend's computer had no way to type their code (and their tries spent the other family's number); the new `oneFamily` field breaks two exact-match test cases the list said would pass with no edits. 6 nits: "up to 8" in the list; keys of kids pushed past 8; `signedIn` for a kid who only became known; "exactly one kid" after the check; a failure after use-up; paused kids and `oneFamily`. | Both fixed in this plan after the round ("Use a code" button; the row names the two edited cases). All 6 nits taken in. These last fixes have not been audited: by the playbook, after 2 rounds it's the owner's call. |
| C | 16a: security auditor (fresh agent) | 0 critical or high. 1 important (low): "ours" for more than 8 kids would leave year-long devices no cookie holds (only the owner's families can have that many). 2 nits: "Sign out on every device" doesn't end a number (the owner's answer 5); a millisecond race between "New secret" and a number in use. 1 older: a 500 sends the error's text. | Fixed: at most 8 kids a number, only kept entries pushed; "New secret" ends the number first. Answer 5 stands. |
| C | 16a: code review at high (fresh agent) | 1 important: with no code, a paused family's kids were counted, so a device told to skip the code (paused kids are left out of "Who's writing?") could never use a number. 5 nits: up to 8 kids, not 6; an empty code counted as a code; the 20-at-once test didn't prove 5 looks; a number used up just before "New secret" or "Sign out on every device" could still add a device; tests the list names (privacy, waits both ways, a test kid, a full device list). 1 older: dropped keys are pulled before any push. | Fixed: paused families left out; empty code is no code; the test now counts the looks; each kid's device is added only at the token version it was read at; a wrong-number test for the waits. Left: 8 is the most a device holds (the plan said 6, the family size); the privacy, test-kid and full-list tests are covered by the answer checks and existing tests, listed for the owner. Fixes not audited again. |
| S | 16a: Claude Security scan-changes at low (the owner's Yes) | 0 findings, verified, 44 seconds. | Nothing to fix. |
| B | 16b mockups (https://claude.ai/artifact/64hnbw5oqQVDCcd2fLtNsZ): accessibility auditor (fresh agent) | 3 important: C's "Step 1 of 2" is violet at 4.37:1; B makes one family number look like one per kid (a number on Leo's card stops Mia's); the big number's aria-label on a `<p>`. 13 nits: "This device" means the grown-up's phone; focus to the new number; C's caption said My kids shows the number; a second coral button on My kids; heading levels as today; the new button's labelledby and describedby; weak button edges; spaces typed in the number; help tied to the code box; a designer line on the kid's screen; B's "anyone else" for once and C's once step not drawn; B lacks New code; translate="no" on kid names. 2 older: the Close button's raw color; two coral buttons under New code. | Fixed in the mockups: the step color, the hidden spelled number, "the device they type it on", C's caption, "Get a number" no longer coral, h3, the edge, one-time-code, the help tie, the designer line gone, translate="no". B's problem is noted on the canvas for the owner. The rest go into the build. |
| C | 16b: code review at high (fresh agent) | 2 important: a number stayed on the page after "New secret" ended it; the family captured before the wait overwrote a kid added (or a box ticked) meanwhile. 6 nits: a number shown past its time; "Back" kept an old error; a failed refetch after "Who's writing?" left no word; a code of only dashes counted as none; "Tick" isn't American; no test for a device of two families. 1 older: device counts after "New secret". | Fixed, each with a test: New secret ends the number on the page; only the family's number changes, on its newest copy; the time is re-read every 30 seconds; Back clears the error; "You're set up. Close this and open it again"; a code needs a letter or digit; "Pick a kid"; a two-family device asks the code. Older left. |
| C | 16b: accessibility auditor on the built screens (fresh agent) | 1 important: the same "Back" kept the old error, now on the right box. 3 nits: focus lost when "Start writing" or "Get a number" turned disabled; "Pick a kid" not tied to the kids group; the kid grid 6px too wide at 320px with 200% text. 3 older: the code line at 320px; h1 then h3; two things said at once when the number shows (to check by hand). | Fixed: Back; aria-disabled so focus stays; the error is tied to the group and focus goes to the first kid; the grid fits. Older left. |

## The owner's OKs

- Plan: 2026-12-07, in the chat: "plan OK, use your recommendations". So:
  1. Two pull requests: 16a the server, 16b the screens.
  2. "This is our device" with several kids: a private kid still types
     their secret words on their tap.
  3. The pop-up learns from "Who's writing?" whether the device's kids are
     all of one family, and skips the code then, with "Use a code".
  4. "Someone tried wrong numbers" goes away on "New code" or the next
     number.
  5. "Sign out on every device" does not end a live number. Changed by
     the owner on 2026-12-07, after the security audit: it does end it,
     so a lost tablet's number can't add the tablet back.
  6. The number is scrambled with the server's existing secret, the
     family's id mixed in.
  7. After "Just this once", when the hour is up, the kid types their
     secret words or gets a new number.
  The plan was written before the new way in (#355, #356); 16b's screen
  lines above were brought up to the new layout after this OK.
- Mockup (16b): 2026-12-07, in the chat: A, one box for the family ("this design works"), after seeing it with five kids. Canvas: https://claude.ai/artifact/64hnbw5oqQVDCcd2fLtNsZ
