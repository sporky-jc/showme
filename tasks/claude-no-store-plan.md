# Plan: browsers don't keep copies of API answers

## Size

Big, because it's about student data: the API's answers hold kids' sentences
and names. The change is a few lines in `backend/app.ts`, which is not one of
the paths CLAUDE.md asks a security scan for, so: Audit A, the owner's OK,
tests first, Audit C at high, and the `security-auditor` agent (the
playbook's check for Big work outside the scan paths). No Claude Security
scan unless the owner asks for one. The step stays inline in `backend/app.ts`:
moved into `backend/middlewares/`, it would need a scan.

## Goal

Every answer from the API tells browsers not to keep a copy
(`Cache-Control: no-store`). Then a kid's sentences, the teacher's list or a
name can't be read back out of a shared school computer's browser cache
after they log out.

How we'll know it worked after merge: on staging, in the browser's network
tab, a public answer (`/api/features`) and a signed-in one (`/api/MyPage`)
both show `Cache-Control: no-store`. That also shows the header gets through
Netlify's forwarding.

## What changes

- `backend/app.ts`: one small step right after `express.static("public")`,
  before the "too large" check. It sets `Cache-Control: no-store` on every
  answer after it: every route, signed in or not, and the errors too (the
  413 "too large", the 400 for broken JSON, the 404 for an unknown address).
  One rule for all answers, so there's no list of routes to keep up to date.
- The cost: the Gallery list (`/Collections`) today often gets a short "not
  changed" (304) answer. After this, the browser downloads the whole list on
  each visit. Only bytes: the server builds the list either way, and the
  Gallery shows its saved copy first.
- `backend/tests/noStore.test.ts`: a signed-in answer, a signed-out answer,
  the sign-in answer (keeps its `Set-Cookie`), the 413, the 400 for broken
  JSON and a 404 each carry
  `Cache-Control: no-store`.

Left as they are:
- The site's own files on Netlify (`client/netlify.toml`): the built code,
  photos and films keep their cache times. They hold no kid's data.
- The backend's own `public` folder (served before the new step, as today).
- Log out already clears the app's saved state in the browser.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every route answers as before (same status and body) | the full backend suite passes | ✅ 3,450 pass |
| Signing in still sets the login cookie | the existing sign-in tests pass; the new test checks the sign-in answer keeps its `Set-Cookie` | ✅ |
| The 413 "too large" answer still comes first | the existing size test passes | ✅ |
| Netlify's cache rules for built files, photos and films | `client/netlify.toml` not in the diff | ✅ |
| The new step comes after `express.static` (the order of steps) | the new test fetches the one file in `backend/public` and sees no `no-store` | ✅ |
| QA Wolf flows | no screen or name changes; the flows on the PR | ✅ 42 of 42 passed (Dec 20) |

## Tools

| Job | Tool |
|---|---|
| Audit A: the plan | a fresh agent with the `doubt-driven-development` brief |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` at high, by a fresh agent |
| Security | the `security-auditor` agent (no Claude Security scan: not a CLAUDE.md path) |
| Check | the full backend suite; the 3 QA Wolf flows on the PR |

## Later, not in this PR

- Kids rarely log out on a shared computer (a kid has no Log out; they close
  the tab or use "Let someone else write"). The app's saved state in the
  browser then still holds the last kid's name. A later PR.
- The backend's `public` folder serves one source file. Harmless, later.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (high) | 0 / 3 / 0 | Taken: the Done column filled in; the plan's test list names the 400. Left: no 429 or 500 test (the same step covers them) |
| 1 | security-auditor | 0 / 1 / 2 | `no-store` alone is the right value; every answer covered. Left: the ETag (harmless). Older (later): Back after log out can show the last page; the browser's saved state keeps the last name |
| 1 | A | 0 / 5 / 2 | Taken: the step right after `express.static`, so 413, 400 and 404 answers are covered, with tests; the `security-auditor` agent and the tools table; the `public` file test says it checks the order; the Gallery's 304 cost said; a signed-in answer in the after-merge check. Older (later): the last kid's name stays in the browser's saved state; the backend serves one source file |

## The owner's OKs

- Plan: Dec 21, in the chat ("Plan OK")
