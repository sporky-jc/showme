# Plan: a late answer can't bring back a student who logged out

## Size

Big, because it's about who a shared device says is signed in (kids'
safety). The change itself is a few lines in one file, with no new screen.

## Goal

After a student logs out, an answer the page was still waiting for never puts
them back on the screen, and never takes the place of the student who signed
in since.

Today three answers can: the one to "this refresher was seen", the check of
who is signed in that runs quietly after a sentence is saved (and when a kept
page comes back), and the same check as the page opens. The next person at
the screen would then see the student's name, though they logged out. (The
login itself is over, so nothing new can be read or saved with it.)

How we'll know it worked after merge: the new tests, and QA Wolf's staging run
(it has flows for the refresher, for saving, and for a shared device).

## What changes

- `client/src/actions/user.ts`: these note who is on the screen when they ask. When the answer comes, it counts only if the same student is still
  there. The delete-account buttons (`components/useLeaving.ts`) already do
  this.
- The check right after a sign-in is left as it is: there the person on the
  screen is meant to change, and an old request's 401 must not make the page
  forget the student who just signed in.
- Tests: `client/src/actions/lateAnswers.test.ts` (new).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A refresher opens by itself only once, and the profile the server answers with is still taken up | New test; the refresher tests in `Write.test.tsx`; "stays after a refresher is seen" in `Leaving.test.tsx` | Yes |
| After a save, fresh details of the same student still arrive | New test | Yes |
| Opening the page, and signing in (also over a remembered student), still show who the server says | `checkSession.test.ts`; a new test for signing in over a remembered student | Yes |
| A sign-in whose check is crossed by a log-out from an older request still shows the new student | New test | Yes |
| A kept page that comes back still shows whoever is signed in now, asked "Are you ...?" first | `AreYou.test.tsx`; a new test | Yes |
| Logging out: only once the server has said so | `logoutUser.test.ts` | Yes |
| No words, names, looks or server code change | The diff | Yes |

## Tools

Defaults. The `security-auditor` agent looks at the built change (no path in
CLAUDE.md's scan list is touched).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C: the code, high (fresh agent) | 0 important. 1 nit: with nobody remembered, one check outlasting a whole sign-in and log-out could still count. 1 older: the test sign-in page, preview and staging only | Left, for the owner to choose |
| 1 | Security (`security-auditor`) | 0 important. 1 older: a kid's save that is renewing their login while they log out | Older: listed for the owner, its own PR |
| 1 | A: the plan (fresh agent) | 1 important: the check as the page opens has the same bug, and could let the student back in without the question. 2 older: a late save answer isn't tied to who is on the screen (`actions/usersentences.ts`); a late 401 logs out whoever is there now (fails safe) | Important: the goal now covers it, sign-ins stay as they are, two tests added. Older: listed for the owner |

## The owner's OKs

- Plan: the owner asked for this fix (Dec 25); the standing permission of
  Dec 17 covers building after Audit A.
- Checks: types, lint, all 1,490 client tests and the build pass. The six tests
  of the bug failed before the fix.
- Mockup: none, no screen changes.
