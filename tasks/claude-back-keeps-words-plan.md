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
  together. Kids' keys and rules stay exactly as they are.
- Anyone else who can write gets a box of their own kind:
  `showme.tab-draft:<id>:<sentence>`, **only** in `sessionStorage` (this tab),
  never `localStorage`. Only that person, signed in, is shown it.
- It goes when:
  - the sentence is saved (as for kids);
  - they log out, or press "I'm not Mia" (`logoutUser`, once the server has
    said yes, only their own; not for a kid, whose rule stays);
  - somebody else is let in in that tab (`letIn` in `gate.ts`: a sign-in here,
    or "I'm Ben"): every other person's tab words go;
  - the tab is closed (the browser does this).
- It does **not** go when the hour runs out (a 401): signing back in as the
  same student brings the words back.
- An edit opened on such words shows the note kids already see: "The box has
  words you didn't send last time.", with its two buttons. No new words or
  looks, so no mockup.
- `pages/Privacy.tsx`, "On your device": the line "Words your kid typed and
  hasn't sent yet." gets: "For a student who signs in with Google, they stay
  only in that tab. They go when they are sent, when the student logs out, or
  when the tab is closed."
- Tests first: the three rows above for a Google student (new sentence and
  edit), never in `localStorage`, gone after a save, a log out, "I'm not Mia"
  and someone else let in, back after a 401 and the same student's sign-in,
  not shown to another student, a browser that blocks storage.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| "Are you Mia?" still asks after Back, and none of her words are on the page before "I'm Mia" | `AreYou.test.tsx`; a new test with kept words | |
| Another student never sees them | a new test; `WriteSignIn.test.tsx` | |
| Kids' words: same keys, same places, kept through "Let someone else write", gone after "Forget me" | `Write.test.tsx`, `NavbarComp.test.tsx`, unchanged | |
| A refused save (hour up, or someone else signed in) keeps the words in the box and sends them after signing in | `WriteSignIn.test.tsx`, unchanged | |
| Words that may tell of harm get the calm page when they come back | a new test (the kid's one, for a Google student) | |
| A failed log out keeps the words | a new test | |
| Names QA Wolf uses (headings, buttons, labels) | the diff; QA Wolf on the PR | |
| A browser that blocks storage still lets you write and send | a new test | |

## Tools

Defaults. Security: the `security-auditor` agent (not a CLAUDE.md scan path).

## Choices for the owner

1. **Where to keep the words.** Recommended **A**: in the tab
   (`sessionStorage`), as kids' words are on a school computer. Survives Back,
   links and a reload. Cost: if Mia walks away without logging out, her unsent
   words sit in that open tab. The site shows them only to her, but somebody
   who knows the browser's developer tools could find them until the tab is
   closed or someone else signs in there. **B**: only in the page's memory.
   Nothing is written in the browser, but a reload still loses them.
2. **Log out clears them.** Recommended yes: it's how a student says "I'm done
   here" on a shared computer.

## Accepted

- "Reopen closed tab" can bring the tab's words back, behind "Are you Mia?".
  The same is true of kids' words today.
- Logging out in one tab doesn't clear words in another tab still open.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan: waiting
