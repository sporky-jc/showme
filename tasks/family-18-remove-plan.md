# Plan: remove a kid and delete an account (family plan, task 18)

Part 2 of `tasks/phase4-family-before-production-plan.md`, second task.
The work path is `.claude/playbook.md`. Spec:
`spec/SPEC-family-sign-up.md`, "My kids" and "Remove", and success
criteria 4, 10, 12 and 17. Everything here is behind the `classCodes`
flag, like the rest of family sign-up.

## Size

Big: it changes `backend/controllers`, deletes student data, ends kids'
sign-ins, adds a timed step, and changes the My kids screen. Five small
pull requests and a notes one. (The spec has one row for task 18;
CLAUDE.md asks for one small change each, so it is split.)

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
  the grown-up's profile and likes. Only a scrambled copy of the Google
  id is kept, for 30 days, so that account can't sign up again in that
  time.

How we'll know it worked after merge: on staging, with test families
made for this (see 18d): press remove, see the wait on My kids, cancel,
see the kid as before; press again and, about 6 minutes later (the
one-minute test wait plus the 5-minute job), see the kid gone, a place
free, their sentence out of the Gallery, and the kid's badge refused.
The same for "Delete my account": the family is gone. The 30-day
sign-up refusal can't be seen on staging (test accounts don't sign up
with Google); backend tests check it end to end. Later a QA Wolf flow
can cover the staging part (outside quiet hours).

## What is there today (checked on `staging`, 9 December)

- No removal or deletion exists: no fields, no routes, no button.
- The 30-day record (`DeletedAccount`) and the sign-up refusal that reads
  it exist and are tested. Nothing writes the record.
- A kid's data lives in: their profile; their sentences (with copies of
  the words the reviewer worked on); the reviewer's suggestions,
  decisions and line (each by sentence, and holding old words too); the
  likes on other kids' sentences (by the kid's profile id); the day's
  count of hosted helper use (by a scrambled id, gone by itself in 2
  days); the family's count of kids and its sign-in number.
- A grown-up's data: their profile, their family, and any likes they
  gave. A few grown-ups may have sentences of their own (an admin whose
  flag was taken off; later, task 19's "This one is a parent").
- A sentence whose author's profile is missing breaks the Teacher page,
  the Gallery, recent decisions and undo (they answer with an error).
  The contract checker also counts it as a fault.
- There are no database transactions to lean on. A kid's save, and a
  like, each read the profile first and write after.
- The only timed job is the reviewer's, every 5 minutes. It returns
  early when the reviewer is off, on every other run, and when paused,
  and a fault in one part stops the rest of that run.
- My kids has a confirm pattern ("New secret" asks first). There is no
  account area.

## What changes

Each pull request goes into `staging`, in this order. Nothing can be
marked until the steps that carry it out are in place and tested, so a
mark can never sit with nothing to act on it.

### 18a. The app copes with a stand-in author (server; none exists yet)

- **The stand-in author:** one profile named "Removed kid".
  - A fixed id of its own, shaped so no rule for kids, test accounts or
    Google students matches it. Role `kid`, in no family, no secret, so
    it can't sign in and is on no roster, My kids list or pause list.
  - Made on first use (not at start-up, so nothing new appears while the
    flag is off), in a way that is safe when two runs make it at once.
  - It fits the contract checker's rules for a user.
- **A stand-in's sentence is left out** of the Gallery
  (`backend/models/gallery.ts`), of liking, of recent decisions and of
  undo. It shows only in the Teacher page's waiting queue.
- **Deciding it deletes it** (choice 3): approve and "Try again" on a
  stand-in's sentence delete the sentence and its records, matched on
  author, words and date, in place of their usual change. The queue
  comes back without it.
- **An ordinary decision also matches the author** it read, so a
  decision that lands just as a sentence moves to the stand-in changes
  nothing and the page gets its usual "this changed" answer. The author
  is an extra the Teacher page's routes pass in; the reviewer's own
  caller of the same write is not touched.
- A stand-in's sentence shows on the Teacher page even if its family was
  paused: the stand-in has no family, and the owner needs to see it.
- No file in `backend/reviewer/` or `backend/tagger/` changes.

Files: `backend/models/profile.ts`, `backend/models/gallery.ts`,
`backend/models/sentenceWrites.ts`, `backend/controllers/routes.ts`,
`backend/controllers/likes.ts`, `backend/tests/`.

### 18b. Carry out a kid's removal (server; nothing calls it yet)

- **Fields:** on a kid's profile, the date the removal is due and a
  claim mark (when a run took it up). On the family, a short "to
  finish" list: kids whose place has been freed and whose last sweep
  isn't done. Each entry holds both of the kid's ids (the profile's, for
  likes; the app-made one, for sentences), so the work can go on after
  the profile is gone.
- **Claim first.** One update takes a kid whose date has passed and who
  isn't claimed (or whose claim is over 15 minutes old, so a run that
  died is taken up again). Once claimed, a removal only goes forward:
  it can't be canceled, and My kids routes refuse the kid for
  everything but reading.
- **The carry-out**, safe to run twice or to stop anywhere and run
  again. It only ever acts on a profile that is a kid in a family, so a
  Google student who hasn't been moved can't be deleted by it. In
  order:
  1. End the family's sign-in number (the code's own order: number
     first).
  2. One update on the kid: drop the secret words, forget every device,
     end every session. With no secret, no badge, tap or number gets the
     kid back in.
  3. Move the sentences that stay to the stand-in: waiting, and marked
     worrying for the words they hold now, by the same code the Teacher
     page's "Check in" count uses (either source). One update for each,
     which only lands if the sentence is still waiting with the same
     words. The fields that name the kid are rewritten and the day key
     is taken off, so the one-a-day rule can't clash. Records for its
     older words are deleted; only those for its current words stay.
  4. Delete the reviewer's suggestions, decisions and line entries for
     every sentence still under the kid, then those sentences.
  5. Take the kid's likes off every sentence.
  6. Delete the kid's hosted-use count.
  7. Free the place: one update on the family, only if the kid isn't on
     the "to finish" list yet. It always writes the kid on the list, and
     lowers the count only if the count is above 0. (A family from
     before counts is counted first.)
  8. Delete the profile.
  9. Do steps 3 to 5 once more, by the ids on the list. A save or a like
     that was already under way when the kid was signed out can land
     late; this sweeps it.
  10. On the next run, sweep once more, then take the kid off the list.
- **The "to finish" list is work of its own.** The timed step also
  takes up every family whose list isn't empty and does steps 9 and 10
  for each entry, with no claim needed (both are safe to repeat). So a
  stop after the profile is gone is still finished.
- **What is true about a missing author:** a late save can leave a
  sentence with no author, almost always for under a second, and at
  most until the next run (5 minutes). Pages could answer with an error
  for that sentence's readers in that time. Stopping it fully would
  need a change to how every save works, which is not in this task.
- **A test kid's sentence is never kept** (it would land in the real
  queue, where the test teacher can't see it). It is deleted.
