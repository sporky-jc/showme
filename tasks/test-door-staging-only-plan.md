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
  `showme-backend-789`". About 3 lines, plus the comment above
  `PRODUCTION_PROJECT` (lines 24-29), which describes the old rule.
- `backend/tests/testlogin.test.ts`: new tests first:
  - no project name (`GCLOUD_PROJECT` and `FIREBASE_CONFIG` both set to
    `""`, so the developer's shell can't decide it) gives 404;
  - another project's name (not staging, not production) gives 404;
  - `showme-staging` given only through `FIREBASE_CONFIG`'s `projectId`
    opens the door.
- `backend/tests/classes.test.ts` ("the test parent (staging only)"): add
  `vi.stubEnv("GCLOUD_PROJECT", "showme-staging")`. It signs in through
  the test login and passes today only because no project opens the door.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| QA Wolf can sign in on staging | Checked by Audit A: firebase-tools 15 (`lib/functions/env.js` `loadFirebaseEnvs`, merged in `lib/deploy/functions/prepare.js`) sets `GCLOUD_PROJECT` to the deploy's project, and the staging deploy uses `--project staging` = `showme-staging`; the uploaded `.env` can't override it. After merge: QA Wolf's staging run passes | ✅ (before merge) |
| PR previews can sign in (they use the staging backend) | Same as above: previews call the staging function | ✅ (before merge) |
| Production answers 404 | Existing test (production project gives 404), and `curl -X POST` to production's `/api/auth/test` after the next promotion | ✅ test (curl after promotion) |
| A wrong or missing pass gives 401; the rate limit is unchanged | Existing tests in `testlogin.test.ts` and `testAccountLimits.test.ts` | ✅ |
| No other route changes | The diff touches only `testLogin.ts` and tests | ✅ |
| Every other backend test that uses the test login still passes | Full `npm test` in `backend/` | ✅ 2,099 pass |

## Risk

If the deployed staging function can't read its project name, this closes
the door on staging and every QA Wolf flow fails at sign-in. Audit A ruled
that out from the firebase-tools source (above). If it still happens,
QA Wolf's staging run after merge fails at sign-in for every flow, and the
fix is to revert this one commit.

## The owner's OK

December 6, 2026, in the chat: "ok all three", the security scan and the
`qa-wolf` label OK'd too.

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
| 1 | A (fresh agent) | 1 important: `classes.test.ts` signs in through the test login with no project set and would go red. 4 nits: the deploy check can be ticked from the firebase-tools source; no-project test must blank both env values, and add a `FIREBASE_CONFIG` test; the Risk fallback was vague; the comment at lines 24-29 needs rewording. 1 older: nothing else needs the door open elsewhere | Plan fixed: `classes.test.ts` added, check reworded, deploy check ticked with its proof, tests listed, fallback replaced by revert, comment rewording added |
| 2 | A (fresh agent), fixes only | All round-1 findings fixed; no fix broke the list or a house rule | None needed |
| C | Code review (high, fresh agent) | No important findings. 2 nits: the staging project name is written in two places, so if staging moves and only `.firebaserc` changes, the door shuts silently; no `tasks/playbook-log.md` yet | Added a test that `.firebaserc`'s staging alias equals the door's name (checked it fails when they differ); the log is listed for the owner |
