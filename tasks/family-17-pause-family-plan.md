# Plan: the owner can pause a family (family plan, task 17)

Part 2 of `tasks/phase4-family-before-production-plan.md`, first task. The
work path is `.claude/playbook.md`. Spec: `spec/SPEC-family-sign-up.md`,
"Pause a family (the owner)". Everything here is behind the `classCodes`
flag, like the rest of family sign-up.

## Size

Big: it changes `backend/controllers` and `backend/middlewares`, ends
kids' sign-ins, hides student work from the Teacher page, and changes
three screens.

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

Three pull requests, each into `staging`, in this order.

### 17a. The pause itself, and every door honors it (server)

- **Two new routes for the Teacher page**, JSON only, own site only, rate
  limited like the reviewer switch: pause a family, unpause a family.
  Who may use them is choice 1 below.
- **Pausing**, in this order: mark the family paused; end its number;
  for every kid in it, empty the list of devices that know them and end
  every session (the same two steps "Sign out on every device" does for
  one kid). Marking first means a sign-in that slips between the steps
  still ends.
- **Unpausing** only clears the mark. Devices stay forgotten, so kids
  come back with a badge or a number, as the spec says.
- **Every way in says why**, with one new answer (status 403, the spec's
  words), never 401, so the page doesn't take a name off the list:
  - the slip: when the family code names a paused family, the answer is
    the paused line, before any name is listed or any words are checked;
  - a tap: the paused line;
  - "Who's writing?": a paused family's kids stay on the list, marked
    paused, read from the device's own cookie (their keys are gone, so
    nothing else could keep them there);
  - a number with a family code that names a paused family: the paused
    line. With no code it stays the one answer it gives today.
- **No writing while paused**: the `writer` middleware refuses a kid
  whose family is paused, so even a session that slipped past can't add
  or change a sentence. (One more database read for a kid's write.)
- **The grown-up**: add a kid and "New secret" answer 409 with a plain
  line, as "Get a number" does today. `/Family` answers carry `paused`.
- No file under `backend/reviewer/` or `backend/tagger/` changes.

### 17b. The Teacher page (server and client)

- The queue and both counts leave out sentences whose author's family is
  paused. The sentences are not touched.
- Each waiting sentence from a family's kid carries a short family tag
  (choice 2) and the family's id, for teachers only. A Google student's
  sentence has none.
- On the card: the tag, and "Pause this family", with a confirm step
  that says what pausing does.
- A short "Paused families" list on the page, each with "Unpause", since
  a paused family has no card left to unpause from.
- Recent decisions stay as they are.

### 17c. What kids and the grown-up see (client)

- "Who's writing?", the slip and the number show the paused line. A
  paused kid's name stays, and can't be tapped into.
- My kids: a notice that writing is paused for the family; "Add a kid",
  "New secret" and "Get a number" are not offered, and say why if
  pressed anyway. The double period on a refused number is fixed.
- A kid who is writing when the pause lands sees today's "Ask your
  grown-up to get you back in. Your words are safe here." and their
  words stay in the box on the device, as with any ended session.

A mockup comes first for the three screens (the card's tag and confirm,
the paused list, My kids' notice, the kid's line), with its own audit and
the owner's pick.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A sentence of a paused family is byte for byte the same after pause and unpause | `admin.test.ts`: read it before, pause, unpause, compare | |
| Families that aren't paused: every way in, the queue and the counts work as today | the whole backend suite; `kidLogin.test.ts`, `grownUpNumber.test.ts`, `admin.test.ts`, `reviewCount.test.ts` unchanged tests | |
| Google students and their sentences (no family) are never hidden | `admin.test.ts`, a new test with both kinds in the queue | |
| A test teacher sees only test sentences; a real one never sees them | `admin.test.ts`, unchanged tests | |
| One answer for a wrong number, no number, no family (nothing about which) | `grownUpNumber.test.ts`, unchanged but for the paused case | |
| A tap that fails for any other reason still takes the name off the list | `Login.test.tsx`, unchanged | |
| "Sign out on every device" and "New secret" for one kid | `classes.test.ts`, unchanged | |
| The gallery, likes, Scribbles and the tagger read what they read today | no file of theirs changes; their tests unchanged | |
| No answer a kid or a parent can get holds another family's tag or id | contract tests: the tag is only in `/Admin` answers | |
| Names QA Wolf uses on the Teacher page ("Needs your eyes", "Approve: …", "Try again: …", "Pause Scribbles") | unchanged; new names listed in the pull request | |
| With `classCodes` off, nothing new shows and the new routes answer 404 | tests with the flag off | |

## Choices for the owner

1. **Who may pause.** Proposed: the site's owner only, for real families
   (the same check as "Owner settings"); and the test teacher, for test
   families only, so staging and QA Wolf can try it. Other teachers see
   the tag but no button.
2. **The family tag.** There are no family names. Proposed: "Family" and
   four letters made from the family's id (never its code, which lets
   kids in), the same for all of that family's kids, such as
   "Family QX7M".
3. **A number with no code** (a device that knows the family) keeps the
   one plain answer when paused, so a number never tells a stranger
   anything. The kid still reads the paused line on "Who's writing?".
   Proposed: yes.
4. **The gallery.** A paused family's approved sentences stay in the
   gallery, as the spec only names waiting ones. Proposed: yes; hiding
   them would be its own task.
5. **Scribbles and a paused family's waiting sentences.** The spec lets
   Scribbles still read the few that were waiting. If Scribbles is set to
   decide by itself, one of them could be approved into the gallery while
   paused. Proposed: leave as the spec says, and say so on the confirm
   step; stopping it would mean changing `backend/reviewer`, which the
   family plan rules out for this task.
6. **"New code" while paused.** The spec names add a kid, new secret and
   numbers. Proposed: "New code" stays allowed (it lets nobody in while
   paused).
7. **Scans.** 17a and 17b change `backend/controllers` and
   `backend/middlewares`: one "scan changes" at low each, with the
   owner's words on time and tokens when they start.

## Tools

Defaults from `.claude/playbook.md`.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- Mockup:
