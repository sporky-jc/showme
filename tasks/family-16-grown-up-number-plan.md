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
  `fromSite`): body `{ number, code? }`. The family comes from the code,
  or, with no code, from the kids this device knows when they are all of
  one family. A right number is used up in one database step (find and
  clear together), then: `once` starts a one-hour session for the kid and
  touches no device cookie or device list; `ours` calls the existing
  `knowKid(..., "grownUp")` for each ticked kid, and starts a session only
  when exactly one kid was ticked (otherwise the answer says to show
  "Who's writing?"). A wrong number adds one to the number's own count in
  one step; the fifth kills it. One answer for wrong, used, ended, dead,
  no family and paused, so nothing is learned from it (paused gets its own
  words in task 17). It never reads or writes the secret-word counts.
- Tests first: `backend/tests/kidLogin.test.ts` (right, wrong, used,
  ended, dead after 5, two requests at once, another site, not JSON, flag
  off, paused, a kid who is in a wait on secret words, `once` leaves
  nothing, `ours` lasts a year, the clock moved 31 minutes),
  `backend/tests/classes.test.ts` (own family only, another family's kid,
  "New secret" and "New code" clear it), `backend/tests/privacy.test.ts`
  (no answer holds the stored number).

**16b, the screens (mockups first):**

- `client/src/pages/MyKids.tsx`: "Get a number for your kid": pick "Just
  this once" (one kid) or "This is our device" (tick kids), then the
  number shown big in two groups of three with how long it lasts, and
  "Someone tried wrong numbers. Press New code." when one died.
- `client/src/pages/Login.tsx`: "I have a number from my grown-up" on the
  first step (not coral: "I have my slip" stays the one coral button),
  then the code (skipped when the device knows kids of one family), then
  the number. "I forgot" stays as it is.
- `client/src/api/index.ts`, `client/src/theme/paper.css` (tokens only).
- Tests first: `client/src/pages/MyKids.test.tsx`,
  `client/src/pages/Login.test.tsx`.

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
3. **After "Just this once", when the hour runs out** the kid is asked for
   their secret words (task 14's rule for a device that doesn't know
   them), or needs a new number. Recommended: leave it; the message
   already says to ask their grown-up.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `classCodes` off, the new routes answer "Not found" and the site is as today | `kidLogin.test.ts`, `classes.test.ts`, `features.test.ts` | |
| Slip sign-in, tap your name, "Yes, it's ours" and forget work as today | the existing `kidLogin.test.ts` cases pass with no edits | |
| The waits on wrong secret words: a number, right or wrong, never reads or changes them | a new `kidLogin.test.ts` case, both ways | |
| No session lasts longer than an hour | a test on the session cookie after each kind of number | |
| A kid's sign-in by number never raises `tokenVersion` (nobody is signed out elsewhere) | `kidLogin.test.ts` | |
| A grown-up reaches only their own family and kids | `classes.test.ts`: another family's id, another family's kid in `kidIds` | |
| No answer holds secret words, the stored number or a parent's email | `privacy.test.ts` | |
| "Just this once" leaves nothing on the device or the kid's device list | `kidLogin.test.ts`: no device cookie set, `devices` unchanged | |
| A device holds 8 kids at most, a kid 10 devices at most | `kidLogin.test.ts` with a full cookie and a full list | |
| Requests from another site, or not JSON, change nothing | `kidLogin.test.ts` | |
| Test accounts still work: the test parent gets a number for a `test-kid-` | `testlogin.test.ts` | |
| `backend/reviewer/` and `backend/tagger/` | `git diff --stat staging` shows neither | |
| Names QA Wolf flows use on My kids and the pop-up ("My kids", "Add a kid", "Show secret for …", "Print slip for …", "New code", "I have my slip", "Who's writing?", "Start writing", "I forgot", "I'm a grown-up", "Not now") | the existing component tests pass with no edits; new names listed in the pull request; new names tried in a real browser for clashes | |
| "I have my slip" is the only coral button in the pop-up | `Login.test.tsx`; a look at the page | |
| House rules: plain American words, paper.css tokens, 44px targets, real buttons and labels, reduced motion | `wording.test.ts`, `contrast.test.ts`, Audit B and the accessibility auditor on the built screens | |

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
