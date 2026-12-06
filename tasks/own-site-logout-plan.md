# Plan: another website can't log you out

## Size

Big, because it changes `backend/controllers/routes.ts` (sign-out).

## Goal

Another website can't sign a visitor out of Show ME. Today a page on another site can post a hidden form to
`/api/Logout`. The browser doesn't send the session cookie with it
(`sameSite: "lax"`), but the answer still tells the browser to delete the
cookie, so the visitor is signed out. A kid in the middle of writing would
lose their place.

Found by the code review of #247 on December 6, 2026 (an "older" finding).

How we'll know it worked after merge: QA Wolf's staging run passes,
including the flows that log out (`admin-menu`); a hand check on staging
(Log out in the menu still signs you out); and on staging,
`curl -X POST -i .../api/Logout` with no cookie answers with no
`Set-Cookie` that clears the session.

## What changes

Audit A offered two ways. This plan takes the smaller one, which doesn't
depend on the browser at all:

- `backend/controllers/routes.ts`, `logoutUser`: clear the cookie only when
  the request carries one with a value (`session=` with nothing
  in it counts as none). A hidden form on another site can't send the
  session cookie (`sameSite: "lax"`), so it can't clear it either. Every
  real Log out sends the cookie (even an expired one), so it clears as
  today. About 2 lines.
- Tests first, in `backend/tests/auth.test.ts`: a POST to `/Logout` with
  no cookie, an empty `session=`, or only other cookies answers 200 and
  sets no clearing cookie; with a cookie (current or expired) it clears it
  and ends the session as today. The old test that expected a no-cookie
  Log out to clear the cookie is replaced: that is the behavior this
  changes.

The other way, for the owner to choose instead: put the `ownSite` check
(already imported in `routes.ts`, used by the kid routes) in front of
`/Logout`. Checked on December 6: Netlify passes the browser's
`Sec-Fetch-Site` header to the backend (a cross-site GET to staging's
`/api/auth/device` got 403, same-origin 200). But it does nothing for
browsers that don't send the header, such as Safari before 16.4, so the
cookie check is the better fit. (An earlier version of this plan said
`ownSite` would also cover very old browsers that ignore `SameSite`. It
wouldn't: those browsers send no `Sec-Fetch-Site`, and `ownSite` lets such
requests through. Only a JSON-only check like `fromSite`, which needs the
client's Log out to send a JSON body, would. Left as a follow-up.)

`POST /auth/test` is left out: it needs a valid pass, and whether QA
Wolf's flows could call it cross-site can't be settled from this repo. It
goes on the follow-up list as its own PR.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The app's Log out button signs you out (same-origin `/api` through Netlify, cookie sent) | New test with a cookie; hand check on staging after merge | ✅ test (hand check after merge) |
| An expired login still gets its cookie cleared on Log out | New test with an expired token in the cookie | ✅ |
| Logout still ends every session of a grown-up or teacher, and never a kid's other devices | Existing logout tests pass unchanged | ✅ 2,099 pass |
| QA Wolf flows that sign in or log out still pass | The `qa-wolf` label on the PR, added outside the quiet hours, so a break shows before merge; QA Wolf staging run after merge | |
| Routes unchanged | The diff touches only `logoutUser` and tests | ✅ |

## The owner's OK

December 6, 2026, in the chat: "ok all three, cookie only", the security
scan and the `qa-wolf` label OK'd too.

## Tools

The playbook's defaults:

| Job | Tool |
|---|---|
| Understand an unclear ask | `interview-me` |
| Plan | `planning-and-task-breakdown`, written here |
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Mockup | none: no screen changes |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review` at high, run by a fresh agent |
| Security | `claude-security` "scan changes", low (CLAUDE.md path, the owner's words) |
| Check a screen | none: no screen changes; QA Wolf's staging run after merge |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (fresh agent) | 1 important: if Netlify dropped `Sec-Fetch-Site`, the `ownSite` fix would silently do nothing. 4 nits: a smaller fix (clear the cookie only when one is sent) also covers old Safari; no need to move `ownSite`; `/auth/test` can't be settled from the repo, split it out; run QA Wolf before merge. 1 older: the kid routes rely on the same header | Checked the header live: Netlify passes it (403 cross-site, 200 same-origin). Switched the plan to the cookie check, left `ownSite` as the owner's alternative, moved `/auth/test` to a follow-up, added the `qa-wolf` label before merge and a curl check after |
| 2 | A (fresh agent), fixes only | 1 important: this log was empty. The cookie approach holds (checked cookie name, parser, every Log out caller, the kid's device cookie, Chrome's Lax-on-POST exception). 3 nits: very old browsers that ignore SameSite still send the cookie, and adding `ownSite` too would cover them; "carries it" must mean non-empty; the Size line named the wrong file | Log filled in; non-empty rule and the Size line fixed; adding `ownSite` too is offered to the owner |
| C | Code review (high, fresh agent) | No important findings. 1 older: very old browsers that ignore SameSite still send the cookie, so the code comment claimed too much. 3 nits: the plan wrongly said `ownSite` would cover those browsers; a `j:`-style cookie value reads as empty (the server never sets one); no `tasks/playbook-log.md` yet | Comment softened to say what the code does; plan corrected; the rest listed for the owner |
