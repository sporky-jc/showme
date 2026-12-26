# Plan: a Google student's half-written words come back

## Size

Big, because it keeps student writing in the browser, and school computers are
shared. Client only: no server, login or reviewer change.

## Goal

A student who signs in with Google types part of a sentence, leaves the Write
page and comes back in the same tab: the words are still there.

Today they are lost, with nothing said (tried on `bec41b5` with a throwaway test):

| What Mia does | Family kid | Google student |
|---|---|---|
| Goes to another site, presses Back, answers "I'm Mia" | words come back | **lost** |
| Presses "Back home" (or any link here), then opens Write again | words come back | **lost** |
| Reloads the page | words come back | **lost** |

Kids got this in #346. Google students were left out on purpose
(`tasks/scribbles-review-fixes-plan.md`): "they'd be kept on a shared
computer: the owner's call". This plan asks for that call.

How we'll know it worked after merge: on staging, as a test student, type half
a sentence, press "Back home", open Write: the words are there. Log out, sign
in again: the box is empty.

## What changes

- `client/src/drafts.ts` (new, small): `draftKey`, `readDraft`, `keepDraft`
  move here from `pages/Write.tsx`, and `forgetDrafts` from
  `components/NavbarComp.tsx`, so what is kept and what is forgotten sit
  together. Kids' keys and rules stay as they are, but for the next line.
- For an edit, a kept box that is blank counts as nothing kept: the saved
  sentence shows. (Today a kid who empties an edit, leaves and comes back
  finds an empty box and no note. One fix for both.)
- Anyone else who can write gets a box of their own kind:
  `showme.tab-draft:<id>:<sentence>`, **only** in `sessionStorage` (this tab),
  never `localStorage`. Only that person, signed in, is shown it.
- It goes when:
  - the sentence is saved (as for kids);
  - "Log out" or "I'm not Mia" is pressed and works (`logoutUser`: a yes from
    the server, or a 401; whose words is read before asking; only their own;
    not for a kid, whose rule stays);
  - somebody else is let in in that tab (`letIn` in `gate.ts`: a sign-in here,
    or "I'm Ben"), or the page turns out to be a teacher's or a grown-up's
    (they are never asked): every other person's tab words go. Not on just
    any change of user: an answer in the background that names Ben mustn't
    cost Mia her words before anyone has said "I'm Ben";
  - the tab is closed (the browser does this).
- It does **not** go when the hour runs out (a 401): signing back in as the
  same student brings the words back.
- An edit opened on such words shows the note kids already see: "The box has
  words you didn't send last time.", with its two buttons. No new words or
  looks, so no mockup.
- `pages/Privacy.tsx`, "On your device": the line "Words your kid typed and
  hasn't sent yet." gets: "For a student who signs in with Google, they are
  kept for that tab, not for good. They go when they are sent, or when the
  student presses Log out in that tab. If the hour runs out first, they stay
  until someone else signs in there. Closing the tab clears them too, unless
  the browser opens it again."
- Tests first: the three rows above for a Google student (new sentence and
  edit), never in `localStorage`, gone after a save, a log out, "I'm not Mia"
  and someone else let in, back after a 401 and the same student's sign-in,
  not shown to another student, a browser that blocks storage, an emptied
  edit.
- Three tests say today's rule and change on purpose: `WriteSignIn.test.tsx`
  (two: nothing in `sessionStorage` after a refused save) and
  `Write.test.tsx` ("keeps nothing on the device for a Google student"). They
  become: never in `localStorage`, and gone after Log out or once someone else
  is let in. `Write.test.tsx` also empties `sessionStorage` before each test.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| "Are you Mia?" still asks after Back, and none of her words are on the page before "I'm Mia" | `AreYou.test.tsx`; a new test with kept words | Yes: new `AreYou.test.tsx` test; a real browser (Back with a fresh load; the kept page only in tests) |
| Another student never sees them | a new test; `WriteSignIn.test.tsx` | Yes: tests for a sign-in, "I'm Ben" and a fresh page as another student |
| Kids' words: same keys, same places, kept through "Let someone else write", gone after "Forget me" | the kids' tests in `Write.test.tsx` and `NavbarComp.test.tsx`, unchanged | Yes: no kid test edited; the kids' keys are the same |
| A refused save (hour up, or someone else signed in) keeps the words in the box and sends them after signing in | `WriteSignIn.test.tsx`, unchanged but for the two lines above | Yes: only the two planned lines changed |
| Words that may tell of harm get the calm page when they come back | a new test (the kid's one, for a Google student) | Yes: new test |
| A failed log out keeps the words | a new test | Yes: new test |
| Names QA Wolf uses (headings, buttons, labels) | the diff; QA Wolf on the PR | Diff: yes. QA Wolf: on the PR |
| A browser that blocks storage still lets you write and send | a new test | Yes: new tests (write, send, log out) |

## Tools

Defaults. Security: the `security-auditor` agent (not a CLAUDE.md scan path).

## Choices for the owner

1. **Keep a Google student's unsent words?**
   - **A, in the tab** (`sessionStorage`; recommended): survives Back, links
     and a reload. The cost: if Mia walks away without logging out, anyone at
     that computer who opens Show ME in that tab can read her unsent words
     while she is still signed in (up to an hour), after tapping "I'm Mia" if
     they are asked. Unsent words can be private ones. The same person can
     already read all her sent sentences that way. After the hour only
     somebody who knows the browser's developer tools could find them, until
     the tab is closed or someone else signs in there. (If Write was left
     open, they are on the screen, as today.)
   - **B, in the page's memory**: nothing is written in the browser. It fixes
     links, but a reload loses the words, and so does Back whenever the
     browser loads the page again, which is often. While the page is open the
     cost is the same as A's.
   - **C, leave it**: her words go as soon as she leaves Write.
2. **Log out clears them?** Recommended yes: it's how a student says "I'm done
   here". "I'm not Mia" logs her out, so it clears them too, even when
   somebody else presses it.

## Accepted

- "Reopen closed tab" can bring the tab's words back, behind "Are you Mia?".
  The same is true of kids' words today.
- Logging out in one tab doesn't clear words in another tab still open, and
  a duplicated tab has its own copy.
- Mia's hour ends and a teacher or a grown-up signs in in another tab: once
  the server names them to Mia's tab, her kept words go. (Only on the
  server's answer, never on who the browser remembered. It gets a test.)
- If Ben signed in in another tab under a minute ago and Mia's tab loads
  again, Ben is let in unasked, as today, and her words go.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (high) | 0 / 5 / 0 | All taken: a teacher found by "Delete my account"; tests for "I'm not Ben" and a log out with storage blocked; the family spec; this file |
| 1 | Security | 0 / 2 / 0 | Both taken: the Privacy line says what happens when the hour runs out; the same teacher case |
| 2 | A (fixes) | 0 / 2 / 0 | All 9 fixed. Both nits taken: the teacher case under Accepted, with a test; Write left open |
| 1 | A | 4 / 4 / 1 | All taken: the true cost in choice 1; an emptied edit shows the saved sentence (kids too, the older one); the three tests that change on purpose; a Privacy line that is true with two tabs; teachers and grown-ups; B's cost; "I'm not Mia"; a 401 on Log out |

## The owner's OKs

- Plan: OK in chat, Dec 25, 2026 PT: choice A ("keep the words in the tab"), and Log out clears them
