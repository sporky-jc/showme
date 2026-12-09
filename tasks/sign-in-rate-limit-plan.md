# Plan: a per-minute limit on kid sign-in

Read `.claude/playbook.md` first. **Where it stands:** closed on 9 December 2026: the owner chose C (leave it). The rest is kept in case it is picked up again. Audit A found the
first draft couldn't be built as written. The plan is now two steps: find
out the facts (step 1, changes nothing), then pick and plan a design
(step 2, its own OK). Nothing is built until the owner OKs a step.

## Size

Big, because step 2 would touch `backend/middlewares`, the sign-in routes
(`backend/routes`, `backend/controllers/kidLogin.ts`), the deploy workflows
(`.github/workflows`, for a new setting), and how Netlify forwards `/api`.
It would need a security scan before a merge is asked for.

## Goal

The kid sign-in routes (`POST /auth/class`, `/auth/kid`, `/auth/tap`,
`/auth/number` and `GET /auth/device`) take only so many requests a minute
from one visitor. A real kid, a family, or a whole school behind one address
never notices it, and neither does a kid whose sign-in is quietly renewed
while they write.

Guessing is already held back and stays as it is: tries are counted on the
number itself, and wrong secret words make a kid's wait grow. This plan is
about too many requests, not about guessing.

How we'll know it worked after merge, on staging (this session can reach the
staging site and backend):

- Signing in as a kid still works by code, tapped name and number, and the
  quiet renewal still works (QA Wolf's sign-in flows green, outside quiet
  hours).
- More sign-in requests in a minute than the limit: the ones past it get 429
  with plain words; the next minute works again.
- A second visitor isn't slowed by the first one's flood.

## What we know

- Every request comes through Netlify, so the backend sees Netlify's
  address, not the visitor's. Sign-in has no user to count by yet.
- Counts live in each server's memory and up to 10 servers can run, so a
  backend limit damps a flood; it isn't an exact number.
- One slip sign-in sends 4 to 5 requests to these routes (the sign-in page,
  the code, the secret words, the Write page, and a renewal each hour:
  `Login.tsx`, `Write.tsx`, `client/src/api/interceptors.ts`). Any number
  must leave room for two classes on one school address in one minute: about
  1,000 a minute, not the first draft's 300.
- Staging and every preview are deploys of the one Netlify site; staging and
  production have their own backends, set up by the deploy workflows.

## What we don't know (step 1 finds out)

These come from search summaries only: this session can't open Netlify's
docs (the host was allowed, but the tools here still refuse to fetch it).

1. Can Netlify's own per-address limit be put on `/api/auth/*` without
   moving the `/api` rule out of `_redirects`? (Limit rules live in
   `netlify.toml`; the preview script edits `_redirects`.)
2. Can Netlify's signing of forwarded requests be turned on in `_redirects`,
   or only in `netlify.toml`? Can it differ for production and for staging
   and previews?
3. Which header gives the backend the visitor's own address, and can a
   visitor set it themselves?
4. Do preview and staging deploys get Netlify's limit rules too?

## Step 1: find out (asks for the owner's OK now)

- The owner opens two Netlify docs pages and pastes the parts I name, or
  lets this session fetch them. That answers 1, 2 and 4. No pull request,
  no code, nothing on staging or production changes.
- Fact 3 is only needed for design B, and can't be seen without a change to
  the staging backend. So it waits: if A can't be done and the owner wants
  B, how to find it out safely gets planned and audited then.
- Then this plan gets its design, a new Audit A, and comes back for the OK.

## Step 2: the designs to choose from, once the facts are in

- **A. Netlify's own limit.** Netlify counts by the visitor's real address
  before the backend is reached. No secret, no backend change. Covers less
  than B. The "too many" answer would then come from Netlify, so the checks
  above and the table below get rewritten for it. Best if fact 1 allows it without moving the
  `/api` rule.
- **B. Signed requests and a backend limit.** The backend counts per visitor
  itself. Covers the most, costs the most:
  a secret for staging and one for production in both Netlify and the
  workflows, a watch-only stage before it refuses anything (so kids are
  never locked out while the two sides are set up), a deploy that stops if
  the setting is missing, room to swap a secret for a new one without a
  gap, counting newer-style (IPv6) addresses by their block, and it depends
  on fact 3.
- **C. Leave it.** Guessing is capped and the server count is capped at 10.
  Dismiss the CodeQL alert as "Won't fix" with the note already given.

Recommended today: **C**, unless the owner wants the gap closed; then step 1,
and A if the facts allow it. B only if A can't be done. (The first draft
recommended B; the audit showed it is much bigger than it said.)

## What changes

- Step 1: nothing in `staging`.
- Step 2: listed when the design is picked. For B it would include
  `backend/middlewares`, `backend/routes/routes.ts`, both deploy workflows,
  `client/netlify.toml` or `client/public/_redirects`,
  `client/scripts/use-staging-api.js`, and the "no limit, on purpose"
  comments in `routes.ts` and `kidLogin.ts`.
- Words a kid would see, in the sign-in page's existing spot (no new screen,
  so no mockup): "Lots of kids are signing in right now. Wait a minute, then
  try again."

## Must not change (for step 2)

| Must not change | How it's checked | Done |
|---|---|---|
| A kid signs in by code, tapped name and number as today | Today's `kidLogin`, `grownUpNumber`, `pauseFamily` tests untouched; QA Wolf sign-in flows on staging | |
| The quiet hourly renewal: a kid mid-sentence isn't asked for secret words | A client test on `interceptors.ts`; a row in the staging check | |
| Tries counted on the number, and waits after wrong secret words | Their tests untouched; the limit sits in front and never resets them | |
| A paused family's answers (403 with `paused: true`) | `pauseFamily.test.ts`, `pausedQueue.test.ts` untouched | |
| Two classes behind one school address sign in in the same minute | Test at that many requests from one address | |
| One visitor's flood doesn't slow another's sign-in | Test with two addresses | |
| No moment in the rollout where sign-in answers "no" to real kids | Watch-only stage first; staging before production | |
| Staging test logins (`/auth/test`) and their own limit | `testlogin.test.ts`, `testAccountLimits.test.ts` untouched | |
| Other limits (likes, tips, saves, classes) | Their tests untouched | |
| Deploy previews and staging talk to the staging backend, never production | The preview script still stops the build if its rule is missing; a preview build log | |
| Every other `/api` route | Only the five routes get the new checks; staging look | |
| The deploy workflows' own checks of `/version` | They don't call the five routes; workflow runs green | |
| No visitor address or secret in logs or answers | Test on the log line; Audit C | |
| Names QA Wolf finds things by | No name changes | |

## Tools

| Job | Tool |
|---|---|
| Defaults, plus a security scan ("scan changes" at `low`) on step 2 | The owner's words on its time and tokens are needed first |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A r1 | Fresh security auditor, on the first draft | 8 important: signing likely can't go in `_redirects`, so the draft's second pull request couldn't be built as written; the setup order would lock kids out; the workflows weren't listed; one Netlify site serves staging and previews, so one secret can't fit all; the address header is unknown and may be settable by a visitor; 300 a minute is too low (4 to 5 requests per sign-in); the quiet renewal was missing from the table; "off when not set up" would fail without anyone noticing. Nits: overstated cover, the 429 words blamed the kid, a wrong route name, stale comments, wording too exact for a public repo, IPv6 addresses, swapping a secret. | Design withdrawn. Plan reshaped into "find out, then choose"; table, numbers, words and route name fixed; recommendation changed to C, then A. |
| A r2 | Fresh security auditor, fixes only | All 8 dealt with. 1 new important: step 1's draft pull request couldn't show what the backend receives without a staging change or an outside service. Nits: softer public wording, IPv6 and secret swap missing from B, one OK line for two things, A's answers come from Netlify. | Draft pull request dropped: step 1 is reading docs only, and fact 3 waits for design B. Nits fixed. |

## The owner's OKs

- Choice C (leave it), which ends this plan: 9 December 2026, in chat. The owner dismisses the CodeQL alert. Plan closed; nothing built.
- Or step 1 (find out):
- Step 2 design:
