# Plan: the owner can pause a family (family plan, task 17)

Part 2 of `tasks/phase4-family-before-production-plan.md`, first task. The
work path is `.claude/playbook.md`. Spec: `spec/SPEC-family-sign-up.md`,
"Pause a family (the owner)". Everything here is behind the `classCodes`
flag, like the rest of family sign-up.

## Size

Big: it changes `backend/controllers` and `backend/middlewares`, ends
kids' sign-ins, hides student work from the Teacher page, and changes
three screens. Five small pull requests.

## Goal

The owner can pause one family from the Teacher page, and unpause it.
While a family is paused:

- none of its kids is signed in anywhere, and none can get in or write;
- every way in tells the kid: "Writing is paused for now. Ask your
  grown-up.";
- its waiting sentences are off the Teacher page and its counts, and not
  changed in any way;
- its grown-up can't add kids, renew secrets or get numbers, and My kids
  says why.

Unpausing brings the waiting sentences back as they were. Kids then get
in again with a badge or a number.

How we'll know it worked after merge: on staging, with the test teacher
and a test family: pause, see the sentence leave the page and the count
drop, see the kid's three ways in say why, unpause, see the sentence back
unchanged. Later a QA Wolf flow can do the same (outside quiet hours).

## What is there today (checked on `staging`, 9 December)

- `Class.paused` exists (default false). Nothing sets it.
- A tap and a number already refuse a paused family, but with the same
  words as any other failure. "Who's writing?" leaves its kids out.
- The slip (`/auth/class`, `/auth/kid`) does not look at it: a paused
  family's kid with the right words gets in.
- Only "Get a number" refuses the grown-up. Add a kid and "New secret"
  don't.
- The Teacher page's queue and counts have no family in them: a waiting
  sentence carries only the author's name.
- Nothing ends sign-ins for a whole family; "Sign out on every device"
  and "New secret" do it for one kid.

## What changes

Five small pull requests, each into `staging`, in this order. Pausing
only becomes possible in the third, when every door already honors it.

### 17a. Every door honors a paused family (server; nothing sets it yet)

- **One rule for every door:** the paused check comes after the kid's
  profile is read, so a pause that lands in the middle of a sign-in still
  stops it. The slip checks again after it reads the kid; the number
  checks again after it reads the kids, before any device is remembered
  or any session starts. (A tap already reads in that order.)
- **Every way in says why**, with one new answer (status 403, the spec's
  words: "Writing is paused for now. Ask your grown-up."), never 401, so
  the page doesn't take a name off the list:
  - the slip: when the family code names a paused family, the paused
    line, before any name is listed or any words are checked;
  - a tap: the paused line, but only for a kid this device's own cookie
    names; a bare id gets the plain 401 as today;
  - "Who's writing?": a paused family's kid stays on the list, marked
    paused, only where the device's key is still on that kid's list (so a
    device the grown-up signed out on purpose stays forgotten, and learns
    nothing). Paused names don't count when the page works out whether a
    device belongs to one family;
  - a number with a family code that names a paused family: the paused
    line. With no code it keeps the one answer it gives today;
  - "Yes, it's ours" (`POST /auth/device`) is refused for a paused
    family's kid.
- **No writing while paused:** the `writer` middleware refuses a kid
  whose family is paused (one more database read for a kid's write).
- **The grown-up:** add a kid and "New secret" answer 409, as "Get a
  number" does today; add a kid refuses before a place is taken, so the
  count of kids never drifts. A number is only saved if the family still
  isn't paused at that instant. Their lines, each without a period at the
  end until 17e fixes the page's double period:
  - "Writing is paused for now, so you can't add a kid"
  - "Writing is paused for now, so there are no new secrets"
  - "Writing is paused for now, so there are no numbers"
- Rename, "Keep private", "Show secret", print, "New code" and "Sign out
  on every device" still work while paused.
- `/Family` answers carry `paused`.
- **The test login's `fresh`** clears the pause on the test family, so a
  try that stops halfway never breaks the next QA Wolf run.
- Comments that say nothing reads `paused` are put right.

### 17b. The Teacher page leaves a paused family out (server)

- The queue, both counts (waiting and "Check in"), and the queues that
  come back after a decision or an undo all leave out sentences whose
  author's family is paused. One filter, in `backend/controllers/routes.ts`.
  The sentences are not touched.
- **A teacher can't decide a paused family's sentence:** approve and
  "Try again" answer 409 with the page's own "this changed, here is the
  new list" answer, so a card loaded before the pause can't put a
  sentence in the gallery or send it back.
- **Undo** on a decision about a paused family's sentence is refused the
  same way: the decision stands until the family is unpaused.
- Each waiting sentence from a family's kid carries a short family tag
  (choice 2), for teachers only. Recent decisions never carry it. A
  Google student's sentence has none.

### 17c. Pause and unpause (server)

- **Two routes for the Teacher page**, JSON only, own site only, rate
  limited like the reviewer switch.
  - Pause takes a waiting sentence's id; the server finds the family. No
    family id goes to a teacher who can't pause.
  - Unpause takes a family id from the paused list.
- **Who may** (choice 1), checked by the server on every call:
  - the test teacher: only a family whose grown-up is a test account;
  - otherwise: only the site's owner, and only a family that isn't a
    test one;
  - anyone else: 403. An unknown id: 404.
- **Pausing**, safe to run twice (a second run does every step again):
  mark the family paused; end its number; then, one update for each kid,
  set every device entry's date to the past and end every session
  together. Nothing is deleted from a kid's device list.
- **Unpausing** only clears the mark. The device entries stay run out, so
  kids come back with a badge or a number, as the spec says. An unpause
  that races a pause ends unpaused with the kids signed out: fine.
- **A "Paused families" list**, filtered by the same who-may rule: for
  each, the tag, the kids' picked names, how many sentences are hidden
  and how many of those are "Check in" (choice 8).
- Both routes answer the new queue and the paused list, and the queue
  answer says whether this teacher may pause, so the page and the count
  in the menu are right at once.

### 17d. The Teacher page (client)

- On a card: the tag, and a button named with it ("Pause Family QX7M"),
  only for a teacher who may pause. A confirm step says what pausing
  does, and how many of the family's sentences will be hidden, with how
  many are "Check in".
- The "Paused families" list, each with "Unpause Family QX7M".
- A card that was decided or paused elsewhere goes, with the page's
  usual "this changed" line.

### 17e. What kids and the grown-up see (client)

- "Who's writing?", the slip and the number show the paused line. A
  paused kid's name stays and can't be tapped into.
- A kid whose session ran out during a pause is told to ask their
  grown-up, not asked for secret words.
- My kids: a notice, "Writing is paused for now. The site's owner paused
  your family."; "Add a kid", "New secret" and "Get a number" are not
  offered. The double period on a refused press is fixed.
- A kid who is writing when the pause lands sees today's "Ask your
  grown-up to get you back in. Your words are safe here.", and their
  words stay in the box on the device, as with any ended session.

A mockup comes before 17d and 17e (the card's tag and confirm, the paused
list, My kids' notice, the kid's line), with its own audit and the
owner's pick. 17a to 17c need none.

## Build notes (from the plan audit, round 2)

1. One rule for the list and the tap: a paused kid is listed, and a tap
   gets the paused line, only where this device's entry on the kid's list
   carries the pause's date (note 2). Otherwise the plain 401.
2. Pausing sets each device entry that still lasts to one fixed old
   date. An entry that had run out by itself keeps its own date, so its
   device shows no name. A second pause changes nothing.
3. The number's clean-up of run-out entries is tied to the kid's version
   too, so it can't empty a list just after a pause.
4. Unpause runs the kids' step first, then clears the mark, so a pause
   that failed halfway can't leave a device that taps in.
5. Approve and "Try again": the paused check is the last read before the
   write. The "byte for byte" row is for presses after the pause is done;
   one that lands in the same instant may win.
6. A refused undo has its own line: "This family is paused. Unpause it to
   take this back".
7. "May pause" sits on each waiting sentence, beside the tag; the queue
   stays a list. Pausing by a sentence with no family answers 404.
8. The kids' and My kids' screens merge before the Teacher page's
   button (the order below is 17a, 17b, 17c, then 17e, then 17d).
9. Lines the server sends for a 409 never end in a period (the page adds
   it). The tag is "four letters or digits".

## Build notes for the screens (from Audit B)

10. Button names one of a kind: each card's opener keeps its words and
    gets a longer `aria-label` ("Pause Family QX7M: Brave Otter's
    sentence"); only one confirm open at a time; "Unpause" buttons carry
    the kids' names in their `aria-label`. New names go in the pull
    request.
11. The confirm is a `role="group"` with a name, as My kids' `Ask` is;
    the focused button is described by the warning lines, so they are
    heard. Focus: into the group on open; back to the opener on cancel;
    after a pause, to the card now in that place or the heading; one line
    in the page's hidden status ("Paused Family QX7M. 3 sentences are
    hidden.").
12. "Paused families" behind a button has `aria-expanded`, and the list
    comes right after it. Rows are a list. After an unpause, focus goes
    to the next row or back to the button.
13. The slip and the number: the paused answer must not mark the code
    wrong (`aria-invalid`). The page has to tell the paused answer from
    the others, so the paused line moves into the contract (a small
    server change in 17e's pull request).
14. "Who's writing?": the paused line goes in a status box that is in
    the page from the start, right after the heading. My kids' notice is
    plain content after the `<h1>`, with no role.
15. Counts are written for none and one too. Three or more names: "A, B
    and C".
16. White on the dark red fill gets a row in `contrast.test.ts`, or the
    confirm uses the coral button with ink text.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A sentence of a paused family is byte for byte the same after pause and unpause, whatever a teacher presses meanwhile | `admin.test.ts`: read it, pause, try approve, "Try again" and undo, unpause, compare | |
| Families that aren't paused: every way in, the queue and the counts work as today | the whole backend suite; `kidLogin.test.ts`, `grownUpNumber.test.ts`, `admin.test.ts`, `reviewCount.test.ts` unchanged tests | |
| Google students and their sentences (no family) are never hidden | `admin.test.ts`, a new test with both kinds in the queue | |
| A test teacher sees only test sentences; a real one never sees them | `admin.test.ts`, unchanged tests | |
| One answer for a wrong number, no number, no family (nothing about which) | `grownUpNumber.test.ts`, unchanged but for the paused case with a code | |
| A tap that fails for any other reason still takes the name off the list | `Login.test.tsx`, unchanged | |
| "Sign out on every device" and "New secret" for one kid; a device signed out on purpose stays forgotten and shows no name while paused | `classes.test.ts` unchanged; `kidLogin.test.ts`, a new test | |
| After unpause, no device gets a kid in by a tap until a badge or a number is used | `kidLogin.test.ts`, a new test | |
| A pause in the middle of a slip, a number or a "Yes, it's ours" leaves nobody signed in and no device remembered | `kidLogin.test.ts`, `grownUpNumber.test.ts`: the pause placed between the reads | |
| Rename, "Keep private", "Show secret", "New code" and "Sign out on every device" work while paused | `classes.test.ts`, new tests | |
| A refused "Add a kid" leaves the count of kids as it was | `classes.test.ts` | |
| A kid's log-out still ends only that device's session | `kidLogin.test.ts`, unchanged | |
| The test login's `fresh` leaves the test family unpaused | `testlogin.test.ts` | |
| The gallery, likes, Scribbles and the tagger read what they read today | no file of theirs changes; their tests unchanged | |
| No answer a kid or a parent can get holds a family tag; recent decisions hold none; a teacher who can't pause gets no family id | contract tests | |
| Names QA Wolf uses on the Teacher page ("Needs your eyes", "Approve: …", "Try again: …", "Pause Scribbles") | unchanged; new names listed in the pull request, each with the tag in it so "Pause Scribbles" stays one of a kind | |
| With `classCodes` off, nothing new shows and the new routes answer 404 | tests with the flag off | |

## Choices for the owner

1. **Who may pause.** Proposed: the site's owner only, for real families
   (the same check as "Owner settings"); and the test teacher, for test
   families only, so staging and QA Wolf can try it. Other teachers see
   the tag but no button.
2. **The family tag.** There are no family names. Proposed: "Family" and
   four letters worked out from the family's id (scrambled, so it gives
   away neither the id nor the code, and from letters that can't spell a
   word or be mixed up), such as "Family QX7M". Two families can share a
   tag by chance, so the confirm step and the paused list also show the
   kids' picked names.
3. **A number with no code** (a device that knows the family) keeps the
   one plain answer when paused, so a number never tells a stranger
   anything. The kid still reads the paused line on "Who's writing?".
   Proposed: yes.
4. **The gallery.** A paused family's approved sentences stay in the
   gallery, as the spec only names waiting ones. Proposed: yes; hiding
   them would be its own task.
5. **Scribbles.** He only suggests today; nothing but a teacher can
   approve. His notes for hidden sentences are still made, and show after
   unpause. If he is ever let decide by himself, that work must skip
   paused families. Proposed: nothing to do now.
6. **"New code" while paused.** The spec names add a kid, new secret and
   numbers. Proposed: "New code" stays allowed (it lets nobody in while
   paused).
7. **Scans.** 17a, 17b and 17c change `backend/controllers` or
   `backend/middlewares`: one "scan changes" at low each, with the
   owner's words on time and tokens when they start.
8. **"Check in" sentences.** Pausing also hides a worrying sentence's
   card and drops that count. The spec allows it, but it is about kids'
   safety. Proposed: allow it, and have the confirm step and the paused
   list say how many sentences are hidden and how many are "Check in",
   so the owner never hides one without seeing it.
9. **Reaching the parent.** The spec keeps a parent's email so the owner
   can reach a paused family. Nothing shows it to the owner yet.
   Proposed: not in this task; the owner finds it in the database for
   now, and showing it on the paused list (owner only) is a later small
   task.
10. **Undo while paused.** Proposed: refused; the decision stands until
    the family is unpaused.

## Where it stands (9 December 2026)

| Step | Pull request | State |
|---|---|---|
| 17a every door | #398, merged | Built. Audit C passed (round 2). Security scan: 0 findings. Merged into `staging` on 9 December 2026, on the owner's ask |
| 17b Teacher page, server | #399, merged | Built. Audit C passed. Security scan: 0 findings. Merged into `staging` on 9 December 2026, on the owner's ask |
| 17c pause and unpause | #400, merged | Built on top of 17a and 17b (its diff shows theirs until they merge). Audit C passed (round 2). Security scan: 0 findings. Merged into `staging` on 9 December 2026, on the owner's ask. Unpause takes the pause's dated device entries off (the plan said they stay): same for a family, and a later pause shows no name on a long-unused device |
| 17e kids' and My kids' screens | #401, merged | Built on 17c, with the owner's pick ("Who's writing?" B). Audit C and the accessibility audit passed; their findings fixed. Security scan: 0 findings. Merged into `staging` on 9 December 2026, on the owner's ask |
| 17d Teacher page | #402, merged | Built on 17e, with the owner's picks (card A, paused families B). Audit C passed (round 2); the accessibility audit's findings fixed. Security scan: 0 findings. Merged into `staging` on 9 December 2026, on the owner's ask. The queue answer now carries the kids' picked names for a teacher who may pause (the confirm needs them) |

The 17a tests for the test login's `fresh` are in `classes.test.ts`, and
17b's tests are in `pausedQueue.test.ts` (the table below names other
files).

## Tools

| Job | Tool |
|---|---|
| Plan | this file |
| Audit A: the plan | a fresh agent given the `doubt-driven-development` brief |
| Mockup | a design page (the Design artifact type) |
| Audit B, and the built screens | `accessibility-auditor` agent |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-reviewer`, a fresh agent, high |
| Security | `claude-security` "scan changes", low, for 17a, 17b and 17c |
| Check a screen | a screenshot at 320 to 1440 wide; QA Wolf outside quiet hours |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A, round 1 | A fresh agent, the doubt brief, plan against the code on `staging` | 6 important: a pause in the middle of a slip or a number left a kid signed in; a teacher could still approve a paused family's sentence; keeping names from the cookie alone undid "Sign out on every device"; the test login's `fresh` didn't clear a pause; the Scribbles warning was untrue (he only suggests); the routes' checks weren't written and the family id went to every teacher. 15 nits, 3 older | Plan rewritten: the paused check after the kid is read on every door; decisions and undo refused while paused; pausing runs device entries out, deletes none; `fresh` clears the pause; choice 5 put right; who-may rules written, pause by sentence id; five pull requests so pausing is never possible half-built; rows added to the list; choices 8 to 10 added |
| A, round 2 | A fresh agent, the six fixes only | All 6 fixed; no row of the list or the spec broken: pass. 9 nits | All 9 taken as build notes above |
| C, 17a, round 1 | `code-reviewer`, fresh, high, on #398 | 1 important: a number with no code could answer the paused line when a pause landed as the device's family was worked out. 8 nits. 18 changes to the code each failed a test | Fixed with a test. Nits fixed: a device's old key only comes off at the version read; a test for a whole pause landing during "Yes, it's ours"; comments. For 17c: the unpause's kids' step can take off entries left at the pause's date |
| C, 17a, round 2 | A fresh agent, the fixes only | Pass. 1 nit (a kid not added by a number for several kids keeps an old entry no device holds the key to; harmless) | Left as it is |
| C, 17b | `code-reviewer`, fresh, high, on #399 | Pass, no important. 6 nits, 3 older (a waiting sentence whose writer's profile is gone fails the Teacher page's list; the practice database's clean-up deletes old waiting sentences; two older 409 lines end in a period) | Nits fixed: one rule for "a family's kid" (a kid with a family) in the hide, the refusal and the tag, with a test; the undo's line moved to the contract; a test renamed. 17d must show the server's line on a refused undo |
| C, 17c, round 1 | `security-auditor`, fresh, high, on #400 | 1 important: a kid made before the device list existed (no list, or an empty field) made the pause, then the unpause, fail and stick. 9 nits, mostly tests that didn't guard a rule. 35 changes to the code: 19 failed a test | Fixed with tests: the list is made empty first. Tests added for who may (a label on a sentence, other test accounts), the order of the steps, the unpause's guards, the limit. Left: the log line doesn't name the family; two unpauses at once; the list's reads per family |
| C, 17c, round 2 | A fresh agent, the fixes only | Pass. 4 nits (a flag-off test that guarded nothing; one more odd list shape; a test's name; a kid whose version isn't a number would stick a pause, which no code can write) | The three test nits fixed; the last left |
| C, 17e | `code-reviewer`, fresh, high, on #401 | Pass. 1 worth closing: the write page's "Keep going" box marked a paused answer as wrong words. 9 nits, 2 older | Fixed with a test: the box goes and the page says why. Nits fixed: the keyboard after a tapped name leaves; a private kid's paused answer; clearer My kids words; tests that name the buttons; tidy-ups |
| Accessibility, 17e | `accessibility-auditor`, fresh, the built screens in a browser | Pass. 1 important: focus lost when a tapped name moves to the paused box. 4 nits, 3 older (My kids skips from h1 to h3; the account button points at a menu that isn't there while shut) | Focus goes to "Who's writing?"; a space between the names and the line. The older ones left for their own task |
| C, 17d, round 1 | `code-reviewer`, fresh, high, on #402 | 2 important, both focus: after a saved decision the keyboard could land on "Yes, pause" of the next card; a pause that didn't save sent it to the heading. 9 nits | Fixed with tests: a saved decision closes any open question; a failed pause goes back to its button. Nits fixed: a gone card's question; a 403; the server's count; a color token; test gaps |
| Accessibility, 17d | `accessibility-auditor`, fresh, the built page in a browser | Fail on two "didn't save" paths (the failed pause above; a failed unpause left focus nowhere). 6 nits, 2 older | Fixed with tests. Escape closes the question; turned-off buttons dim. Left: two cards from one kid share button names, and focus while saving (both the page's older pattern) |
| C, 17d, round 2 | A fresh agent, the fixes only | Pass. 4 nits (an old list answer could land after a later pause; a gone card's question after a 500; thin tests) | The first two fixed, with a 403 test |
| B, the mockup | `accessibility-auditor`, fresh, on the design page "Pause a family: mockup" (eight artboards), drawn at full width, 320px and 200% zoom | Contrast, 44px targets, real elements, 320px and zoom all pass. Its picks: Teacher card A, paused list B, "Who's writing?" B. 8 important for the build, nits | Shown on the mockup now: the confirm names the kids and its button says "Yes, pause Family QX7M"; the closed "Paused families" button keeps a line when a "Check in" is hidden; the slip keeps today's label; My kids' notice reworded. The rest are build notes 10 to 16 below |

## The owner's OKs

- Plan: 9 December 2026, in the chat ("Plan OK; yes to all the proposed
  choices"): the plan, and every choice as proposed (who may pause, the
  tag, a number with no code, the gallery, Scribbles, "New code", the
  scans, "Check in" counts on the confirm step, the parent's email later,
  undo refused while paused). The scan tool still wants the owner's own
  words on time and tokens when each scan starts.
- Mockup: 9 December 2026, in the chat ("Mockup picks: A, B, B as the
  audit recommends"): Teacher card A (the tag by the name, the pause
  button on each of the family's cards), paused families B (behind a
  button next to "Recent decisions"), "Who's writing?" B (one box with
  the names and the line).