- **A sweep** for the timed step: delete any stand-in sentence that is
  no longer waiting, with its records. (A decision on one marks it
  decided first, then deletes its records, then the sentence, so a stop
  halfway leaves this sweep something to find. A kid's own deleted
  sentences are remembered on the "to finish" entry until the last
  sweep, so a reviewer's record that lands late is deleted too.)
- Tests search every collection, by the kid's ids and by their words,
  for anything left; stop the carry-out after each step and run it
  again; and run a save, a like, a decision, an add and a cancel in the
  middle.

Files: a new `backend/controllers/removeKid.ts`,
`backend/controllers/classes.ts` (the refusal for a claimed kid),
`backend/models/profile.ts`, `backend/models/class.ts`,
`backend/tests/`.

### 18c. Carry out an account's deletion (server; nothing calls it yet)

- **Fields:** on a grown-up's profile, the date the deletion is due and
  a claim mark, as for a kid.
- **Never** for an admin or the site's owner, checked here again in case
  that changed during the wait. **Never** for a grown-up who has
  sentences of their own (choice 10): the step leaves the account as it
  is, clears its date so My kids stops showing a wait, and logs a count
  for the owner.
- **The carry-out**, safe to run twice:
  1. Claim the account and end the grown-up's sign-ins in the same
     update. From here every `/Family` route refuses them, so no new
     family or kid can appear halfway.
  2. Carry out 18b for every kid of every family they own.
  3. Delete each family, only when no profile still belongs to it and
     its "to finish" list is empty. If not, stop; the next run goes on.
  4. Take the grown-up's likes off every sentence.
  5. Write the 30-day record (not for a test account).
  6. Delete the grown-up's profile, then take their likes off once
     more.
- **A claimed account can't get back in:** Google sign-in refuses it,
  and the `/Family` refusal reads the claim, not only the session.
- Tests search every collection by the grown-up's profile id, Google id
  and email; one end-to-end test signs up, deletes, and is refused at
  sign-up.

Files: `backend/controllers/removeKid.ts`,
`backend/controllers/classes.ts`, `backend/controllers/auth.ts`,
`backend/models/profile.ts`, `backend/tests/`.

### 18d. Mark, cancel, and the timed step (server)

- **Four routes** under `/Family`: start removing a kid and cancel it;
  start deleting my account and cancel it. Each needs a signed-in
  grown-up acting on their own family, the family rate limit, and the
  own-site check the kid sign-in routes use.
  - Starting sets the date to now plus 7 days and never moves a date
    that is already set.
  - Canceling is one update that needs the item not to be claimed. (The
    claim, not the clock, decides, so a cancel and the timed step can't
    both win.)
  - Starting a deletion is refused on the server for an admin, the
    site's owner, and a grown-up with sentences of their own.
- **`/Family` answers** carry each kid's date on the kid and the
  account's date on each family in the list (the answer stays a list).
  Both are fields the website may or may not get, so the live site
  keeps working during a deploy.
- **During the wait** everything works as today for the kid and the
  grown-up (choice 5). A paused family can still be marked and carried
  out (choice 2).
- **The timed step** (choice 1) rides on the reviewer's 5-minute job
  but doesn't depend on it:
  - it runs on every run: reviewer on or off, either kind of run,
    paused or not, and whether or not the reviewing part failed; a fault
    in it never stops reviewing;
  - it runs whether `classCodes` is on or off: a due removal is a
    promise;
  - it does a few items each run, starts none when under about 30
    seconds are left, and logs counts only, never names or words.
- **Test accounts** (choice 9):
  - Two new test grown-ups with families of their own, one for remove
    and one for delete, so the family other flows share is never marked.
  - Their wait is one minute. That needs both: the family's owner, read
    on the server, is a test account, and the server is the staging
    one. A test checks that the wait is 7 days anywhere else.
  - The test login's `fresh` clears dates, claims and "to finish"
    lists on them.

Files: `backend/controllers/classes.ts`, `backend/routes/routes.ts`,
`backend/index.ts`, `backend/controllers/testLogin.ts`, the shared
contract types, `backend/tests/` (`classes`, `reviewerSchedule`,
`testlogin`, `index`).

### 18e. My kids (client), after the mockup

- Per kid: "Remove". It asks first, with the spec's warning: "Old
  badges stop working." A kid who is waiting shows the day it happens
  and a button to cancel.
- At the foot of the page: "Delete my account", which asks first. It
  doesn't show for an admin. While it waits, the page says so at the
  top with the day and a button to cancel.
- The exact words and layout are picked from the mockup. Component
  tests, the accessibility auditor, and a look at the page on a phone
  and a desktop.

Files: `client/src/pages/MyKids.tsx` and its test, the API client.

### 18f. Notes

- The family plan's task 18 box is checked, and the privacy note for
  task 20 gets its lines (choice 6).

## Choices for the owner

1. **Where the timed step runs.** With the reviewer's 5-minute job, but
   running whatever the reviewer's state (my pick: no new scheduler job,
   nothing new to deploy or pay for), or a new job of its own once a
   day.
