# Plan: a health check that asks the database

Item 6 of `tasks/claude-before-real-kids-plan.md`.

## Size

Normal: a new route in `backend/routes/routes.ts` (not a path CLAUDE.md
lists for a scan). No rate limit in `backend/middlewares` (see below), so
it stays Normal.

## Goal

An uptime check (a robot that visits every few minutes, item 7) can tell
whether the server **and** its database work. `/version` can't: it answers
even when the database is down.

"ok" means the database can be reached and answers a ping, not that every
write will work (a full disk, say). That's enough for an uptime check.

How we'll know it worked: after merge, `GET /health` on staging answers
200 `{ "database": "ok" }`.

## What changes

- `backend/routes/health.ts` (new):
  - `GET /health` answers 200 `{ "database": "ok" }` when the database
    answers a ping, and 503 `{ "database": "down" }` when it doesn't.
  - "Down" when mongoose isn't connected, or the ping fails, or takes over
    3 seconds (it never waits for mongoose's 10-second hold). A server that
    has just started and is still connecting is waited for, up to 8 seconds
    in all, so a cold start isn't called "down". Any error is "down", never
    a 500.
  - One check every 10 seconds at most per server: requests in between get
    the last answer, and requests during a check share it. So no visitor
    can make the database work harder by calling it often, and it needs no
    rate limit.
  - When the database is down, one warning log line
    (`health: "database-down"`), which an alarm can key on. No address and
    no error text (it can hold the connection string). The request log also
    writes its usual line for a 503 (at ERROR, as for every 5xx), so a
    "server errors" alarm fires too; item 7's how-to says so.
  - The answer holds nothing else: no version, no counts, no error text.
- `backend/routes/routes.ts`: `router.get("/health", health)`.
- `backend/tests/health.test.ts` (new, written first): ok with the test
  database; down when not connected; down when the ping fails or hangs
  (real time, 3 s); a cold start that is still connecting is ok; calls
  while a ping is out share it (a ping resolved by hand); a cached "down"
  turns back to "ok"; the answer holds only `database`; the down log line,
  with no error text.
- `docs/what-to-do-when.md` names `/health` later, with item 7 (that file
  is in PR #538, not merged yet).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| `/version`, `/features` and every other route | Existing tests pass | |
| Nothing secret or about a kid in the answer or the log line | Test checks the exact body and log fields | |
| No file in `backend/controllers`, `middlewares`, `config`, `reviewer` or `.github/workflows` changes | `git diff --stat` | |
| The no-store header rule (#527) applies to `/health` too | Test | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C1 | Fresh code reviewer (medium) | 0 / 5 / 0 | All taken: a check clears only its own place; the slow-ping test checks it waited 3 s; the sharing test waits on a real signal (calls that joined), not a sleep; a logger fault can't change the answer; a cached "down" is shown to skip the ping. 16 tests pass; tsc clean. |
| A2 | Same agent, fix only | 0 / 2 / 0 | Fixed. Nits taken: the cold-start test now really waits (a slow connect is ok; one that never connects is 503 after 8 s); the uptime check's timeout (15 s) goes in item 7's how-to. Full backend run: 3 timing tests in other files failed under load (102 ms vs 100 ms; a 5 s timeout) and pass on their own. |
| A1 | Fresh agent | 1 / 5 / 0 | Important: a cold start (still connecting) was called "down" and would set off alarms; now it waits up to 8 s, with a test. Nits taken: the request log's 503 line noted for item 7; the docs line moved to item 7; the shared-ping test made exact, plus a "down turns back to ok" test; timer and errors tidied (any error is "down"); "ok" means reachable. |

## The owner's OKs

- Plan: under the standing permissions, part of "Build the no-email
  items", Dec 20 PT.
