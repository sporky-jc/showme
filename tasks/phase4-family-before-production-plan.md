# Plan: Phase 4, before family sign-up reaches production

Phase 4 of the system review (December 2026). Family sign-up is built on
`staging` behind the `classCodes` flag (tasks 1 to 16 of
`tasks/family-sign-up-plan.md`). This phase closes the gaps the review
found in it, and names what is left of that plan.

## Size

Big, because it touches `backend/controllers`, `backend/middlewares`,
student data and kids' sign-in. Each pull request below has its own size.

## Goal

Before the `classCodes` flag is ever on in production: a profile with no
name can't put a sentence in front of teachers or the gallery; nothing a
kid's session can do weakens a grown-up's choice about a device; the My
kids, "Who's writing?" and Write pages don't lose or hide things on a bad
connection; and no two profiles can share one id.

How we'll know it worked after merge: each pull request's own check below,
on staging; the QA Wolf run after each merge stays green ("a test parent
adds a kid", "two kids take turns on one device").

## Part 1: seven fixes (this plan)

One pull request each, into `staging`.

### A. A profile with no name can't write (Big)

- **Why:** a sentence whose author has no first name can't be shown, and
  one such sentence makes the Teacher page and the gallery fail for
  everyone. A grown-up has no name by design; a teacher who signed up as a
  grown-up is the gap.
- **What:** `backend/middlewares/writer.ts` refuses a save or an edit from
  any profile with no first name, with the words grown-ups get today. The
  demo-account seeding (`backend/utils/sampleData.ts`) refuses a profile
  with no first name, since it writes sentences under it.
- **Not in this pull request:** showing a list when one author is missing.
  Task 18 (remove a kid) needs that and brings "Removed kid" with it.
- **Before merge:** `check-contract` on staging, to see if such a sentence
  is already there (the owner or a workflow with the database runs it; no
  database address comes into the chat).
- **Check:** new tests in `backend/tests/grownUpSignUp.test.ts` and for
  the seeding; a teacher with a name still writes.

### B. A kid's "remember me" never pushes a grown-up's device off (Big)

- **Why:** a kid's profile keeps at most 10 devices and drops the oldest,
  whoever made the entry. A grown-up's "Yes, it's ours" (kept a year) can
  be pushed off by entries a kid's session makes (kept 30 days).
- **What:** in `backend/controllers/kidLogin.ts`, an entry made by a kid
  only ever pushes off other kid-made entries. Grown-up entries leave when
  they run out, when a grown-up entry pushes them off at the cap of 10, or
  by "Sign out on every device" and "New secret", as today.
- **Check:** `backend/tests/kidLogin.test.ts`: the "oldest goes" test now
  says which kind goes; a new test fills the list from a kid's session and
  the grown-up's device still gets in.

### C. "Forget me" ends that hour's power to remember a device (Big)

- **Why:** "Forget me on this computer" takes the device off the kid's
  list, but a session from before it can still ask to be remembered again
  until its hour runs out.
- **What:** the profile keeps the time of its last "Forget me". A session
  that started at or before that time can't make a device entry
  (`POST /auth/device` says no). A new sign-in can, as today.
- **Known and accepted:** in that hour, the kid's other signed-in devices
  can't press "remember me" either; they can after their next sign-in. A
  kid's log-out still ends only that device's session, as the family plan
  decided.
- **Check:** `backend/tests/kidLogin.test.ts`: forget, then an old session
  can't be remembered; a fresh sign-in can.

### D. My kids asks again after sign-in, and has "Try again" (Normal)

- **What:** `client/src/pages/MyKids.tsx` asks for the family again when
  someone signs in on the page, and when the answer never came (no
  connection) it says so with a "Try again" button, the way the Teacher
  page does. A refusal still shows today's line.
- **Names:** "My kids", "Add a kid", "Back to home" and the sign-in line
  stay. New: "Try again" (the Teacher page's words).
- **Check:** `client/src/pages/MyKids.test.tsx`; a look at the page.

### E. A name is taken away only when the server says so (Normal)

- **What:** in `client/src/pages/Login.tsx`, a tap on a name takes the
  name off the list only when the server answers that this device doesn't
  know the kid (a 401). No connection, a server fault or "too soon" keep
  the name and say "try again".
- **Check:** `client/src/pages/Login.test.tsx`: the 401 test stays; new
  tests for no connection and a 500.

### F. An edit that opens on old words says so (Normal)

- **What:** in `client/src/pages/Write.tsx`, when an edit opens on words
  left from an earlier try that differ from the saved sentence, a short
  line says so, with a "Start from my saved sentence" button that drops
  the old words. A new sentence's draft works as today.
- **Names:** "Now show it", "Ask Scribbles" and the sentence heading stay.
  New: the line and its button.
- **Check:** `client/src/pages/Write.test.tsx`; the shared-device tests
  ("keeps nothing on the device for a Google student", "after the login
  runs out…") stay green; a look at the page.

### G. No two profiles share one id (Big)

- **Why:** `Profile.id` has no index: every signed-in request scans the
  collection, and nothing stops two profiles with one id.
- **What, in two steps:**
  1. `check-contract` gains a row: profiles that share an id. The owner
     (or a workflow with the database) runs it on staging and production.
  2. Only with zero on both: a unique index on `id` in
     `backend/models/profile.ts`. The start-up step fills in old roles
     first, and a failed index build is logged, not fatal.
- **Check:** `backend/tests/profile.test.ts` (index names, a second
  profile with the same id is refused, the test login's upsert still
  works); after the deploy, the start-up log shows no index error.

## Part 2: what is left of the family plan

Not built yet (checked on `staging`, 9 December): tasks 10, 17, 18, 19 and
20. Each is its own Big task on the family plan, with its own audits and
OK, after Part 1. Proposed order:

1. **17, pause a family.** Groundwork is there; nothing sets it yet.
2. **18, remove a kid and delete an account.** Brings "Removed kid" and
   the daily step.
3. **20, the privacy page.** The owner's lawyer reads it before
   production.
4. **10, the bot check and the daily ceiling.** Needs the owner's
   Turnstile widget and its two keys in GitHub first.
5. **19, moving Google students.** Last, as the family plan says.

Noted for those tasks: the "I use Google" button shows always (task 9
said only while a Google student is unmoved); a paused family's kids get
the "doesn't know you" answer, where task 17 wants them told why.

## Order

D, E and F first (client only, apart from each other). Then A. Then B and
C, one after the other: both change `kidLogin.ts`. G's step 1 any time;
step 2 after the owner's check.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A teacher with a name still writes; a grown-up still can't | `grownUpSignUp.test.ts` | |
| A kid's log-out ends only that device's session | `kidLogin.test.ts` "a kid's log-out ends only that device's session" | |
| "Sign out on every device" and "New secret" still end every sign-in | `kidLogin.test.ts`, `classes.test.ts` | |
| A grown-up's "Yes, it's ours" still remembers up to 8 kids on a device | `kidLogin.test.ts` | |
| Nothing of a Google student's is kept on a shared device | `Write.test.tsx` "keeps nothing on the device for a Google student" | |
| A kid's unsent words survive a session that runs out | `Write.test.tsx` draft tests | |
| A device the server forgot still loses the name | `Login.test.tsx` "takes the name away" | |
| Headings, "Start showing", "Ask Scribbles", "My kids", "Add a kid", kid name buttons | QA Wolf run on staging after each merge | |
| With `classCodes` off, nothing differs from today | the flag tests stay green | |
| Production's flags stay empty | `promote-production.yml` untouched | |

## Tools

| Job | Tool |
|---|---|
| All | defaults |
| Security scan | "scan changes" at low for A, B, C (`backend/middlewares`, `backend/controllers`), with the owner's words on time and tokens |
| Mockup | one design page for D and F together (a small line and a button each); E changes no screen |

## The owner's choices

1. **Plan OK?**
2. **Scope:** Part 1 now, Part 2 one task at a time after it (proposed).
3. **C's trade:** for up to an hour after "Forget me", the kid's other
   devices can't press "remember me". OK, or should "Forget me" stay as it
   is?
4. **Mockups for D and F:** a design page with 2 options each (the
   playbook's stop), or skip it for D, which copies the Teacher page's
   "Try again".
5. **G:** who runs `check-contract` on staging and production.
6. **Scans:** yes to three at low (A, B, C)?

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
