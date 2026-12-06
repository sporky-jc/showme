# Plan: two first sign-ins at once both work, and a failure shows no database text

## Size

Big, because it changes `backend/controllers/auth.ts`.

## Goal

With the `classCodes` switch off (production today), a new Google
account's first sign-in makes its profile. If two of those requests arrive
together (a double tap, two tabs), the second save fails on the unique id,
and the visitor gets a 500. That 500 also sends the database's own error
text, which names the collection, the index and the email. After this:
the second request finds the profile the first one made and signs in, and
no 500 from `/auth` carries database text.

Found by the code review of #247 on December 6, 2026 (two "older"
findings with one cause).

How we'll know it worked after merge: the new tests, and QA Wolf's staging
run (sign-in flows) passes.

## What changes

- `backend/controllers/auth.ts`, the `classCodes`-off branch: when saving
  the new profile fails as a duplicate, read the profile the other request
  made and sign in with it. The `classCodes`-on branch already does this
  (`isDuplicate`), so it's the same few lines.
- `backend/controllers/auth.ts`, the final `catch`: drop the `error` field
  from the 500 answer. The message stays "Google authentication failed",
  and the real error still goes to the log (`res.locals.error`).
- Tests first, in `backend/tests/auth.test.ts`: a save that fails as a
  duplicate signs in with the existing profile (200); any other failure
  gives 500 with no `error` field.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| First sign-in makes the profile with the name rules ("Student" when Google sends no first name) | Existing tests in `auth.test.ts` | |
| Grown-up sign-up (`classCodes` on) unchanged | Existing sign-up tests; the diff doesn't touch that branch | |
| The 500's `message` stays "Google authentication failed" | Existing test at `auth.test.ts:244` | |
| The error is still logged | Test that `res.locals.error` is set (or the request log line) | |
| The client doesn't read the `error` field | Checked: the client reads only `message` (`client/src/pages/Login.tsx:37`) | |
| JSON-only check from #247 stays first | Existing #247 tests | |

## Overlap with other work

The "Family sign-up (kid login)" session plans to change this same
function in its task 10 (`sign-up-guards`: the bot check and daily
ceiling). This change is a few lines in the other branch of the function,
so a merge conflict, if any, is small. Tell that session when this merges.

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
