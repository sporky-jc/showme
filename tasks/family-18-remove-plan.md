# Plan: remove a kid and delete an account (family plan, task 18)

Part 2 of `tasks/phase4-family-before-production-plan.md`, second task.
The work path is `.claude/playbook.md`. Spec:
`spec/SPEC-family-sign-up.md`, "My kids" and "Remove", and success
criteria 4, 10, 12 and 17. Everything here is behind the `classCodes`
flag, like the rest of family sign-up.

## Size

Big: it changes `backend/controllers`, deletes student data, ends kids'
sign-ins, adds a timed step, and changes the My kids screen. Five small
pull requests.

## Goal

A grown-up can remove one kid, or delete their whole account, from My
kids. Each press only starts a 7-day wait. The wait shows on the page
and can be canceled there. Nothing changes for the kid during the wait.

When the 7 days are up, a timed step carries it out:

- **A removed kid:** their sign-ins end. Their profile, their sentences,
  the copies of those sentences in the reviewer's records, and the likes
  they gave are deleted. One of the six places is free again.
- **One thing stays:** a sentence held as worrying that the owner hasn't
  decided. It moves to a stand-in author, "Removed kid", and is deleted
  once the owner has decided it.
- **A deleted account:** every kid goes as above, then the family and
  the grown-up's profile. Only a scrambled copy of the Google id is kept,
  for 30 days, so that account can't sign up again in that time.

How we'll know it worked after merge: on staging, with a test family:
press remove, see the wait on My kids, cancel, see the kid as before;
press again and, after the short test wait (choice 9), see the kid gone,
a place free, their sentence out of the Gallery, and the kid's badge
refused. The same for "Delete my account", then a sign-up with that test
account is refused. Later a QA Wolf flow can do the same (outside quiet
hours).

## What is there today (checked on `staging`, 9 December)

- No removal or deletion exists: no fields, no routes, no button.
- The 30-day record (`DeletedAccount`) and the sign-up refusal that reads
  it exist and are tested. Nothing writes the record.
