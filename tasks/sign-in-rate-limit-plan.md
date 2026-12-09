# Plan: a per-minute limit on kid sign-in

Read `.claude/playbook.md` first. Nothing is built until the owner OKs this
plan and picks one of the choices below.

## Size

Big, because it touches `backend/middlewares` and the sign-in routes
(`backend/routes`, `backend/controllers/kidLogin.ts`), and how Netlify
forwards `/api`. It needs a security scan before a merge is asked for.

## Goal

The kid sign-in routes (`POST /auth/class`, `/auth/kid`, `/auth/tap`,
`/auth/number` and `GET /auth/device`) take only so many requests a minute
from one visitor. A real kid, a family, or a whole school behind one address
never notices it.

Guessing is already held back and stays as it is: tries are counted on the
number itself, and wrong secret words make a kid's wait grow. This plan is
about too many requests, not about guessing.

How we'll know it worked after merge, on staging:

- Signing in as a kid still works, by code, by a tapped name and by a number
  (QA Wolf's sign-in flows stay green, run outside quiet hours).
- One short command, which I'll write out for the owner to run (this session
  can't reach the staging site), sends more sign-in requests in a minute than
  the limit: the ones past the limit get 429 with plain words, and the next
  minute works again.
- The same command aimed past the site gets 403 on these five routes.

## What we know, and what we don't yet

- Every request comes through Netlify (`client/public/_redirects`), so the
  backend sees Netlify's address, not the visitor's. That is why today's
  limits count per signed-in user. Sign-in has no user yet.
- Counts live in each server's memory, and up to 10 servers can run. So a
  limit here damps a flood; it isn't an exact number.
- Netlify can sign each request it forwards (a `x-nf-sign` header, made with
  a secret we choose), so the backend can tell "came through our site" from
  "came from somewhere else". Source: Netlify's docs on rewrites and proxies,
  read through a search summary: this session can't open docs.netlify.com.
- Netlify also has its own per-address limit rules, on all plans, but only in
  `netlify.toml`, not in `_redirects`. Same source, same caveat.
- **Not known yet:** which header carries the visitor's own address to a
  backend outside Netlify. The build's first step finds out (see choice 1).

## Choices for the owner

**Choice 1 (recommended): signed requests, then a per-visitor limit in the
backend.** Two small pull requests.

- 1a, backend. A new check, "came through the site", on the five routes: when
  a signing secret is set, a request without Netlify's valid signature gets
  403. With no secret set (tests, a laptop, and staging and production until
  the owner sets it up) the check and the limit are both off, so merging 1a
  changes nothing by itself. Then a limit of 300 requests a minute per visitor
  address, per server, on the five routes together. The address is only read
  from a request with a valid signature. If a signed request carries no
  address, it isn't limited and the server logs that once, without the
  address.
- Owner's setup, between 1a and 1b: make one long random secret for staging
  and one for production; put each in the backend's settings and in Netlify's
  (I'll write the steps; never paste a secret into chat).
- 1b, site. Turn signing on in the `/api` forwarding rule. The deploy preview
  script keeps pointing previews at staging.
- Why 300: a class of 30 signing in at once sends about 4 requests each. 300
  leaves room for two classes on one school address in the same minute, and
  still holds a script to 5 a second per server.

**Choice 2: Netlify's own limit, no backend change.** Move the `/api` rule
into `netlify.toml` with a per-address limit on `/api/auth/*`. No secrets to
set up. But it only counts requests that come through the site, and it means
moving the rule every API call depends on, and changing how previews are
pointed at staging. Smaller to write, riskier to ship, and it closes less.

**Choice 3: leave it.** Guessing is already capped, and the server count is
capped at 10. Dismiss the CodeQL alert as "Won't fix" with the note already
given. No work, no new risk; the flood gap stays.

A smaller way exists than choice 1 (choice 3). Choice 1 is the smallest one
that holds for requests from anywhere.

## What changes (choice 1)

- `backend/middlewares/rateLimit.ts`: `signInRateLimit` and its count store.
- `backend/middlewares/fromNetlify.ts` (new): checks the signature with the
  `jsonwebtoken` package the backend already uses; no new package.
- `backend/routes/routes.ts`: the two go on the five routes, after
  `classCodesOn`.
- `backend/tests/signInLimit.test.ts` (new), written first.
- `client/public/_redirects` (1b): signing on the `/api` rule.
- `client/scripts/use-staging-api.js`: only if 1b's rule needs it.
- No screen changes. The sign-in page already shows a refusal's own words.
  The 429 says: "Too many tries. Wait a minute, then try again."

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A kid signs in by code, tapped name and number as today | Today's `kidLogin`, `grownUpNumber`, `pauseFamily` tests pass untouched; QA Wolf sign-in flows on staging | |
| Tries counted on the number, and waits after wrong secret words | Their tests pass untouched; the new limit sits in front and never resets them | |
| A paused family's answers (403 with `paused: true`) | `pauseFamily.test.ts`, `pausedQueue.test.ts` untouched | |
| A school behind one address isn't locked out in normal use | Test: 120 sign-in requests from one address in a minute all pass | |
| One visitor's flood doesn't slow another's sign-in | Test: address A at its limit, address B still gets in | |
| With no secret set, nothing is checked or limited | Test; and every other test file runs with no secret | |
| Staging test logins (`/auth/test-login`) and their own limit | `testlogin.test.ts`, `testAccountLimits.test.ts` untouched | |
| Other limits (likes, tips, saves, classes) | Their tests untouched | |
| Deploy previews talk to staging, never production | `use-staging-api.js` still stops the build if the rule is missing; a look at a preview build log | |
| Every other `/api` route works with signing on | Signature is only checked on the five routes; staging look after 1b | |
| No visitor address or secret in logs or answers | Test on the log line; Audit C | |
| Names QA Wolf finds things by | No screen or wording change on the page | |

## Tools

| Job | Tool |
|---|---|
| Defaults, plus a security scan ("scan changes" at `low`) on 1a | The owner's words on its time and tokens are needed first |
| The staging check after merge | A command the owner runs; or the owner allows the staging host for this session |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan and choice:
