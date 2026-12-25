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
   One test gets a type note, because the new types are too deep for
   TypeScript there.
2. **Website:** `axios` 1.21.1 to 1.22.0, and, in the build and lint tools
   only, `cross-spawn`, `minimatch` and `semver`.

Not in these: every other waiting update. `compromise` (it helps find names)
stays pinned: a new version could change what the safety check catches, so it
needs its own scores.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every read, save and rule of the database works the same | All backend tests, against a real MongoDB | |
| Fields marked `select: false` stay out of answers | The backend tests on what each page's answer holds | |
| What Scribbles catches: `compromise` and the word lists stay the same | The diff of `package-lock.json` | |
| The website sends and reads its requests the same way | All client tests; QA Wolf on the preview | |
| No library is added that isn't needed, or that runs a script at install | The diff of both `package-lock.json` files | |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Plan: the owner asked for these updates (Dec 25); the standing permission of
  Dec 17 covers building after Audit A.
- Mockup: none, no screen changes.
