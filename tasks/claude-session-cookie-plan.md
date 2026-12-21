# Plan: "Are you Mia?" before a student's work shows

(The working copy, with the audits' details, is kept outside the repo.)

## Size

Big: kids' safety on shared computers, a new piece of screen, and it
touches `backend/controllers` and `backend/middlewares` (the session check
says when the login started). Stops: Audit A, a mockup and Audit B, tests
first, Audit C at high, the `security-auditor` agent, the low Claude
Security "scan changes".

## Goal

On a computer many kids share, a student's work shows only to someone who
says they are that student. A student's page that didn't just sign in asks
"Are you Mia?" (first name only) before anything of theirs is drawn. While
it asks, the top bar has only the logo.

It doesn't ask when the student plainly is still there: they only just
signed in, here (the server says the login is under a minute old, by its
own clock), or they reloaded a page they had already said "I'm Mia" on, a
moment after leaving it. Teachers, grown-ups and visitors are never asked.

"I'm not Mia" logs out and opens the sign-in pop-up.

## What this does not do

- It stops mix-ups, not a kid who means harm: anyone can press "I'm Mia".
- A tab left open is not asked again (a shorter, idle login is the later
  fix for that).
- "I'm not Mia" is a log-out: for a Google student it ends their login on
  every device, as Log out does today.

## What changes

- `backend/middlewares/auth.ts`, `backend/types/express.d.ts`: the request
  carries when its login token was signed.
- `backend/controllers/routes.ts`, `backend/contract/api.ts`: `GET /Login`
  also sends `loginAge` (whole seconds), as a new `UserInfo` schema for
  that answer only. Only whoever holds that login gets it.
- `client/src/gate.ts`: when to ask, and the tab's own note of who it let
  in (`sessionStorage`; in memory if that's blocked).
- `client/src/components/AreYou.tsx` and `paper.css`: the question, drawn
  in the sign-in pop-up's card, in the page. "I'm Mia" and "I'm not Mia"
  look alike.
- `client/src/components/NavbarComp.tsx`: the question (or "Loading...")
  in place of the page, and the top bar's logo only, while it asks.
- `client/src/actions/user.ts`, `reducers/session.ts`: the login's age is
  used once and never kept.
- `client/src/index.tsx`: a page the browser keeps (Back, Forward) asks
  again when it comes back.

## Tests (written first)

`client/src/components/AreYou.test.tsx`: when it asks and when it doesn't
(new tab, reload, Back, a restored tab, another student, a failed check,
a brand-new login, a background check); nothing of the student's on the
page while it asks; "I'm not Mia" for a kid and a Google student, and when
that fails; teachers, grown-ups, visitors; blocked storage.
`backend/tests/auth.test.ts`: `loginAge` is right, and missing for a token
dated in the future.

## Choices

1. Make the cookie end when the browser closes? No, not now.
2. When to ask? Every page load and return from Back or Forward, except a
   quick reload of a page in use or a sign-in just made here. Never on
   switching tabs.
3. A shorter, idle login? Later, its own plan.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A student who signs in sees their page at once | tests, and the existing pop-up sign-in tests | yes |
| A reload doesn't ask | tests | yes |
| Teachers, grown-ups and visitors are never asked | tests | yes |
| "Let someone else write" and "Forget me" work as today | NavbarComp tests; QA Wolf | tests yes |
| QA Wolf flows still find their names | the run; new names in the PR | |
| Wording and house rules | wording, contrast tests; a look at the page (desktop, phone, 320px with big text) | yes |

## Later, not in this PR

- A shorter, idle-based login.
- Other open tabs, after "I'm not Mia" in one tab.
- `.paper-btn` hover and press movement has no reduced-motion rule.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Claude Security, scan changes (low) | 0 findings | Verified; nothing to fix |
| 1 | C (high) | 1 / 8 / 1 | All taken or already fixed; tests added |
| 1 | Security review (security-auditor) | 2 / 3 / 2 | Both important ones fixed or already covered (every API answer is `no-store`, #527); tests added |
| 1 | B (mockup) | 3 / 7 / 0 | Taken: equal buttons, long names wrap, the failure note names the button |
| 4 | A | 3 / 6 / 0 | Taken |
| 3 | A | 3 / 6 / 0 | Taken: a simpler design without clocks in the browser |
| 2 | A | 2 / 6 / 1 | Taken: the login's age comes from the server |
| 1 | A | 3 / 8 / 3 | Taken |

## The owner's OKs

- Plan: the owner in the chat, Dec 20 ("Plan OK run checks").
- Mockup: the owner in the chat, Dec 20 ("Mockup OK build it"): "Are you
  Mia?" drawn in the sign-in card, "I'm Mia" and "I'm not Mia" the same
  weight.