- A kid's data lives in: their profile; their sentences (with copies of
  the words the reviewer worked on); the reviewer's suggestions,
  decisions and line (each by sentence); the likes on other kids'
  sentences (by the kid's profile id); the day's count of hosted
  helper use (by a scrambled id, gone by itself in 2 days); the family's
  count of kids and its sign-in number.
- A sentence whose author's profile is missing breaks the Teacher page,
  the Gallery, recent decisions and undo (they answer with an error).
  The contract checker also counts it as a fault. So an author must
  never be missing, not even for an instant.
- The only timed job is the reviewer's, every 5 minutes.
- My kids has a confirm pattern ("New secret" asks first). There is no
  account area.

## What changes

Five small pull requests, each into `staging`, in this order. Nothing
can be marked until the step that carries it out is in place and tested,
so a mark can never sit with nothing to act on it.

### 18a. Carry out a kid's removal (server; nothing calls it yet)

One function, given a kid, safe to run twice or to stop halfway and run
again. It only ever acts on a profile that is a kid in a family, so a
Google student who hasn't been moved can't be deleted by it. In order:

1. End the kid's sign-ins (forget every device, end every session).
2. Take the kid off the family's sign-in number.
3. Find the kid's sentences that stay: waiting, and marked worrying for
   the words they hold now. Move each to the stand-in author, and change
   the fields that name the kid, so nothing of the kid is left on it and
   the one-a-day rule can't clash.
4. Delete the reviewer's suggestions, decisions and line entries for
   every other sentence of the kid, then those sentences.
5. Take the kid's likes off every sentence.
6. Delete the kid's hosted-use count.
7. Delete the profile, and free the place only if that delete removed
   one (so the count of kids can't drift when it runs twice).

Also in this pull request:

- **The stand-in author:** one profile named "Removed kid", made the way
  the other prepared profiles are, that fits the contract checker's
  rules for a user. It can't sign in.
- **The Gallery never shows a stand-in author's sentence**, whatever
  happens to it.
- **A kept sentence goes when the owner has decided it** (choice 3):
  approve, "Try again" and the worry step each delete it and its
  records in place of their usual change, and it leaves the queue. It
  doesn't appear in recent decisions, so there is nothing to undo.
- A kept sentence shows on the Teacher page even if its family was
  paused: the stand-in has no family, and the owner needs to see it.
- Tests search every collection, by the kid's ids and by their words,
  for anything left.

Files: a new `backend/controllers/removeKid.ts`,
`backend/controllers/routes.ts` (the Gallery guard and the decide
step), `backend/models/profile.ts`, `backend/tests/`.

### 18b. Carry out an account's deletion (server; nothing calls it yet)

One function, given a grown-up who isn't an admin, safe to run twice:

1. Carry out 18a for every kid of every family they own.
2. Delete the family (and its number).
3. Write the 30-day record.
4. Delete the grown-up's profile, which ends their sign-ins.

An admin's account is never deleted this way (choice 4).

Files: `backend/controllers/removeKid.ts`, `backend/tests/`.

### 18c. Mark, cancel, and the timed step (server)

- **Fields:** a date on a kid's profile (when the removal is due) and a
  date on a grown-up's profile (when the deletion is due).
- **Four routes** under `/Family`, with the checks every `/Family` route
  has today (signed-in grown-up, own family only, rate limit, JSON, own
  site):
  - start removing a kid; cancel it;
  - start deleting my account; cancel it.
  Starting sets the date to now plus 7 days and never moves a date that
  is already set. Canceling only works while the date is still ahead,
  in one update, so a cancel and the timed step can't both win.
- **`/Family` answers** carry each kid's date and the account's date.
- **During the wait** everything works as today for the kid and the
  grown-up (choice 5). A paused family can still be marked and carried
  out (choice 2).
- **The timed step** (choice 1): the reviewer's 5-minute job, after its
  own work and guarded so a fault here never stops reviewing, asks for
  kids and accounts whose date has passed and carries each out. A due
  item is claimed in one update first, so two runs can't work on the
  same one. It does a few each run and logs counts only, never names or
  words.
- **Test accounts** (choice 9): a test family's wait is one minute, on
  staging only, so the whole path can be checked there. The test
  login's `fresh` clears marks on the test family.

Files: `backend/controllers/classes.ts`, `backend/routes/routes.ts`,
`backend/models/profile.ts`, `backend/index.ts`, the shared contract
types, `backend/tests/classes.test.ts`, `backend/tests/index.test.ts`.

### 18d. My kids (client), after the mockup

- Per kid: "Remove". It asks first, with the spec's warning: "Old
  badges stop working." A kid who is waiting shows the day it happens
  and a button to cancel.
- At the foot of the page: "Delete my account", which asks first. While
  it waits, the page says so at the top with the day and a button to
  cancel.
- The exact words and layout are picked from the mockup. Component
  tests, the accessibility auditor, and a look at the page on a phone
  and a desktop.

Files: `client/src/pages/MyKids.tsx` and its test, the API client.

### 18e. Notes

- The family plan's task 18 box is checked, and the privacy note for
  task 20 gets one line (choice 6).

## Choices for the owner

1. **Where the timed step runs.** Inside the reviewer's 5-minute job
   (my pick: no new scheduler job, nothing new to deploy or pay for), or
   a new job of its own once a day.
2. **A paused family.** Its grown-up can still remove a kid or delete
   the account (my pick: a pause shouldn't stop a family from leaving;
   worrying sentences stay for you all the same). Or refuse while
   paused.
3. **A kept worrying sentence.** Deleted as soon as you decide it, and
   never in the Gallery (my pick). Or kept for some days after.
4. **Admin accounts** (you, teachers) can't use "Delete my account" (my
   pick). The button doesn't show for them.
5. **During the 7 days** the kid writes and signs in as usual (my pick;
   it is what makes a cancel lose nothing). Or sign the kid out at the
   press.
6. **Request logs.** Google's logs of requests keep a kid's app-made id
   in addresses for their usual time. Nothing with a name or words. I'd
   note it on the privacy page (task 20), not change it here.
7. **Mockup.** Two or three layouts for My kids come to you after this
   plan is OK'd, before 18d is built.
8. **Scans.** 18a, 18b and 18c each need "scan changes" at low. I'll
   ask each time, since a scan costs tokens.
9. **A one-minute wait for test accounts on staging** (my pick).
   Without it the carry-out can only be seen 7 days after a press, and
   no QA Wolf flow could cover it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A Google student who hasn't been moved is never deleted | Tests: the carry-out refuses a profile that isn't a kid in a family | |
| Another family's kids, sentences and likes are untouched | Tests: two families, remove in one, compare the other before and after | |
| A kid who isn't marked, and a kid whose mark was canceled, keeps everything and stays signed in | Tests | |
| The Teacher page, Gallery, recent decisions and undo never answer with an error because an author is gone | Tests after each step of the carry-out, and with it stopped halfway | |
| Six places, exact, with requests at once | Tests: remove and add at once; the carry-out run twice | |
| Pause works as in task 17 | `pauseFamily.test.ts` still passes unchanged | |
| `check-contract` still passes (the stand-in fits a user) | Its tests; the owner runs it on staging | |
| Sign-up is refused for 30 days after a deletion, and works again after | `grownUpSignUp.test.ts`, plus one end-to-end test | |
| Only the family's own grown-up can mark or cancel | Tests: another grown-up, a kid, signed out | |
| With `classCodes` off nothing differs | Tests with the flag off | |
| The reviewer's job still reviews when the new step fails | Test: the step throws, reviewing still ran | |
| The backend still exports only its two functions | `tests/index.test.ts` | |
| QA Wolf names: "My kids", "Add a kid", the kid name buttons, "New secret" | A look at the page; any new name is listed in the pull request | |
| Logs hold no names or words | Read the diff; test on the log line | |

## Tools

| Job | Tool |
|---|---|
| Audit A, B, C | Fresh agents, as the playbook says; C at high |
| Security | "scan changes" at low for 18a, 18b, 18c; result in each pull request |
| Screen | Mockup, then the accessibility auditor and a look at the page for 18d |
| Everything else | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- Mockup:
