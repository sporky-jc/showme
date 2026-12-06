# Plan: only the site itself can log you out

## Size

Big, because it changes `backend/routes/routes.ts` and sign-in and
sign-out behavior.

## Goal

Another website can't sign a visitor out of Show ME, or sign them in to a
test account. Today a page on another site can post a hidden form to
`/api/Logout`. The browser doesn't send the session cookie with it
(`sameSite: "lax"`), but the answer still tells the browser to delete the
cookie, so the visitor is signed out. A kid in the middle of writing would
lose their place. `/api/auth/test` takes form posts too, but there it needs
a valid pass, so it only matters if a pass leaks.

Found by the code review of #247 on December 6, 2026 (an "older" finding).

How we'll know it worked after merge: QA Wolf's staging run passes,
including the flows that log out (`admin-menu`), and a hand check on
staging: Log out in the menu still signs you out.

## What changes

- `backend/routes/routes.ts`: put the `ownSite` check (already in
  `controllers/kidLogin.ts`, used by the kid sign-in routes) in front of
  `POST /Logout`. It refuses a request the browser marks as coming from
  another site (`Sec-Fetch-Site`) with 403. Not `fromSite`: the app's
  Log out button sends no body, so it has no JSON type.
- `POST /auth/test`: the same `ownSite` check, **only if** QA Wolf's flows
  still get through. Before building, read how the flows call it (Chi
  Sandbox workspace, read only). A flow that calls it from a page on
  another origin would get 403; then `/auth/test` is left out of this PR
  and the reason is written here.
- `ownSite` may move to a shared middleware file if routes need it from
  outside `kidLogin.ts`; no change to what it does.
- Tests first, in `backend/tests/`: a cross-site POST to `/Logout` gets
  403 and leaves the cookie alone; same-origin and no-header requests log
  out as before.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The app's Log out button signs you out (same-origin `/api` through Netlify) | New test with `Sec-Fetch-Site: same-origin`; hand check on staging after merge | |
| Logout still ends every session of a grown-up or teacher, and never a kid's other devices | Existing logout tests pass unchanged | |
| QA Wolf flows that sign in or log out still pass | Read the flows before building; QA Wolf staging run after merge | |
| Old browsers that send no `Sec-Fetch-Site` can still log out | New test with no header | |
| Kid sign-in routes and `POST /auth` unchanged | Diff touches only the two route lines (and a moved import) | |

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
| | | | |
