# Plan: the test login opens only on staging

## Size

Big, because it changes `backend/controllers/testLogin.ts`.

## Goal

The test login (POST `/auth/test`) opens only when the server knows it is
the staging project. Today it opens on any project that isn't production,
and that includes when the server can't tell which project it is
(`currentProject()` gives `undefined`). So if a test key were ever set on
production by mistake and the project name went missing, anyone with a pass
could sign in as a test teacher there.

Found by the code review of #246 on December 6, 2026 (an "older" finding).

How we'll know it worked after merge: QA Wolf's staging run after merge
passes (every flow signs in through this door), and production still
answers 404 at `/api/auth/test`.

## What changes

- `backend/controllers/testLogin.ts`: the door's check becomes
  "the project is `showme-staging`" in place of "the project isn't
  `showme-backend-789`". About 3 lines.
- `backend/tests/testlogin.test.ts`: new tests first: no project name gives
  404; another project's name (not staging, not production) gives 404.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| QA Wolf can sign in on staging | Before merge: confirm the deployed function is told its project (Firebase sets `GCLOUD_PROJECT` or `FIREBASE_CONFIG` on deployed functions; check the firebase-tools source for it). After merge: QA Wolf's staging run passes | |
| PR previews can sign in (they use the staging backend) | Same as above: previews call the staging function | |
| Production answers 404 | Existing test (production project gives 404), and `curl -X POST` to production's `/api/auth/test` after the next promotion | |
| A wrong or missing pass gives 401; the rate limit is unchanged | Existing tests in `testlogin.test.ts` and `testAccountLimits.test.ts` | |
| No other route changes | The diff touches only `testLogin.ts` and its tests | |

## Risk

If the deployed staging function can't read its project name, this closes
the door on staging and every QA Wolf flow fails at sign-in. The check
before merge is meant to rule that out; if it can't be ruled out, the
fallback is to fail closed only when the name is missing and a production
sign (the production Mongo or Google settings) is present. Revert is one
commit.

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
