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
kid's session can do, apart from "Forget me on this computer", weakens a
grown-up's choice about a device; the My
kids, "Who's writing?" and Write pages don't lose or hide things on a bad
connection; and no two profiles can share one id.

How we'll know it worked after merge: each pull request's own check below,
on staging; the QA Wolf run after each merge stays green ("a test parent
adds a kid", "two kids take turns on one device").

## Part 1: seven fixes, eight pull requests (this plan)

Each into `staging`.

### A. A profile with no name can't write (Big)

- **Why:** a sentence whose author has no first name can't be shown, and
  one such sentence makes the Teacher page and the gallery fail for
  everyone. A grown-up has no name by design; a teacher who signed up as a
  grown-up is the gap.
- **What:** `backend/middlewares/writer.ts` keeps today's rule (a grown-up
  who isn't a teacher can't write) and, as well as it, refuses a save or
  an edit from any profile with no first name, with the same words. The
  demo-account seeding (`backend/utils/sampleData.ts`) refuses a profile
  with no first name before it deletes anything or makes it a teacher, and
  the script says so in a line of its own.
- **Not in this pull request:** showing a list when one author is missing.
  Task 18 (remove a kid) needs that and brings "Removed kid" with it.
- **Before merge:** the owner's `check-contract` run on staging (see G1).
  If it finds such a sentence, taking it out is its own task, the owner's
  call.
- **Check:** new tests in `backend/tests/grownUpSignUp.test.ts` (a teacher
  with no name can't save; a grown-up with a name who isn't a teacher
  still can't; a teacher with a name still can) and for the seeding.

### B. A kid's "Yes, it's ours" never undoes a grown-up's (Big)

- **Why:** a kid's profile keeps at most 10 devices, and a device knows at
  most 8 kids; both drop the oldest, whoever made it. So an entry a
  grown-up made (kept a year) can be pushed off by entries made from a
  kid's session (kept 30 days).
- **What:** in `backend/controllers/kidLogin.ts`, a call from a kid's
  session never takes a grown-up-made entry off any kid's list:
  - **The kid's own list (10):** a kid-made entry only pushes off the
    oldest kid-made entry. When all 10 are a grown-up's, nothing is added,
    the answer says so, and the device's cookie is not changed. Done as
    one update, with today's "Sign out on every device" guard in that same
    update, so two calls at once can't pass the cap or drop a grown-up's
    entry.
  - **The device (8 kids):** on a device that already knows 8 kids, a
    kid's yes is refused; nobody is pushed out. A grown-up's number still
    adds a kid there and drops the oldest, as today.
  - **The same kid, a device a grown-up set up:** a kid's yes changes
    nothing; the grown-up's year-long entry stays.
- **Build notes (from the audit):** "room for it" is part of the update's
  filter, so no match means not added (a pipeline update needs Mongoose's
  `updatePipeline: true`). This device's old key for the kid comes off in
  that same update, never before it. "Knows 8 kids" counts names a tap
  would still work for; dead entries leave the cookie. A kid already among
  the 8 with a kid-made entry may say yes again and gets a fresh key, as
  today. "Changes nothing" answers 200 and sets no cookie.
- **What a refused kid sees:** nothing new; the page already says nothing
  when "Yes, it's ours" fails, and the kid uses their badge next time (see
  the owner's choices).
- **Check:** `backend/tests/kidLogin.test.ts`: the "oldest goes" test now
  says which kind goes; the "8 kids" test's kid half becomes "the 9th is
  refused, all 8 stay" (the drop stays covered by `grownUpNumber.test.ts`);
  new tests: a list full of grown-up entries, a full
  device, the same kid on a grown-up's device, two calls at once.

### C. "Forget me" ends that session's power to remember a device (Big)

- **Why:** "Forget me on this computer" takes the device off the kid's
  list, but a session from before it can still ask to be remembered again
  until its hour runs out.
- **What:** the profile keeps a count of "Forget me"s, and each kid's
  session carries the count it was started with (`backend/controllers/auth.ts`,
  `backend/middlewares/auth.ts`). A kid's "Yes, it's ours" adds its entry
  only if the count is still the same, checked inside the same update as
  B's. The count goes up only when "Forget me" really took a device off.
  A grown-up's number is never held back by it. A missing count, on the
  profile or in a session from before the deploy, is 0. (A count, not a time:
  sessions are stamped in whole seconds and servers' clocks differ.)
- **Known and accepted:** after a "Forget me" that took a device off, the
  kid's other signed-in devices can't say "Yes, it's ours" until their
  next sign-in (an hour at most). A kid's log-out still ends only that
  device's session, as the family plan decided.
- **Check:** `backend/tests/kidLogin.test.ts`: forget, then the old
  session can't be remembered; a fresh sign-in can, even in the same
  second; a grown-up's number still works right after; "Forget me" on a
  device that never knew the kid changes nothing.

### D. My kids asks again, and has "Try again" (Normal)

- **What:** `client/src/pages/MyKids.tsx`:
  - asks for the family again whenever the signed-in account changes (in,
    out, or another account), and clears the old list first;
  - a 401 or 403 shows today's line ("Sign in, then come back…");
  - anything else (no connection, a server fault, an answer it can't
    read) shows a new line with a "Try again" button, the way the Teacher
    page does.
- **Known limit:** on a slow connection, the signed-out first request can
  be refused after the grown-up has signed in, and the site's rule for a
  refusal signs them out on the page. They sign in again. Not changed
  here: that rule guards every page.
- **Names:** "My kids", "Add a kid", "Back to home" and the sign-in line
  stay. New: the line and "Try again".
- **Check:** `client/src/pages/MyKids.test.tsx`; a look at the page.

### E. A name is taken away only when the server says so (Normal)

- **What:** in `client/src/pages/Login.tsx`, a tap on a name takes the
  name off the list only when the server refuses it (a 401). No
  connection, a server fault or "too soon" keep the name and say "try
  again".
- **Older, left as it is unless the owner says:** a kid made private
  while the list is open loses the name on a tap and uses one try; a
  private kid on a forgotten device keeps the name. Both are there today.
- **Check:** `client/src/pages/Login.test.tsx`: the 401 test stays; new
  tests for no connection and a 500.

### F. An edit that opens on old words says so (Normal)

- **What:** in `client/src/pages/Write.tsx`, when an edit opens on words
  left from an earlier try that differ from the saved sentence (decided
  once, as the edit opens; spaces at the ends don't count), a short line
  says so and offers both: "Keep these words" and "Start from my saved
  sentence". Typing never makes the line appear. A new sentence's draft
  works as today.
- **Names:** "Now show it", "Ask Scribbles" and the sentence heading stay.
  New: the line and its two buttons.
- **Check:** `client/src/pages/Write.test.tsx`; the shared-device tests
  stay green; a look at the page.

### G. No two profiles share one id (two pull requests)

- **Why:** `Profile.id` has no index: every signed-in request scans the
  collection, and nothing stops two profiles with one id.
- **G1 (Normal):** `check-contract` gains a row: how many ids are shared
  by more than one profile. A count only; it prints nothing stored. The
  owner runs `npm run check:contract` (staging) and
  `npm run check:contract:production` in `backend/`. No workflow gets the
  database address.
- **G2 (Big), only with zero on both:** a unique index on `id` in
  `backend/models/profile.ts`. The start-up step fills in old roles
  first, and a failed index build is logged, not fatal.
- **If the count isn't zero:** joining or deleting profiles is student
  data: its own Big task, and G2 waits.
- **Before G2 is promoted:** the owner runs the production check again,
  since production gets the index only then.
- **Check:** `backend/tests/profile.test.ts` (index names; a second
  profile with the same id is refused); the sign-up, test-login and
  add-a-kid tests build the index first; after the deploy, the start-up
  log shows no index error.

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

G1 first, so one run of `check-contract` by the owner covers A and G. D, E
and F next (client only, apart from each other). Then A. Then B, then C on
top of it: both change the same update in `kidLogin.ts`. G2 after the
owner's check.

A merge into `staging` tests staging at once, at any hour (the owner's
call of 9 December). The `qa-wolf` label on a pull request still waits
for after 5:30pm PT or a weekend.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A teacher with a name still writes; a grown-up who isn't a teacher still can't, name or not | `grownUpSignUp.test.ts` | |
| A kid's log-out ends only that device's session | `kidLogin.test.ts` "a kid's log-out ends only that device's session" | |
| "Forget me on this computer" still takes this device off and ends its session | `kidLogin.test.ts` | |
| "Sign out on every device" and "New secret" still end every sign-in, and win over a "Yes, it's ours" sent at the same time | `kidLogin.test.ts`, `classes.test.ts` | |
| A grown-up's number still makes a device known, also right after a "Forget me" | `kidLogin.test.ts`, `grownUpNumber.test.ts` | |
| A device knows at most 8 kids; a kid at most 10 devices | `kidLogin.test.ts` | |
| Nothing of a Google student's is kept on a shared device | `Write.test.tsx` "keeps nothing on the device for a Google student" | |
| A kid's unsent words survive a session that runs out; a new sentence's draft works as today | `Write.test.tsx` draft tests | |
| A device the server forgot still loses the name (a kid who isn't private) | `Login.test.tsx` "takes the name away" | |
| The test login still signs QA Wolf in | `testLogin` tests, with the index built; the QA Wolf run after G2's merge | |
| Headings, "Start showing", "Ask Scribbles", "My kids", "Add a kid", kid name buttons | QA Wolf run on staging after each merge | |
| With `classCodes` off, nothing differs from today | the flag tests stay green | |
| Production's flags stay empty | `promote-production.yml` untouched | |

## Tools

| Job | Tool |
|---|---|
| All | defaults |
| Security scan | "scan changes" at low for A, B, C and G2 (`backend/middlewares`, `backend/controllers`, student data), with the owner's words on time and tokens |
| Mockup | one design page for D and F together (2 options each); E changes no screen |

## The owner's choices

1. **Plan OK?**
2. **Scope:** Part 1 now, Part 2 one task at a time after it (proposed).
3. **B, a full device:** a kid's "Yes, it's ours" on a device that already
   knows 8 kids is refused (proposed, simplest). The other way: it may
   push out a kid-made name, never a grown-up-made one.
4. **B and C, a refused "Yes, it's ours":** stays silent, as today
   (proposed), or the kid reads a short line. A line is a screen change,
   so it would join the mockup.
5. **C's trade:** after "Forget me", the kid's other devices can't say
   "Yes, it's ours" until their next sign-in. OK?
6. **E, the two older cases** (a kid made private while the list is open):
   leave them (proposed), or mark the "doesn't know you" answer on the
   server, which makes E Big.
7. **G:** the owner runs the two `check-contract` scripts, on staging and
   on production.
8. **Scans:** yes to four at low (A, B, C, G2)?

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A, round 1 | A fresh agent, the doubt brief, plan against the code | 3 important (B: two more ways a kid's session undid a grown-up's entry; B: the cap needs one update and an answer for a full list; C: a time fails in the same second, so a count). 11 nits, 2 older | Plan rewritten: B and C as above; A keeps today's rule; G split into G1 and G2, the owner runs the scripts; D sorts its answers; F decided at open with two buttons; rows added to the list; G1 first. The two older ones are the owner's choices 4 and 6 |
| A, round 2 | A fresh agent, the three fixes only | All 3 fixed; no row of the list broken: pass. 6 nits, 1 older | Nits taken as build notes in B and C; the goal names "Forget me" |
| B (mockup) | `accessibility-auditor`, the D and F design page | D: 3 important (focus after "Try again"; "Back to home" must stay a link; a white button's edge hid its focus ring). F: 5 important (the notice needs a name and a spoken result; focus goes to the box after a press; both buttons `type="button"`; the focus ring; option 2's notice came after the box). Nits and 1 older | Mockup redrawn: edges as inset shadows, the link, both F options above the box. The rest are build rules for D and F. Its picks: D option 1, F option 1 with the saved sentence shown (now option 2) |
| C, G1 | `code-reviewer`, medium | 1 important (two links to `node_modules` committed by mistake), 3 nits, 1 older | Links taken out in a second commit; nits taken. Round 2 with B's audit |
| C, E | `code-reviewer`, medium | 0 important, 1 nit, 2 older | None needed |
| C, A | `code-reviewer`, high | 0 important, 5 nits, 2 older | 3 nits taken (the seeding's line, a spaces-only name, a title) |
| C, B | `code-reviewer`, high, with 11 probe tests of its own | 0 important, 5 nits, 3 older (yeses at once from one device each add a kid-made entry; a yes with an older cookie beside a grown-up's number; a grown-up's new device drops the oldest whoever made it) | 2 nits taken (two more tests); the older ones are listed in #393 for the owner. G1 round 2: fixed |

| C, C | `code-reviewer`, high, with races and odd tokens of its own | 0 important, 4 nits, 1 older (a session copied before a "Forget me" can still act before it) | 3 nits taken (two more tests, a note that the count is never null); the older one is in #394 for the owner |
| C, D | `code-reviewer`, medium; then round 2, fixes only | Round 1: 1 important (no test held "a first load never moves focus"), 6 nits, 1 older. Round 2: pass, 1 nit | All fixed, the round 2 nit too |
| D's screen | `accessibility-auditor`, the built page, 320 to 1440, reduced motion, 200% zoom | 0 important, 3 nits, 3 older (a small footer link, one tab title for every page, no skip link) | 2 nits taken (focus waits on the heading; an answer doesn't pull focus back). Not checked: a real screen reader's speech |
| C, F | `code-reviewer`, medium | 1 important (kept words that are empty showed the notice), 3 nits, 1 older | All fixed. Round 2 (fixes only): pass, 3 nits; 2 taken, 1 is a choice for the owner in #396 (an emptied box stays empty on the next open) |
| F's screen | `accessibility-auditor`, the built page | 0 important, 4 nits, 3 older (the small logo link, button edges in forced colors, no contrast check for the edge on yellow) | 3 nits taken and the contrast check added. Not checked: a real screen reader's speech |

| C, G2 | `code-reviewer`, high; then round 2, fixes only | Round 1: 1 important (two first test logins at once could still answer 500 with the real databases' index order, and the new test didn't make the race happen), 4 nits, 5 older. Round 2: pass, 2 nits | Fixed: the test login tries once more, with tests; the contract check no longer builds indexes. The older ones are in #397 for the owner |
| Scans | Claude Security, "scan changes" at low, on the owner's words ("I understand they take a while and use a lot of tokens") | A, B, C and G2: 0 findings each, verified | Results are in #392, #393, #394 and #397 |

## Where it stands (9 December)

- Merged into `staging` on the owner's asks: #390 (G1), #391 (E), #395
  (D), #396 (F), #392 (A), #393 (B), #394 (C). Nothing promoted to
  production.
- The owner's two `check-contract` runs (after #390): "Ids held by more
  than one profile: 0" and everything fits, on both databases.
- Ready, waiting for a merge ask: #397 (G2). Before it is promoted, the
  owner runs `npm run check:contract:production` once more.
- Part 1 ends with #397. Part 2 (tasks 17, 18, 20, 10, 19) is next, one
  task at a time, each with its own plan, audits and OK.

## The owner's OKs

9 December 2026, in the chat ("Plan OK; yes to all the proposed choices"):

- Plan: OK.
- Scope: Part 1 now; Part 2 after it, one task at a time.
- B, a full device: a kid's "Yes, it's ours" is refused.
- A refused "Yes, it's ours" stays silent, as today.
- C's trade: OK.
- E's two older cases: left as they are.
- G: the owner runs the two `check-contract` scripts after G1 merges and
  gives the count only.
- Scans: yes to four at low (A, B, C, G2). The scan tool still wants the
  owner's own words on time and tokens, or its Yes/No, when they start.

9 December 2026, later in the chat ("D option 1, F option 2; yes to both
wording choices"):

- Mockup: D option 1 (a line, "Try again", "Back to home"); F option 2 (the
  line above the box, with the saved sentence shown, and two buttons).
- D's line: "We couldn't get your family. Try again in a bit." (read from
  "yes" as the new words the audit offered; one string to flip if not).
- F: the first key press counts as "Keep these words".
