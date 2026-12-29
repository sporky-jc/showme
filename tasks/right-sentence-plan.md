# Plan: an edit changes the sentence the student opened

## Size

Big, because it touches `backend/controllers`, `backend/reviewer` and
student data. The change itself is a few lines.

## Goal

When a student has two old sentences for one day, editing one changes that
one. Before, the server looked for the day only and wrote over the first.

How we'll know it worked after merge: on staging, edit a sentence. My
sentences shows the new words in its place.

## What changes

- `backend/contract/api.ts`: an edit may say which sentence (`_id`, a real
  id). `client/src/pages/Write.tsx` always sends it.
- `backend/controllers/routes.ts`: the edit is found by the signed-in
  student, the day and the id together. The day stays, so a sentence never
  gets another day's Tell.
- `backend/reviewer/worryMark.ts`: `editWords` takes the id too. Nothing else
  in it changes.

A page from before this deploys sends no id:

- One sentence that day: as before.
- Two: neither changes, and nothing counts toward a kid's daily budget. The
  answer is 404, because that page then says "We couldn't find that sentence
  anymore. Open My sentences to see your sentences." and keeps the words in
  its box. 409 would say it was already sent, and 400 would tell the student
  to change their words. A reload fixes it (following the page's own link doesn't: it loads no new code).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Worrying words are kept for the teacher, on the sentence they were in | `worryMark.test.ts`, with two new tests | Yes |
| Races between an edit, a teacher and an undo | `worryMark.test.ts`, `editMidRead.test.ts`, `undo.test.ts` | Yes |
| The review line and the made-up class | `reviewerQueue.test.ts`, `decideModeGuards.test.ts`, `classWeek.test.ts` | Yes |
| An edit with no id, one sentence that day | the older tests in `mypage.test.ts` send none | Yes |
| Another student's sentence can't be changed | `mypage.test.ts` | Yes |
| A kid's daily budget counts only an edit of a sentence that is there | `mypage.test.ts`, `kidLogin.test.ts` | Yes |
| One new sentence for each day | `mypage.test.ts` | Yes |
| Names on the page (QA Wolf) | no words or names on the page change | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C: a fresh agent read the plan with the finished code | 0 / 2 / 0 | Both nits fixed: a comment, and the line above on reloading. Each part of the fix, taken out, made tests fail. The low "scan changes" is run before the merge; its result is in the pull request |

## The owner's OKs

- Plan: under the standing permissions in `CLAUDE.md`, once Audit A has no
  open important finding. Scribbles is no less strict about a worry.
