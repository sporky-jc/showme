# Plan: library updates that fix known security problems

## Size

Normal: no code of ours changes, but the library that talks to the database
does, and it runs on every request.

## Goal

GitHub and `npm audit` list no known security problem in the libraries, for
the backend and the website. Nothing kids or teachers see changes.

How we'll know it worked after merge: `npm audit` finds 0 in both halves,
GitHub's list empties, the backend's health check answers on staging, and QA
Wolf's staging run passes.

## What changes

Two pull requests, one for each half. Only versions out for at least a week,
the same wait `.github/dependabot.yml` sets.

1. **Backend:** `mongoose` 9.12.1 to 9.13.6, with its `mongodb` driver 7.8.0
   to 7.9.1; `mongodb-memory-server` 11.3.0 to 12.0.0 (tests only); and,
   inside other libraries, `websocket-driver`, `fast-xml-parser` and `semver`.
   Small helpers of these move with them: `tslib`, `websocket-extensions`,
   `fast-xml-builder`, `xml-naming`, and, for tests only, `tar-stream`, `b4a`
   and the `bare-*` set (`bare-buffer` is new). The tests' own MongoDB moves
   from 8.2.6 to 8.3.16, so the tests also run once on 8.2.6: staging and
   production may be on an older one.
   One test gets a type note, because the new types are too deep for
   TypeScript there.
2. **Website:** `axios` 1.21.1 to 1.22.0, and, in the build and lint tools
   only, `cross-spawn`, `minimatch` (with its helper
   `@isaacs/nonrecursive-glob-match`) and `semver`. `proxy-from-env` goes away.

Not in these: every other waiting update. `compromise` (it helps find names)
stays pinned: a new version could change what the safety check catches, so it
needs its own scores.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every read, save and rule of the database works the same | All backend tests, against a real MongoDB, 8.3.16 and 8.2.6 | Yes |
| Fields marked `select: false` stay out of answers | The backend tests on what each page's answer holds | Yes |
| What Scribbles catches: `compromise` and the word lists stay the same | The diff of `package-lock.json` | Yes |
| The website sends and reads its requests the same way | All client tests pass; QA Wolf on the website pull request's preview | In that pull request |
| No library is added that isn't needed, or that runs a script at install | The diff of both `package-lock.json` files | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 0 important. 3 nits: the tests' MongoDB version, the small helpers and the website branch's plan weren't named | All three fixed |
| 1 | C: both halves (fresh agent, medium) | None | Nothing to do |

## The owner's OKs

- Plan: the owner asked for these updates (Dec 25); the standing permission of
  Dec 17 covers building after Audit A.
- Mockup: none, no screen changes.
