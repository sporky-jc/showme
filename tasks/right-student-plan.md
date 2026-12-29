# Plan: a seen refresher and an edit land in the right place

## Size

Big, because it touches `backend/controllers`, `backend/routes` and student
data. The change itself is a few lines.

## Goal

1. On a shared computer, a refresher seen on one student's page is never
   saved on another student who has signed in since, in another tab.
2. When a student has two old sentences for the same day, an edit's answer
   takes the place of the one the server changed, and only that one.

How we'll know it worked after merge: on staging, open a refresher for the
first time and reload: it doesn't open by itself again. Edit a sentence: My
sentences shows the new words once.

## What changes

- `backend/routes/routes.ts`: the refresher route uses the `pageOf` check
  that the list of sentences and the account buttons already use (403,
  `wrongWriter`).
- `client/src/api/index.ts`, `client/src/actions/user.ts`: the page says
  whose it is (`X-Page-Of`).
- `client/src/reducers/usersentences.ts`: "EDIT" matches by `_id`.

Choices:

- **The header, not a `from` in the body.** The request has no body today,
  and the check is already written. `backend/contract/api.ts` and
  `RefresherButton` don't change.
- **A page from before this deploys** sends no header and is answered as
  before. Refusing it would open the refresher again for every student with
  an old page, to stop a rare and small mix-up. It ends when they reload.
- **A refusal is quiet.** The student asked for nothing, so the page doesn't
  change or ask who is there. Their next save or list does that. The
  refresher may open by itself once more for them.

Not in this change: the server picks the sentence to edit by its day, so with
two for one day it can change the other one (see the audit log).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A refresher seen on the student's own page is saved, once | `backend/tests/refreshers.test.ts` | Yes |
| A page that sends no header still works | the older tests in `refreshers.test.ts` and `deleteStudent.test.ts` send none | Yes |
| A late answer never brings a student back, or turns the page into someone else's | `client/src/actions/lateAnswers.test.ts` | Yes |
| The refresher opens by itself only the first time | `client/src/pages/Write.test.tsx` | Yes |
| Choosing a set still refuses another student's page | `backend/tests/startSet.test.ts` | Yes |
| An edit and a picked frame show in the list, and stay out of the next student's | `client/src/actions/usersentences.test.ts`, `Frame.test.tsx`, `MyPage.test.tsx` | Yes |
| Names on the page (QA Wolf) | no page or component file changes | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| Build | the builder's own note | 0 / 0 / 1 | Older: PATCH /MyPage finds the sentence by its day, so with two for one day it changes the first, even when the student opened the second. Left for its own change. |
| 1 | A and C: a fresh agent read the plan with the finished code | 0 / 1 / 1 | Nit: the plan didn't mention the low "scan changes"; it's run before the merge, and its result is in the pull request. Older: the one above. Taking the fix out made exactly the three new tests fail |

## The owner's OKs

- Plan: under the standing permissions in `CLAUDE.md`, once Audit A has no
  open important finding.
