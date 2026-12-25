# Plan: a student who signs in with Google can delete their account

## Size

Big, because it touches `backend/controllers` and deletes student data. Two
pull requests: the server first, then the screens.

## Goal

A student who signs in with Google can press "Delete my account". Nothing
changes for 7 days, and they can press "Keep". Then their account, their
sentences and their likes are deleted for good. Families already have this;
these students were left out, and the Privacy page says so.

How we'll know it worked after merge: on staging, a test student presses it,
sees the date, presses "Keep", presses it again, and a few minutes after the
wait (1 minute for test accounts) the account and its sentences are gone.

## What happens, step by step

1. The student presses "Delete my account", reads one plain warning, and
   presses "Yes, delete it".
2. For 7 days nothing else changes: they can read and write. A note with the
   date and a "Keep my account" button shows on Today and My sentences, so
   someone whose account a friend pressed it on can see it.
3. After 7 days the timed step (every 5 minutes, already there) looks at it.
   If a sentence of theirs is still waiting to be decided, the account waits
   too, for 30 days more at most (question 1). So does one Scribbles decided
   and marked "Have a look" that no teacher has seen. The 30 days count from
   the first date and never start again, so new sentences can't stretch
   them. Until it's taken up they can still press "Keep".
   A test account skips this wait, and its waiting sentences are deleted, as
   a test kid's are today.
4. Then it's taken up, and from there it only goes forward. One step a run,
   so the steps are minutes apart:
   - **Step 1:** every sign-in of theirs ends, and signing in with Google is
     refused until it's done. A save already under way can still land.
   - **Step 2:** their sentences' ids are noted on their profile. Any
     sentence still waiting moves to "Removed kid", with no name: a waiting
     sentence is never deleted unread. The move also writes any missing
     mark, so a very old one shows on the Teacher page. The decided ones go, with the
     reviewer's records of them, the likes the student gave and their
     helper-use counts. Last of all, "first clean-up done" is written.
   - **Step 3:** only once that mark is there. The same clean-up again, for
     anything that landed late, by the noted ids. The profile goes only when
     no sentence holds their id any more (a teacher's "Undo" can bring one
     back); if one does, the next run tries again.
5. Nothing is kept about the account: no 30-day record. That record stops
   grown-ups using up the day's sign-up places, which students don't take.

**Who can press it:** a Google student who isn't a teacher, isn't the owner
(by email) and owns no family. Checked at the press, when it's taken up, and
before each later step. If it stops being true, the date is cleared, and
the noted ids and the "first clean-up done" mark with it.

**Signing in again later:** where family sign-up is off (production today),
Google makes them a new, empty account. Where it's on, they're told "No
account yet", and can't come back as a student.

**If they are on the site when it's taken up:** their next request signs them
out, as an ended sign-in does today.

## What changes

PR 1, the server:

- `backend/controllers/deleteAccount.ts`: a due deletion can also be a
  Google student's. The student's own steps are above. The grown-up's steps
  stay as they are.
- `backend/controllers/removeKid.ts`: its sentence clean-up takes a place to
  note the ids (the family's list today, the profile for a student), so both
  use the same code. Moving **every** waiting sentence is a choice only the
  student's path makes: families still move only the worrying ones.
- `backend/controllers/removeKid.ts`, an older slip that matters more here:
  very old sentences with no "approved" or "try again" mark count as
  waiting, but can't move to "Removed kid", so they'd be deleted.
- `backend/models/profile.ts`: two new fields, the noted ids and "first
  clean-up done". It reuses `deleteAt` and `deletingSince`.
- `backend/controllers/timedRemovals.ts`: an account held for a waiting
  sentence isn't logged as "late".
- `backend/routes/routes.ts`: `POST /MyAccount/delete` and
  `POST /MyAccount/keep`. Google students only, only from the site's own
  pages, limited per person, and **not** behind the family sign-up switch
  (production has that off, and its students all use Google).
- `backend/contract/api.ts`: for these students only, `GET /Login` and the
  refresher answer (it replaces the whole stored user) also say `canDelete`
  and, once pressed, `deleteAt`. No `canDelete` (an old server, or anyone
  else) means no button.
- `backend/controllers/testLogin.ts`: a `student-delete` test account of its
  own, and a fresh test sign-in clears the new fields.

PR 2, the screens (mockup first):

- My sentences: "Delete my account", for Google students only.
- Today and My sentences: the note with the date and "Keep my account". Two
  wordings: before the date, and after it while a sentence is still waiting
  ("as soon as your last sentences have been read, by <date> at the latest").
  The warning before "Yes, delete it" says this too.
- The Privacy page, five places: how long earlier versions stay; the
  "Deleting" part (these students' button, no 30-day copy); the held-back
  sentence (for these students, any waiting one is kept with no name); the
  part on Google students, with the wait of up to 30 days more; "The short of
  it". And the date.

Left out on purpose: deleting one sentence; a download of their sentences;
teachers' accounts; a grown-up with sentences of their own.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Removing a kid and a grown-up's "Delete my account" work as today | Their tests pass with no edits | Yes: `deleteAccount` and `removeKid` tests, no old test edited |
| A kid with a badge, a grown-up, a teacher, the owner and the stand-in can't be deleted by the new routes, whatever they send | A test for each, on the route and on the timed step | Yes, on the route and the timed step |
| Nobody can delete or keep someone else's account | The routes take no id: only the signed-in person. A test | Yes |
| "Keep" and the timed step can't both win | A test: "Keep" after run 1 is refused | Yes |
| "Keep" still works after the date, until it's taken up | A test | Yes |
| A run that stops halfway is finished by a later one | A test that stops after each write, noting the ids included; one for a student with no sentences | Yes: eight stops |
| One call of the timed step never does two of these steps for one student | A test | Yes |
| No sentence is left with an author who is gone (it would break the Teacher page and the Gallery) | A test: a teacher's "Undo" between steps 2 and 3 | Yes, for families too |
| A teacher's flag added during the 7 days stops it | A test | Yes |
| Nothing of the student's is left in the database, but a waiting sentence with no name | A test that searches Sentence, ReviewSuggestion, ReviewDecision, ReviewLine, HostedUsage, Class and Profile for their ids, name, email and words. (The server's logs run out by themselves; GitHub's pieces stay. The Privacy page says both.) | Yes: searches every collection |
| A sentence that could reach a teacher today still can | Tests: waiting and unread; waiting and worrying; no marks at all (and it shows on the Teacher page after); saved between steps 1 and 2; "Have a look" not seen yet. With an id that isn't a test account's | Yes, but for the gap accepted in C1 |
| Other people's sentences, and likes from others, stay | The same test, with a second student | Yes |
| A Google student who presses nothing sees and does all as today | Existing tests; the answer has no `deleteAt` | Yes: only `canDelete` is new |
| The old site works with the new server, and the new site with the old server | Both fields are optional; a site test with no `canDelete` shows no button | Yes, on both halves |
| The note with the date stays after a refresher is seen | A site test and a server test | Yes, on both halves |
| A grown-up's and a kid's sign-in answer is the same as today | A test | Yes |
| QA Wolf's names: headings, "Start showing", "Ask Scribbles", sense buttons, labels | Not in the diff | Yes: PR 1 has no site file, PR 2 only adds names ("Delete my account", "Yes, delete it", "Keep my account", "Leaving Show ME") |

## Questions for the owner, each with a recommended answer

- **Q1. What if a sentence is still waiting when the 7 days are up?** It
  could be one where a kid tells us something worrying, and these students'
  real name and email are the only way to reach them. **Needs the owner's OK:
  it's about worries.**
  - A (recommended). The account waits until the sentence is decided, for 30
    days more at most. After that the account goes, and the sentence stays on
    the Teacher page as "Removed kid" until a teacher decides it. No waiting
    sentence is ever deleted unread. (One Scribbles already decided, marked
    "Have a look" and still not seen after the 30 days, is deleted.)
  - B. The same as for families: at 7 days the account goes. A sentence held
    as worrying stays with no name, and one nobody has read yet is deleted.
    Faster, but a worry could be lost.
- **Q2. Who may press it?**
  - A (recommended). The student, by themselves. The 7 days, the note and
    "Keep" cover a prank or a change of mind. No grown-up is told.
  - B. The same, and the Teacher page also lists accounts about to be
    deleted. One more list to build and look at.

## Tools

Defaults. A low "scan changes" on PR 1 (`backend/controllers`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| QA Wolf (PR 2) | The preview, 42 flows | 41 passed, 1 failed | The nit fixed in C1 had given Today a hidden "Hi" heading when the sentences don't load, for every student. Taken out: that page's message takes the keyboard instead. A test holds it. |
| C2 (PR 2) | Same agent, the fixes only | 0 / 0 / 0 | All hold, and each test fails without its fix. |
| C1 (PR 2) | Fresh agent, high | 2 / 5 / 1 | Both important ones fixed, with tests: "Keep" asks who is signed in first, as "Delete" does; what a press led to is shown only to the student who pressed. Four nits fixed: an answer that comes after a log-out is dropped, the keyboard's place on Today when the sentences didn't load, a waiting button looks it, the date isn't saved in the browser. One accepted: a page left open past the date shows the new words once it's drawn afresh. Older, left: the refresher's answer has the same log-out gap. |
| B1 (PR 2) | Fresh agent, on three mockups | Shared 1 / 3 / 0, A 2 / 2 / 0, B 0 / 4 / 0, C 3 / 3 / 0 | Taken: the warning says a sentence never checked is kept with no name; "Keep my account" is the bright button in every design; B gets A's heading and button. The build also needs: focus moves, one spoken status line, the server's 403 words, the note when sentences don't load, the button for a student with no sentences and after the page numbers, dates with the weekday. A's and C's note still pushes "Start showing" down on a phone. |
| C2 (PR 1) | Same agent, the fixes only | 0 / 3 / 0 | All fixed ones hold. Three nits left: a re-made test account's logins start from 0 again (staging only; older tests count on it), the late count asks about each held account once, and a rare stop in a kid's removal mends itself on a later run. |
| Scan (PR 1) | Claude Security, "scan changes" at low | 0 / 1 / 0 (one low finding) | Fixed: a new Google account's logins start from their own number, so a login from before a deletion never matches. |
| C1 (PR 1) | Fresh agent, high | 1 / 5 / 0 | The important one fixed, with a test: a family's last sweep keeps a kid on its list while a sentence of theirs is left. Four nits fixed (late warnings, held accounts looked at once a run, nothing deleted that isn't noted, more tests). One accepted: a sentence saved in the same moment as step 1, then decided and marked "Have a look" by Scribbles in the few minutes before step 2, is deleted unseen. |
| A2 | Same agent, the fixes only | 4 / 3 / 0 | 7 of 8 fixed, 1 partly. All seven new ones taken: test accounts don't wait, words for the longer wait, very old sentences show on the Teacher page, "Have a look" waits too, marks cleared with the date, the 30 days never restart, families' rule unchanged. |
| A1 | Fresh agent, on the plan | 8 / 8 / 1 | All taken: unread sentences are never deleted, question 1 put fairly, `canDelete`, the "first clean-up done" mark, no profile deleted while a sentence is left, the student's own rule, the note survives a refresher, five Privacy places. |

## The owner's OKs

- Plan: "Plan OK, wait for the sentence, student presses it" (Dec 24): A for both questions.
- Mockup: "Build design B" (Dec 25).