2. **A paused family.** Its grown-up can still remove a kid or delete
   the account (my pick: a pause shouldn't stop a family from leaving;
   worrying sentences stay for you all the same). Know that a deleted
   account's pause goes with it: after 7 plus 30 days the same Google
   account could sign up clean. Or refuse both while paused.
3. **A kept worrying sentence.** Deleted as soon as you decide it, and
   never in the Gallery (my pick). Or kept for some days after.
4. **Admin accounts** (you, teachers) can't use "Delete my account" (my
   pick). The button doesn't show and the server refuses.
5. **During the 7 days** the kid writes and signs in as usual (my pick;
   it is what makes a cancel lose nothing). Or sign the kid out at the
   press.
6. **What stays in logs.** Google's request logs keep, for 30 days, the
   kid's app-made id and the grown-up's Google id. No names, no words.
   A kid's own device also keeps their app-made id in a cookie until it
   is next used. I'd note both on the privacy page (task 20), not
   change them here.
7. **Mockup.** Two or three layouts for My kids come to you after this
   plan is OK'd, before 18e is built.
8. **Scans.** 18a to 18d each need "scan changes" at low. I'll ask each
   time, since a scan costs tokens.
9. **A one-minute wait for the two new test families on staging** (my
   pick). Without it the carry-out can only be seen 7 days after a
   press, and no QA Wolf flow could cover it.
10. **A grown-up with sentences of their own** can't delete their
    account; the page tells them to ask you (my pick: rare, and deleting
    the profile would break pages for everyone). Or treat those
    sentences as a kid's.
11. **Sentences Scribbles hasn't finished reading.** As the spec is
    written, only a sentence already marked worrying is kept. A waiting
    sentence that hasn't been read yet (written minutes before, or any
    time the reviewer is off) is deleted unread. That follows the spec
    (my pick: the kid kept writing for 7 days with the reviewer
    watching). Or keep every waiting sentence under "Removed kid" until
    you decide it, which is safer and leaves more of a removed kid's
    words in place for longer.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A Google student who hasn't been moved is never deleted | Tests: the carry-out refuses a profile that isn't a kid in a family | |
| Another family's kids, sentences and likes are untouched | Tests: two families, remove in one, compare the other before and after | |
| A kid who isn't marked, and a kid whose mark was canceled, keeps everything and stays signed in | Tests | |
| The Teacher page, Gallery, recent decisions and undo don't answer with an error because an author is gone, but for a late save until the next sweep | Tests after each step of the carry-out, with it stopped at every point (also after the profile is gone), and with a late save and a late like | |
| Six places, exact | Tests: remove and add at once; the carry-out run twice and stopped between steps; a family with no count; a count of 0; `fresh` in the middle | |
| A stand-in's sentence is never approved, liked, tagged or undone, and is in no roster, My kids list or pause list | Tests | |
| No file in `backend/reviewer/` or `backend/tagger/` changes | The diff | |
| An admin or the owner can't be marked or deleted | Tests, at the press and at the carry-out | |
| A real family's wait is always 7 days | Test with a production project name, and with a real owner | |
| Pause works as in task 17 | `pauseFamily.test.ts` passes unchanged | |
| `undo.test.ts`, `reviewerSchedule.test.ts` and `testlogin.test.ts` pass with their old cases unchanged | CI | |
| `check-contract` still passes (the stand-in fits a user) | Its tests; the owner runs it on staging | |
| Sign-up is refused for 30 days after a deletion, and works again after | `grownUpSignUp.test.ts`, plus one end-to-end test | |
| Only the family's own grown-up can mark or cancel | Tests: another grown-up, a kid, signed out, another site | |
| With `classCodes` off no route or screen differs | Tests with the flag off | |
| The reviewer's job reviews as before when the new step fails, and the step runs when reviewing is off or fails | `reviewerSchedule.test.ts`: off, the skipped run, a throw from each side | |
| The backend still exports only its two functions | `tests/index.test.ts` | |
| QA Wolf names: "My kids", "Add a kid", the kid name buttons, "New secret" | A look at the page; any new name is listed in the pull request | |
| Logs hold no names or words | Read the diff; test on the log line | |

