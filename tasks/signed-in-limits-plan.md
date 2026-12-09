# Plan: a per-minute limit on the signed-in routes that have none

Read `.claude/playbook.md` first. Nothing is built until the owner OKs this.

## Size

Big, because it touches `backend/middlewares` (`rateLimit.ts`). It needs a
security scan ("scan changes" at `low`) before a merge is asked for.

## Goal

Every route that looks up a signed-in user takes only so many requests a
minute from that user. Five have no limit today: `GET /MyPage`, `GET /Login`,
`GET /Admin`, `PATCH /Admin` and `POST /Logout`. Nobody using the app
normally ever notices.

It closes the seven open CodeQL "Missing rate limiting" alerts on signed-in
routes (two on `GET /MyPage`, two on `GET /Login`, three on `PATCH /Admin`;
matched by their lines in the owner's list, 9 December 2026).

How we'll know it worked after merge:

- The seven alerts close by themselves on `staging`'s next CodeQL run.
- On staging (this session can reach it), signing in, My sentences and the
  Teacher page work as before, and QA Wolf's flows stay green (run outside
  quiet hours).

**Where it stands:** merged into `staging` on 9 December 2026 (#403), on the owner's ask. Staging runs it: signed-out requests still get 401, never 429. After the merge the new tests made other test files fail to start now and then (they opened thousands of ports); #404 fixes that, test code only.

## What changes

One pull request, the same way the other per-user limits work: one limit
for the four routes that run the login check, and a small one for logging
out.

- `backend/middlewares/rateLimit.ts`: `signedInRateLimit`, with its count
  store. 300 requests a minute per signed-in user, counted over `GET /MyPage`,
  `GET /Login`, `GET /Admin` and `PATCH /Admin` together.
  - Counted by the user in the login cookie, before the database lookup,
    like the likes limit.
  - A request with no valid login isn't counted: it gets its 401 as today,
    with no database lookup. (A shared count for signed-out visitors would
    let one visitor's requests block another's.)
  - A request the login check then refuses (401) is taken off the count, as
    the other limits do. (It still costs its lookup; that is how the other
    limits work today and it stays.)
  - The staging test accounts (ids starting `test-`) are skipped: every QA
    Wolf run shares them, so many runs at once could add up to the limit
    where no real user would. They only exist on staging.
  - Past the limit: 429, "Too many requests. Wait a minute, then try again."
    (the words the likes limit already uses).
- `backend/middlewares/rateLimit.ts`: `logoutRateLimit`, with its own count:
  30 a minute per user in the login cookie; no login, not counted. Its own
  count, because logging out answers 200 even to a login that was already
  cancelled, so those can't be taken off the count. Kept apart, a copy of an
  old login can never use up the count the pages need. The most it could do
  is make "log out" fail for a minute, with the line the app already shows
  when logging out fails.
- `backend/routes/routes.ts`: each limiter goes first on its routes.
- `backend/tests/setup.ts`: the new count starts each test at zero.
- `backend/tests/signedInLimit.test.ts` (new), written first.
- No client change, no screen change, no new package. If a 429 ever did
  come back, nobody is logged out and no typed words are lost: the pages
  show the lines they already show when a request fails.

Why 300: none of these is asked on a timer. Opening the app sends one,
opening a page one more, and a teacher deciding as fast as the page allows
sends about 60 a minute (120 if every one failed). 300 is far past a
person. Counts live in each server's memory, so it damps a flood rather
than being exact, like the others.

A smaller way exists (dismiss the alerts; the server count is capped). This
is the smallest change that closes them.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The five routes answer as today under the limit | `mypage`, `auth`, `admin` and the other test files that call them pass untouched | |
| A signed-out visitor still gets 401 from `GET /Login`, never 429, however many others ask | Test: 400 signed-out requests, all 401 | |
| One user at the limit doesn't slow another | Test with two users | |
| A cancelled login doesn't use up its user's count for the four page routes, by any of the five routes | Test: 401s taken off; 40 log-outs with a cancelled login, then the pages still answer | |
| A teacher clearing a long queue fast (one `PATCH /Admin` each) | Test: 120 decisions in a minute pass | |
| A user who isn't a teacher still gets 403 from `/Admin` | `admin.test.ts` untouched | |
| A cancelled login's 401 still says `ended: true` | Test | |
| Logging out works, cancels the login and clears the cookie; with no login it answers as today | `auth.test.ts` untouched; test: log out after 10 other requests | |
| QA Wolf's shared test accounts never hit it | Test: a `test-` account past 300 still passes; flows on staging | |
| The app's "who is signed in" check on opening, and the quiet renewal | No client change; a look at staging | |
| Other limits (likes, saves, tips, decisions, classes, test logins) | Their tests untouched; a separate count | |
| No user id in logs or the 429 answer | Test on the answer; Audit C | |
| Names QA Wolf finds things by | No screen or wording change | |

## Tools

| Job | Tool |
|---|---|
| Defaults, plus the security scan on the branch | The owner's words on its time and tokens are needed first |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A r1 | Fresh code reviewer | 2 important: `POST /Logout` also reads the login and writes with no limit; the alerts-to-routes match wasn't checked. Nits: the teacher row's flow, say what a 429 would show, two missing table rows, too much detail for a public repo. Older: a refused login isn't counted but still costs a lookup. Confirmed: 300 is safe (worst real use about 120), no route is on a timer, skipping `test-` accounts and no-login requests is sound. | `/Logout` added; alerts matched by line; rows and wording fixed; the older item accepted in writing. |
| A r2 | Fresh code reviewer, fixes only | All round 1 items dealt with. 1 new important: on the shared count, logging out with an already cancelled login answers 200, so it would stay on the count and could use up the real user's. Nit: say what a 429 on log out shows. | Log out gets its own small count; the table row and a test cover it; the nit is written in. |
| C r1 | Fresh code reviewer, high, with probes against the app | No important finding. Nits: past the log-out limit the cookie wasn't cleared, and an old login's copy could keep log out failing for as long as it keeps sending (not "a minute"); log out didn't skip the test accounts; the 120-decisions test was weak; one comment; spelling. Older, for their own pull requests: with many requests at once, a canceled login's requests can hold up a small limit (seen on the tips limit); a request hung up before its answer is taken off the count. | Cookie now cleared past the limit; test accounts skipped on log out; tests and comments fixed. The two older items go to the owner. No round 2: nits only. |
| Scan | Claude Security, "scan changes" at low, on `9b7a82f` | 1 finding, low, verified: log-outs with a copy of an old, canceled login could use up the count and keep the user's own log-out from canceling today's login (the same thing Audit C noted). | Fixed in `2fca4f6`: log-outs counted per login, with a test. The fix wasn't scanned again. |

## The owner's OKs

- Plan: 9 December 2026, in chat ("Plan OK; build it"). The security scan still waits for the owner's words on its time and tokens.
