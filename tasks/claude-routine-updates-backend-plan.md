# Plan: the small routine library updates, backend half

## Size

Normal: no code of ours changes, but one library checks Google sign-ins and
one counts requests. Over 300 lines, but nearly all of them are
`package-lock.json`.

## Goal

The backend runs on current versions. Nothing kids or teachers see changes.

How we'll know it worked after merge: staging's checks and deploy pass, the
health check answers, and QA Wolf's staging run passes.

## What changes

Only versions out for at least a week, the same wait `.github/dependabot.yml`
sets.

- On the server: `google-auth-library` 11.3.4 to 11.4.1 (checks Google
  sign-ins), `express-rate-limit` 8.7.4 to 8.7.6, `firebase-functions` 7.4.0
  to 7.4.1, `firebase-admin` 14.5.1 to 14.7.0 (our code doesn't call it;
  `firebase-functions` needs it), and `@types/node`.
- Tests only: `vitest` 5.1.0 to 5.1.2, with `vite` 8.3.7 to 8.4.4 and the
  small helpers of these.

Not in these: `compromise` (it helps find names, so it needs its own scores).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Only a real Google sign-in for this site gets in | The library's sign-in code compared, old and new. Both versions, given real signed tokens, took the good one and refused a wrong site, issuer or key, and an expired or broken one. (Our login tests use a stand-in for this library) | Yes |
| Each limit still counts per student, and refused requests don't count | The library's code compared, old and new, and both gave the same answers with our settings; the rate limit tests | Yes |
| What Scribbles catches: `compromise` and the word lists stay the same | The diff of `package-lock.json` | Yes |
| Everything else the server does | All backend tests (3,520, run alone) and the build. An earlier run on a busy machine had 4 tests run out of time; those two files take as long on the old libraries | Yes |
| No library is added that runs a script at install | The diff of `package-lock.json` | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 0 important. 3 nits: the login tests don't use the real library, a pointer to a plan not on this branch, and the line count | All three fixed |
| 1 | C: the change (fresh agent, medium) | None | Nothing to do |

## The owner's OKs

- Plan: the owner asked for these updates (Dec 25); the standing permission of
  Dec 17 covers building after Audit A.
- Mockup: none, no screen changes.
