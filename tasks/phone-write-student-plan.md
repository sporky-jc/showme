# Plan: a test student of its own for the phone Write flow

## Size

Big by the playbook, because it touches `backend/controllers`
(`testLogin.ts`). The change is one line in a list, and a test.

## Goal

The QA Wolf flow "On a phone, Write puts the box first and Scribbles' answer
right under it" never sees another flow's sentence.

Why: on Dec 23 at 07:17 UTC it failed its first try (it passed on the retry).
It had just started fresh, but My sentences held "Frost shimmered ... QA
Mobile ...", written at that moment by "A student on a phone-size screen
reaches My sentences ...". Both flows sign in as one test student. The app was
right.

How we'll know it worked: after the switch, and outside quiet hours, both flows
pass on staging on the first try in a run started together.

## What changes

1. `backend/controllers/testLogin.ts`: a new test student,
   `student-phone-write`, with a comment on why. Its id is
   `test-student-phone-write`, so every rule for test accounts covers it.
2. `backend/tests/testlogin.test.ts`: its row in the list of accounts (first).
3. After the merge is live on staging: QA Wolf switches that one flow
   (`phone-write-content-order.flow.ts`) to sign in as it. Chi Sandbox only.
   Not before, or the flow would ask for a student staging doesn't know. An
   open pull request's preview uses the staging backend too, so it's safe.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The test login stays shut outside staging (404), and needs a pass (401) | existing tests, unedited; no diff there | |
| `fresh` wipes only the account that signs in | existing tests, unedited | |
| Every other test account's id, name and role | the test's list, its rows unedited | |
| The flow's own checks and readiness; every other flow | read the change QA Wolf reports; `flow_list` after | |

## Tools

| Job | Tool |
|---|---|
| Security | "scan changes" at low before the merge, the result in the PR (login code) |
| The flow | QA Wolf's agent |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | A: the plan (fresh agent) | 0 important / 2 nits (say when the check run may start; name the security scan) / 0 older | Both taken. |
| C1 | C: the code (fresh agent, high) | 0 important / 0 nits / 0 older | |
| Scan | Claude Security, scan changes, low | 0 findings, verified | |

## The owner's OKs

- Plan: Dec 23, "Give that flow its own test student"
- Mockup: none, no screen changes