## Older problems the audit met (not fixed here)

- Today's `/Family` routes have no own-site check; the cookie's own
  setting is the guard. The four new routes get the check. Adding it to
  the old ones would be a small pull request of its own.
- The test login's `fresh` deletes test sentences but leaves the
  reviewer's records for them. 18b's tests will need to allow for it or
  it gets a small fix first.
- Nothing mends a family's count of kids if it is ever wrong.
- A fault in one part of the reviewer's job stops the rest of that run.

## Tools

| Job | Tool |
|---|---|
| Audit A, B, C | Fresh agents, as the playbook says; C at high |
| Security | "scan changes" at low for 18a to 18d; result in each pull request |
| Screen | Mockup, then the accessibility auditor and a look at the page for 18e |
| Everything else | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A | 9 / 13 / 5. Important: no claim field, so a cancel could beat a carry-out already begun; sign-ins not fully ended and in the wrong order; a late save or like could leave a sentence with no author; the count of kids could drift; a decision in the middle could leave a stand-in sentence forever; a deleted account stayed signed in until the end; the grown-up's own likes and sentences missing; the timed step placed where it often wouldn't run; the staging check not doable and the shared test family at risk. | All taken: claim marks and "only forward"; number first, then the secret dropped with the sign-ins; a second sweep after the profile goes; the place freed before the profile, once; decisions match the author, and a sweep for stand-in sentences; the account claimed and signed out first; likes pulled, own sentences refused (choice 10); the step runs on every run; new test families, 30-day check in backend tests. Nits taken: the stand-in spelled out, 18a split in two, files and rows added, choices 2, 6 widened, choice 11 added. Older ones listed above. |

| 2 | A (fixes only) | 1 / 5 / 0. Six of nine fixed outright, three partly. Important and new: after a stop once the profile was gone, nothing found the last sweep again; the list write hung on the count; an account's deletion could drop a list with work left. Nits: "milliseconds" was a promise the code can't keep; a claimed grown-up could sign in again with Google; the reviewer's caller of the decision write; a past date left showing; where the account's date sits. | All taken: the "to finish" list holds both ids and is work the timed step takes up by itself; the kid is always listed, the count only lowered above 0; a family goes only with an empty list; the missing-author window is stated as it is; sign-in and `/Family` read the claim; the author match is an extra; the date is cleared; the date sits on each family. These last fixes were not audited again (the playbook stops at two rounds); Audit C at high reads the built code. |
| 1 | B (mockup: three My kids layouts) | Shared: the ask said "Old badges stop working" while the wait said "nothing changes"; no ask said the press can be undone. A: the kid's wait sat at the foot of a long card; Remove sat close under the checkbox. B: delete had no heading; a waiting kid's card hid its buttons; "Leaving on" was vague. C: remove and delete buttons side by side; one shared date; no sign on the kid's card. Pick: A with three changes. | A fourth layout, D, drawn from the pick: the kid's wait at the top of the card, coral "Keep" buttons, Remove under a dashed line, delete in its own "Leaving Show ME" part. Words made true: badges stop working when the 7 days are up, and "You can change your mind until then." All four go to the owner. |
| 1 | C on 18a (#407, high) | 1 / 9 / 2. Important: the route's author match had no test of its own. Nits: the stand-in's delete matched the id but not the author; the records helper sat in a controller; thin spots in the tests. For 18b: the move must set author and id in one write and leave the reviewer's marks as they are; reviewer records can be left with no sentence. | A test through `PATCH /Admin` that fails without the match; the delete matches the author; the helper moved to `models/`; tests made stronger. 18b takes the rest: one write for the move, and a sweep of records with no sentence. |
| 1 | Scan on 18a (#407, changes, low, `b099b4a`) | 0 findings. | Result put in the pull request. |
| 1 | C on 18b (#408, high) | 3 / 9 / 4. Important: the carry-out would have cleared the sentences of anyone passed to it who wasn't a claimed kid; the last sweep's wait counted from when the place was freed, and a stale run could free a place twice; four guards had no test. | All three fixed: only a kid in the family under the run's own claim is touched; the wait counts from when the profile went, and only the newest claim deletes it; tests added, each checked by taking its guard out. Nits taken: My kids' writes and a number's sign-in check the claim; a sentence is deleted only as it was read. For 18d: cap and catch per item, log counts. |
| 1 | Scan on 18b (#408, changes, low, `d799812`) | 0 findings. | Result put in the pull request. Merged 9 December on the owner's ask. |
| 1 | C on 18c (#409, high) | 2 important, and nits. Important: a grown-up with no kids could be deleted in one pass, so a request already under way could leave a kid, a family or a like behind; the "family still has someone" test didn't prove its guard. | Both fixed: no deletion finishes in the pass that first takes it up; the test rewritten, and checked by taking the guard out. Nits taken: a kid the deletion began on is due by itself; the 30-day record's date is written by the run that finishes; a grown-up with a second family is refused. For 18d: kids' last sweeps before accounts, counts in the log, test sign-in and `fresh` cope with claims, indexes for the dates. |
| 1 | Scan on 18c (#409, changes, low, `4eb74de`) | 0 findings. | Result put in the pull request. Merged 10 December on the owner's ask; staging's checks green. |
| 1 | C on 18d (#410, high) | 1 / 7 / 1. Important: the kids' last sweeps and the stand-in sweep each ran as one block, so a fault in one item stopped the rest on every run, and neither looked at the time. | Fixed: each is an item of its own, counted on a fault, and none starts once the time is up. Nits taken: a test for the accounts' time check; a kid counted only when gone; comments in order; `fresh` takes back a finishing kid's likes. Left and listed in the pull request: the website must send `{}`; a narrow window where a fresh test login gets a new family code; one more read per family. |
| 1 | Scan on 18d (#410, changes, low, `de87190`) | 0 findings. | Result put in the pull request. Merged 10 December on the owner's ask; staging's checks green. |
| 1 | C on 18e (#411) | 1 / 7 / 2. Important: a refused delete and a late "Keep my account" said "check your internet". | Fixed: the page shows the server's own words. Nits taken: the account's date survives an older answer about one family; spacing; the tests' day holds in every time zone. |
| 1 | Accessibility on 18e (#411; the page run with the keyboard, no screen reader) | 2 / 4 / 4. Important: a failed "Keep" left the keyboard nowhere; on a short phone a button the keyboard was sent to could sit under the bar of links. | Both fixed and checked again at 320 by 568. Nit taken: the warning is read with each question. Left and listed in the pull request: "Yes, remove" is the same name in each card (the mockup's words); the account's notice has no heading. |
| - | 18e merged (#411), 10 December, on the owner's ask | Staging's checks green. | 18f (notes only, Tiny) merged as #412 on the owner's ask. Task 18 is done. |

## The owner's OKs

- Plan: 9 December 2026, in chat ("Plan OK; build it"), every choice as
  picked in the plan.
- Mockup: 9 December 2026, in chat ("Build layout D"): layout D, with
  its words as shown on the mockup page.
