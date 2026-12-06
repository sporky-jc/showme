# Plan: two first sign-ins at once both work, and a failure shows no database text

## Size

Big, because it changes `backend/controllers/auth.ts`.

## Goal

With the `classCodes` switch off (production today), a new Google
account's first sign-in makes its profile. If two of those requests arrive
together (a double tap, two tabs), the second save fails as a duplicate,
and the visitor gets a 500. The duplicate is on the email, the only unique
field on a profile (`email_when_set` in `models/profile.ts`); there is no
unique index on `id`. That 500 also sends the database's own error
text, which names the collection, the index and the email. After this:
the second request finds the profile the first one made, by its Google
id, and signs in; and no 500 from `/auth` carries database text.

Found by the code review of #247 on December 6, 2026 (two "older"
findings with one cause).

How we'll know it worked after merge: the new tests, and QA Wolf's staging
run (sign-in flows) passes.

## What changes

- `backend/controllers/auth.ts`, the `classCodes`-off branch: when saving
  the new profile fails as a duplicate, look up the profile **by `id`
  (the Google `sub`) only, never by email**, and sign in with it. The
  `classCodes`-on branch already does this (`isDuplicate`, then
  `findOne({ id: sub }).orFail()`), so it's the same few lines.
- If no profile has that id, the duplicate was a *different* Google
  account whose email an existing profile already holds (a school email
  given to someone new, say). That still fails, safely: 500 "Google
  authentication failed" with no database text, and nobody is signed in.
  Dropping `error` also hides the "not found" text of the `classCodes`-on
  branch's `orFail()`.
  A friendlier answer for that case is a follow-up, not this PR.
- `backend/controllers/auth.ts`, the final `catch`: drop the `error` field
  from the 500 answer. The message stays "Google authentication failed",
  and the real error still goes to the log (`res.locals.error`).
- Tests first, in `backend/tests/auth.test.ts`, with real duplicates in
  the test database (no faked `code: 11000`):
  - same Google id, profile already made by "the other request" (the
    first `findOne` is stubbed once to miss, so the save meets a real
    duplicate): 200,
    signed in as that profile; still exactly one profile with that id, and
    its fields unchanged;
  - a different Google id whose email an existing profile holds: 500 with
    no `error` field, no session cookie, and the existing profile
    unchanged;
  - any other failure: 500 with no `error` field.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| First sign-in makes the profile with the name rules ("Student" when Google sends no first name) | Existing tests in `auth.test.ts` || ✅ |
| Grown-up sign-up (`classCodes` on) unchanged | Existing sign-up tests; the diff doesn't touch that branch || ✅ |
| The 500's `message` stays "Google authentication failed" | Existing test at `auth.test.ts:244` || ✅ |
| The error is still logged | Test that `res.locals.error` is set (or the request log line) || ✅ `res.locals.error` is set before the answer, unchanged; the existing log-line tests pass |
| A duplicate never signs anyone in to another account's profile | The different-id test above || ✅ |
| The race leaves one profile, unchanged | `countDocuments({ id })` is 1 and fields unchanged, in the same-id test || ✅ |
| The client doesn't read the `error` field | Checked: the client reads only `message` (`client/src/pages/Login.tsx:37`) || ✅ |
| JSON-only check from #247 stays first | Existing #247 tests || ✅ |

## Out of scope (follow-ups, one PR each)

Found by Audit A, left alone here to keep this change small:

- Other answers that send database text: `controllers/testLogin.ts`
  (same `error` field), and `kidLogin.ts`, `classes.ts`, `routes.ts`,
  `likes.ts`, `ownerSettings.ts`, `reviewerSwitch.ts`, `worker.ts` (in
  `message`). On the kid sign-in pages `message` is **shown**, so a kid
  could see raw database text. That one is the next most worth fixing.
- The request log line (`middlewares/requestLog.ts`) keeps the error's
  text, so a duplicate-email error puts an email in Cloud Logging, though
  the code says the line holds no email. This PR keeps logging as it is.
- No unique index on `id`: two profiles could share one if the index
  set-up at start fails. A bigger, separate change.

## Overlap with other work

The "Family sign-up (kid login)" session plans to change this same
function in its task 10 (`sign-up-guards`: the bot check and daily
ceiling). This change is a few lines in the other branch of the function,
so a merge conflict, if any, is small. Tell that session when this merges.

## The owner's OK

December 6, 2026, in the chat: "ok all three", the security scan OK'd too.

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
| 1 | A (fresh agent) | 1 important: the duplicate is on email, not id; a lookup by email could sign a new account in to someone else's profile. 1 nit: check the race leaves one unchanged profile. 1 nit: scope of other leaks. 2 older: log line holds email; no unique id index | Plan fixed: id-only lookup, different-account case fails safely, real-duplicate tests, the unchanged-profile check, an out-of-scope list |
| 2 | A (fresh agent), fixes only | All round-1 findings fixed; no fix broke the list. 2 nits: the same-id test needs a one-time `findOne` stub; dropping `error` also hides the `orFail()` text | Both noted in the plan |
| C | Code review (high, fresh agent) | No important findings; checked the tests fail without the fix and with an email lookup. 4 nits: a stub not put back after the test; the log line names the not-found, not the email clash; "authentication" is a hard word for kids (message kept as planned); two fixes in one PR (both in the plan). 3 older: a different account with a taken email gets 500 every time; other answers still send database text; no unique id index | Stub now put back right after the request; the rest listed for the owner |
