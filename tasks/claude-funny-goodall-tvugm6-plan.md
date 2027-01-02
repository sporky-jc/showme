# Plan: the Teacher page never publishes, hides or misstates a sentence

From the whole-app review of Jan 1, 2027. Four small pull requests, in this
order, each from the latest staging.

## Size

PRs 1 to 3: Normal (behavior on the Teacher page, client only). PR 4: Big
(`backend/controllers`, student data). None touches what Scribbles thinks of
a sentence, and none makes him less strict about a worry: PR 1 only adds a
step before one is published.

No mockup: PR 1 asks with the same box "Pause Family" already uses, PR 2 uses
the page's own message and button styles, PR 3 is one line of words.

## Goal

1. **A press decides only the sentence the teacher was looking at.** Today two
   clicks 0.3 s apart on "Approve" publish two children's sentences (run on a
   local copy), and holding Enter approves one after another. And approving a
   "Check in" card asks first.
2. **An open page says when there's more.** Today it can say "All caught up!"
   while a new sentence waits, and pressing "Teacher" changes nothing.
3. **The page never says Scribbles read a sentence he didn't.** Today "Scribbles
   read them first. You decide." shows even where he's off.
4. **One broken record never hides the rest.** Today one sentence with no
   author, or a note with an unknown tip, makes the whole queue, Recent
   decisions or the Gallery answer 500.

How we'll know after merge: staging's commit is the merge, its automatic QA
Wolf run is green, and the review's own scripts, run on the built app, show
each finding gone.

## What changes

(As changed after Audit A.)

- **PR 1** `Admin.tsx`, `HaveALook.tsx`
  - After a saved decision or pause, the keyboard goes to the next card's
    name (`h2`, `tabIndex={-1}`), not its "Approve". The same when the
    sentence changed or is gone. After a plain failed save it still goes back
    to the pressed button. "Have a look" does the same after "Seen".
  - For 0.8 s after the cards may have moved (a decision, a pause, an unpause,
    an undo, a "Seen", a stale answer, the notes' source switched), the
    buttons stay `disabled`, as they are while saving.
  - "Approve" on a card in "Needs you now" asks in the card first. The
    keyboard lands on "Not now", Escape closes it, and "Yes, approve it" is
    off for the same 0.8 s. A stale answer closes it; a plain failure keeps it
    open with the keyboard on "Yes, approve it". One question or tip list at a
    time.
  - A removed kid's sentence gets other words: either choice deletes it.
- **PR 2** `useReviewCount.ts`, `NavbarComp.tsx`, `Admin.tsx`
  - The hook also says which queue its counts were asked for; `NavbarComp`
    hands them to `<Admin counts>`.
  - When the counts for the queue now shown are higher than it, the page says
    "1 more sentence is waiting." (or "to check in on") with "Show the
    latest". The 0.8 s hold starts when it comes or goes, since it moves the
    cards. "All caught up!" doesn't show while there's more. If it's still
    higher straight after a refresh: "1 sentence can't be shown here. Tell the
    site's owner." with no button.
  - One `refresh()` for that button, for pressing "Teacher" on the page (a
    new `location.key`) and for the notes' source: it waits for a save to
    finish, turns the buttons off meanwhile, then holds. If it fails, the
    cards stay and a message says so.
  - Known limit: one decided elsewhere and one new at once shows no notice.
- **PR 3** `AtAGlance.tsx`, `Admin.tsx`: says only what the cards show.
  "Scribbles left notes on these. You decide.", "... on some of these. ...",
  or "Scribbles left no notes on these. You decide."
- **PR 4** `backend/controllers/routes.ts` and a helper
  - Queue, Recent decisions and "Have a look": a row that doesn't fit the
    contract is mended, not left out. No readable author becomes "No name", a
    missing Tell becomes "", an optional field that doesn't fit is dropped. A
    note that doesn't fit is dropped too, unless it says "worrying": then it
    becomes a fresh note (unsure, no tip, only the reasons that fit). Only a
    row that still doesn't fit is left out.
  - The Gallery: a row that doesn't fit is left out.
  - Each is logged as an error with the sentence's id and field names only.
  - `npm run check:contract` still sees the raw data and still reports it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A decision is sent for the card that was pressed, with its id, date and tip | existing tests | |
| "Approve" on a card that isn't a Check in is one press | test | |
| Button names QA Wolf uses: "Approve: …", "Try again: …", "Send back: …", "Needs your eyes", "All caught up!" | existing tests; grep | |
| A failed save keeps the card and the keyboard on its button | existing test | |
| A worry comes first, is counted, and keeps its Check in note | tests; PR 4: a broken note that says worrying | |
| The badge's numbers and timing | its tests in `NavbarComp.test.tsx` | |
| Rows that fit are sent exactly as today; no new field reaches anyone | existing "exactly the contract's fields" tests | |
| No surname or email in the Gallery or logs | tests | |
| Dark ink on coral, 44px, reduced motion, plain words | `wording.test.ts`, `contrast.test.ts`, a look | |

## Tools

Defaults. PR 4: `claude-security` "scan changes" at low (CLAUDE.md's paths).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | the plan | 7 / 4 / 2 | All 7 taken: a fresh note for a broken worry; mend, don't leave out (and a last-resort message, so no endless notice); the hold whenever cards move; one `refresh()` that waits for a save; other words for a removed kid's sentence; "Have a look" too. Nits taken: where the keyboard goes after a failed Yes, tests to change listed (`Admin.test.tsx` 227, 872, 893), "more" not "new", PR 3 speaks of notes, not reading. Older, taken in PR 2: the source switch's refetch. |
| C1 | PR 1's code | 3 / 3 / 1 | All 6 fixed, each with a test but the reopened question: the source switch holds too; a changed "Have a look" card, and a failed save that brings new words, put the keyboard on the name; a question closes with its card or its group; the keyboard isn't taken back once the teacher has moved it. Older, left as is: Recent decisions and Paused families get no hold (a second press there publishes nothing, and can be taken back). |
| C2 | PR 1's fixes | 0 / 1 / 0 | Nit taken in PR 2. Merged as #692. QA Wolf: 16 of 17 passed; the last expected the keyboard on the next Approve, was changed with the owner's OK to expect the next card's name, and then passed. |
| C3 | PR 2's code | 6 / 5 / 0 | All 6 fixed: a linked `node_modules` left out of the commit; a count from before a refresh is forgotten; an older answer never reaches the page; a failed save still says so; a failed refresh offers its button again; a hold that starts by itself gives the keyboard back. Nits taken: the test's mock, one line for both counts, only the words are read out. Left: the recount after each decision with a broken record (PR 4 makes that rare), and "All caught up!" for the moment before the recount. |
| C4 | PR 2's fixes | 1 / 5 / 0 | The important one fixed, with a test and a look in Chromium: the keyboard goes back to a tip too, not only to a button. Nits all taken: the source switch loads a page that never loaded; "Here's the latest. 0 waiting."; a second failure is read out; a slow answer doesn't take the keyboard; a count that fell after a refresh is remembered. |
| C5 | PR 3's code | 1 / 2 / 0 | Fixed, with a test: a card still being read has no note, even when the word check caught a worry. Nit taken: "a note on this one" for one card. Left: the line counts every waiting card, whichever group is chosen. (PR 2 merged as #694; QA Wolf passed 44 of 44.) |
| C6 | PR 4's code, round 1 | 4 / 5 / 2 | The 4 important fixed, with tests. (PR 3 merged as #696; QA Wolf passed 17 of 17.) |
| C7 | PR 4's code, round 2 | 1 / 2 / 0 | Fixed, with tests: a child's edit could drop a worry if one of Scribbles' saved answers was broken. Now a broken answer counts as a worry. Not covered on purpose: an `author` that isn't an id (nothing in the app can write one). Security scan (changes, low): 0 findings. |

## The owner's OKs

- Plan: "Fix Teacher page first" (Jan 1, 2027, in the chat), with the
  standing permissions in `CLAUDE.md`.
- Mockup: none needed.
- Left for the owner: what a teacher does after a worry (an "I've checked in"
  choice, the family's contact, a guide).

# Plan 2: words typed while a sentence is sending are not lost

## Size

Normal: the Write page's box behaves differently for the moment a save takes.
One file, `client/src/pages/Write.tsx`, and its test.

## Goal

Today the box can still be typed in while the button says "Sending…". If the
save works, those extra words are gone: not saved, not shown, and the draft is
cleared. This is most likely on slow school wifi. After this, while the page
is open, what the box shows is what is sent, and a finished save never clears
newer words.

How we'll know after merge: staging's commit is the merge, its automatic QA
Wolf run is green, and the review's own steps (hold the save, type more) leave
the box as it was sent.

(As changed after Audit A.)

## What changes

- `Write.tsx`: the box gets `readOnly={saving}`. Not `disabled`: that would
  drop the keyboard and grey the words out. `saving` also covers the check of
  a kid's secret words, which ends in the same send.
- "Start from my saved sentence" is off while sending: it swaps the box and
  drops the draft, so a failed send would have lost the words.
- A save that worked lets go of the draft only if it hasn't changed since the
  send. A child who left the page and came back during the save may
  have typed newer ones.
- `Write.test.tsx`: typing while sending changes nothing, for a new sentence
  and an edit, and while secret words are checked. After a failed save the
  box takes typing again, with the words kept.

Left alone: saves have no time limit of their own, so a very slow one keeps
the box locked as long as the button is off today. A reload opens the box
again with the words kept.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A failed save keeps the words, and they can be changed and sent again | existing tests, and a new check that the box takes typing | yes |
| The focus and the cursor stay where they are in the box while sending (a phone may hide its on-screen keyboard) | a look in Chromium | yes |
| A draft is kept until the save works, then let go of | existing tests | yes |
| What is sent, and for which student and Tell | existing tests | yes |
| Names QA Wolf uses: "Ask Scribbles", "Sending…", "Now show it" | no name changes; existing tests | yes |

## Tools

Defaults. No new look, so no mockup.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | the plan | 1 / 2 / 2 | The important one taken: "Start from my saved sentence" is off while sending. Nit taken: the focus row promises only what was checked. Older, taken: a finished save never clears newer words. Left: no reason shown for the locked box besides "Sending…" on the button; "You're signed in!" can show by mistake if the student's details refresh during a save that needs a sign-in (no words lost, the next press puts it right). |
| C1 | the code | 1 / 2 / 2 | All three taken: a full browser could leave a cut-off draft behind after a save (now compared with the draft as it was at the send, with a test); the "already sent" path is tested too; "Start from my saved sentence" looks off when it is. Older, left: newer words on a *new* sentence's page opened again mid-save stay under its Tell, not the sentence; a second tab on a kid's own device loses its kept-for-good copy when the first tab saves. |
| C2 | the fixes | 0 / 0 / 0 | All three fixed. The greyed button was seen in Chromium. Merged as #698; staging's backend tests then failed on an older test's timing, not this change: `removedKid.test.ts` now waits for the id index. |

## The owner's OKs

- "Fix the lost words next" (Jan 1, 2027, in the chat), with the standing
  permissions in `CLAUDE.md`.

# Plan 3: an approved sentence sent again by mistake keeps its place and its likes

## Size

Normal: what the send button on the Write page does.

## Goal

A student opens a sentence that is in the gallery and presses "Ask
Scribbles" without changing a word. Today it leaves the gallery, and its
likes, frame and tip are wiped. After this, the page asks first.

How we'll know it worked after merge: staging's QA Wolf run, with "Editing an
approved sentence takes it out of the Gallery until it is approved again".

## What changes

- `Write.tsx`: with the same words as an approved sentence, the press opens a
  short question: "Keep it in the gallery" or "Send it again". Not refused:
  a sentence sent again can reach a teacher today, and still must (so this
  makes Scribbles no less strict).
- The notice says what a change costs: the gallery until it's checked, and
  the likes.
- No mockup: the question reuses the notice the page already has for words
  left from last time.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Changed words are sent at once, with no question | new test | yes |
| A waiting or sent-back sentence sent unchanged is sent at once | new tests | yes |
| The same words can still be sent, and wait for a check | new test | yes |
| A kid whose hour ran out is asked once, not twice | new test | yes |
| Names QA Wolf uses ("Ask Scribbles", "Now show it") | none changed | yes |
| Plain words, 44px buttons, focus goes somewhere sensible | tests, a look at the page, phone and wide | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | the plan | 0 / 6 / 1 | Taken: the words promise no way back into the gallery and name the likes and frame; asked once after a sign-in too; a test for the secret words. Recorded: no mockup and no Audit B, as it reuses a box that is on the page; "Keep it" means a few approved sentences aren't sent back to a teacher, by the student's own choice. Older, left: a sentence approved while its page is open is sent without the question. |
| C1 | the code | 1 / 4 / 0 | Important, fixed: after a "no", or with the gallery's words typed back, the secret words sent them anyway. Now the yes is for those exact words, and goes with a "no" or a key press. Fixed: the old problem beside the question; the missing tests. Left for the focus fix that comes later: "Send it again" drops the keyboard when the send fails, as "Ask Scribbles" does. |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 4: sentences sent back for another try stay in sight

## Size

Normal: what Home and the "You showed every sentence!" page show a student.

## Goal

The newest two sentences sent back always show on Home. Today Home
shows only the newest three, and a student who has written for every Tell is
told "Nice work!" with no word of those sent back.

How we'll know it worked after merge: staging's QA Wolf run ("Today leads the
student into writing and shows their latest sentences").

## What changes

- `Today.tsx`: Home's three places go to the newest sentence, then any of
  the newest three that is new to the gallery (its stamp plays once), then
  the newest sent back, however old. The order stays newest first.
- `Today.tsx` and `Write.tsx`: when every Tell is written for and some came
  back, say how many, with "Try again" to the newest of them.
- No mockup: the same notes and buttons, with one line of words changed.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With nothing sent back, Home shows the newest three, newest first | existing and new tests | yes |
| A note sent back opens ready to rewrite; the others open My sentences | existing test | yes |
| "All done" with nothing sent back, its button in the middle | existing tests, a look | yes |
| The "In the gallery!" stamp, which plays once | new test | yes |
| A waiting sentence about being hurt looks like any other | existing test | yes |
| Names QA Wolf uses ("Start showing", "See the gallery") | none changed | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| AC1 | the plan and the code | 2 / 4 / 0 | Fixed: the button on Write's "All done" had moved off the middle; a sentence new to the gallery could lose its place, and its one stamp. "Make it better" is now "Try again", kinder for a sad sentence. The goal's words, a test and a comment mended. Left: with three or more sent back, Home shows two; "See all" has the rest. |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 6: a whole name from Google never shows in the Gallery

## Size

Big by its place (`backend/controllers`, and a name anyone can see), small by
its lines.

## Goal

Some Google accounts hold the whole name in the first-name box. The Gallery
shows the first name as it is saved, so it would show the surname. Now the
first word is the first name, and the rest goes with the last name, which the
gallery cuts to one letter. (A whole name written as one word, or last name
first with no comma, can't be told apart.) Nobody on either site is exposed today (looked at
on Jan 1, 2027).

How we'll know it worked after merge: staging's QA Wolf run (sign-in and the
Gallery); no live account has such a name to look at.

## What changes

- `backend/controllers/auth.ts`, at a Google student's first sign-in only.
- "Mary Ann Smith" becomes "Mary" here, and "Mary A." in the Gallery. We
  can't tell a second first name from a surname, so the safe one wins. A
  teacher still sees the whole name.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| One-word names, and "Student" for none | existing tests | yes |
| A profile that is already saved | read: only a new one is made here | yes |
| Kids' picked names ("Brave Otter") and grown-ups, who have no name | other code: read | yes |
| Who may sign in, and the session | not touched, existing tests | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, high | 0 / 2 / 1 | Older: "Torres, Maya", "maya.torres" and an email as the name are cut too now. Nit: a last name sent twice is kept once. Left, a known choice: "Mary Ann" becomes "Mary" |
| - | Claude Security, low, this commit, plans 7 and 8 | 0 | |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 5: each page opens at its top, with its own name on the tab

## Size

Normal: every page, when a student moves to it.

## Goal

The app keeps its place on a move, so on a phone a new page opened as far
down as the last one was, with its heading out of sight. And every page had
the same name on the tab, "Show ME" (WCAG 2.4.2).

How we'll know it worked after merge: a look at staging on a phone-size
screen, and staging's QA Wolf run.

## What changes

- `usePageStart.ts` (new, used once in `NavbarComp.tsx`): a page opened by a
  link starts at its top; the tab says "My sentences - Show ME".
- Back: the browser alone can't return to the place, as Home and the others
  are short until their sentences load (seen in Chromium: 68 in place of
  908). So the hook keeps where each page was left, and scrolls back as the
  page grows, for 5 seconds at most, or until the reader scrolls or presses.
- The teacher's "(2)" at the start of the title moves there from
  `useReviewCount.ts`, so one place sets the title.
- Left for later: where the keyboard goes on a move. Tab goes on from the top
  of the new page today.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Back goes to where the student was on the page | new tests; 908 then 908 in Chromium | yes |
| A teacher's count in the title, on every page | existing and new tests | yes |
| The tester page's own title, in no build but the testers' | existing tests | yes |
| The first load scrolls nothing (a link with a place in it) | new test | yes |
| Where the keyboard goes after signing in or out | existing tests | yes |
| The Gallery's "more" button and shuffle keep the place | same address, so nothing runs: new test | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 1 / 5 / 0 | Fixed: the site scrolls smoothly, so "to the top" was a slide, and quick presses of Back lost the place (my own look had reduced motion on and missed it); half-way places were kept; a page's own link lost its place; Privacy and Terms scrolled themselves. Left: a page left at its top is the browser's to restore; no test for the title at sign-out |
| 2 | The fixes, in Chromium | 0 / 0 / 0 | Approved. All 2,523 client tests pass |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 7: the Gallery holds up when many people open it at once

## Size

Big by its place (`backend/controllers`, `backend/index.ts`), small by its
lines.

## Goal

`GET /Collections` needs no sign-in, and every call built its own copy of the
whole gallery. On a test server with 400 MB, 80 at once ran it out of memory
at about 6,400 sentences, and everything else on it was lost, a student's save
included. Production has about 110 today, so this is for later.

How we'll know it worked after merge: staging's QA Wolf run (the Gallery
flows, and a sentence that leaves the gallery at once when it's changed).

## What changes

- `utils/shareReads.ts` (new): calls that come together share one read, and
  the bytes it sends. A call that comes while a read is out shares the next
  one, so nobody gets a list read before they asked.
- `index.ts`: the server gives up on a question the database hasn't answered
  in 20 seconds, asked twice (it was 90 or more in all), and opens at most 20 connections (it was
  100; ten servers could ask for more than the database allows).
- Left: the gallery still sends every sentence. Sending only the newest few
  hundred changes what "Shuffle" can find: a choice for later.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The answer: same sentences, same order, no surnames | existing tests | yes |
| A sentence that is changed, sent back or deleted is gone for anyone who asks after | new test, existing tests | yes |
| `no-store`, and the kind of answer (JSON) | existing and new tests | yes |
| One broken sentence is left out, not the whole gallery | existing test | yes |
| The nightly copy and the scheduled jobs, on the same connection | backup tests, run once with the new limits set in the test setup | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, high | 0 / 5 / 0 | Fixed: a stuck read held up everyone after it, now for 5 seconds at most; the "20 seconds" claim; the crowd test asks for under 10 reads, not 30. Left: two harmless ones |
| - | Claude Security, low, this commit, plans 6 and 8 | 0 | |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 8: saving a sentence is one write, and only saved ones count

## Size

Big by its place (`backend/controllers`, student data), small by its lines.

## Goal

- After saving a sentence, the server wrote the student's whole profile back,
  only to add the sentence to a list (`ownSentences`) that no page reads. If
  that write failed, the student was told the save broke, though it hadn't.
  And on an old profile it filled in missing fields, which could undo a
  log-out that landed in that moment.
- A kid's daily saves were counted before the save: several presses at once,
  or a fault, used them up with nothing saved.

How we'll know it worked after merge: staging's QA Wolf run (writing, and
"trying again saves it exactly once").

## What changes

- `createSentence` in `controllers/routes.ts`: the second write is gone. The
  field stays, with what old profiles hold; seed and test scripts use it.
- `models/writingBudget.ts`: a save that didn't happen is given back.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The daily limit, also for saves sent together | existing tests | yes |
| One sentence a day for each Tell | existing tests | yes |
| A student's sentences on My sentences, and in a deletion | both look sentences up by the student's id, not the list: read, existing tests | yes |
| The version production runs now, on this data | it only adds to the list too: read | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, high | 0 / 4 / 0 | Fixed: a save given back just after midnight went to the new day. Left: a save is given back though it was kept, if the database loses its answer twice (one extra save); an edit that fails still counts |
| - | Claude Security, low, this commit, plans 6 and 7 | 0 | |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 9: small things for the keyboard, big text and high contrast

## Size

Normal: the app's behavior changes a little in a few places.

## Goal

- When a sentence fails to send, the keyboard stays on "Ask Scribbles", so
  "press Ask Scribbles again" works. Before, it fell off the page.
- A like that doesn't save says "That didn't save. Try again." on its card.
- With big text on a small phone: Approve and Try again fit their words, the
  note's sticker covers no words, and Close and the year box stay inside.
- In high contrast, every main button and the account menu have an edge.
- "See all tips" is 44px high. On My kids, each kid's name is an h2, not an h3
  straight under the h1.

How we'll know it worked after merge: staging's QA Wolf run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Two quick presses send a sentence once | existing test, now with Enter too | yes |
| The box takes no typing while sending | existing tests | yes |
| A failed like goes back as it was | existing test | yes |
| The Teacher page at normal text, phone and wide | looked at in Chromium | yes |
| Names QA Wolf flows use | none changed; a flow that reads "Sending…" as disabled still can (aria-disabled) | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 0 / 7 / 1 | Fixed: the Teacher row between phone and wide; the like message could show to the next user; an extra gap under kids' names; a test that passed without the change; a stray comment; the secret-words form also dropped the keyboard. Left: one like message at a time; the account and order buttons have no edge in high contrast |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 10: missing page files, and the practice site in search engines

## Size

Normal: two lines of Netlify rules.

## Goal

- After a deploy, a tab left open can ask for a page file of the last
  version. Netlify answered with the home page, as a good answer to keep for
  a year: that browser could not open that page again, even after a reload
  of a rolled-back version. Now a missing file is a plain 404.
- Search engines are told not to list staging and the previews.

How we'll know it worked after merge, on staging with curl: a made-up
`/assets/` file is a 404 and isn't kept for a year, a real one still is, `/`
and `/Gallery` still open the app, `/api` still answers, and `/` says noindex.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Real page files still load | curl on staging after merge | Yes: 200, right type |
| Every other address opens the app; `/api` goes to the backend | the rule is above the last one only; curl after merge | |
| Production isn't marked noindex | the line is written only by the staging script | |
| A tab with an old version | its failed page load already has its own message | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 1 / 2 / 0 | Open until staging answers: Netlify may put the one-year keeping on the 404 too (its docs don't say; previews can't be reached from here). If so nothing is worse than today, and the follow-up is a shorter life for page files. Fixed: the staging script adds to `_headers` instead of writing over it. Left: no automated test; curl is the proof |
| After merge | curl on staging | 1 / 0 / 0 | The 404, noindex, `/Gallery` and `/api` are right, and production has no noindex. But the 404 did carry the one-year keeping. Fixed in a follow-up: page files are kept an hour, not a year |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 14: a badge says who it signs out

## Size

Normal: the sign-in pop-up's behavior changes.

## Goal

- With someone signed in, a badge code says who is here now, and lets them
  stay. Before, it signed them out with no word.
- A pop-up closed while the secret words are sent still lets the kid in.

How we'll know it worked after merge: staging's QA Wolf run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A badge with nobody signed in, and a kid's own badge, work as before | tests | yes |
| Nobody is told they were "logged out" when they chose to switch | existing test for start codes; the same path | yes |
| Names QA Wolf flows use | none changed with nobody signed in | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 1 / 2 / 1 | Fixed: a pop-up closed while the words were sent left the kid signed in on a page that said nobody was; the step changed its words mid-way. Left: a tapped name on "Who's writing?" switches at once; the quiet status line has no test |
| 2 | The fixes | 0 / 1 / 0 | Good |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 12: signing up with a student's Google account says why it can't

## Size

Big: it touches `backend/controllers`. A few lines.

## Goal

A parent's Google account may already be a student's here. Pressing "Sign
up" with it signed them in to a student's page with no word of why. Now the
pop-up says the account is for writing here, and to use another one.

How we'll know it worked after merge: staging's QA Wolf run; the tests.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| "Sign in with Google" for a student | test | yes |
| A teacher or a grown-up who presses "Sign up" again is signed in | test | yes |
| A student's profile, sentences and sign-ins | test: profile unchanged, no cookie | yes |
| With family sign-up off, nothing changes | tests | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, high | 0 / 2 / 0 | Fixed: a test with family sign-up off. Left: a guard for teachers that no test needs |
| | Claude Security, "scan changes" at low | 0 findings | |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 11: parents never land on a student's page

## Size

Normal: the app's behavior changes for grown-ups.

## Goal

- When the site's settings are slow or don't come, a signed-in parent waits,
  or gets "We couldn't load this page" with Try again. Before, they got a
  student's Home page. The app now asks up to three times.
- A parent whose sign-in ran out on My kids is told so and can sign in.
  Before, the page said it was for people who had signed up.

How we'll know it worked after merge: staging's QA Wolf run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A kid's or visitor's Home doesn't wait for the settings | existing tests | yes |
| Teachers who are grown-ups still get Today | test | yes |
| Names QA Wolf flows use | none changed with nobody signed in | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 1 / 3 / 0 | Fixed: My sentences, Write and their like still opened for a parent while the settings weren't known. Left: the "My kids" heading on Home |
| 2 | The fixes | 0 / 0 / 0 | Good |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 13: small fixes on My kids

## Size

Normal: one page.

## Goal

- "Sign out on every device" asks first: every device must be set up again.
- After "Pick another name", the card says a printed badge has the old name.
- When "New secret" gets no answer, the old words are hidden: they may not
  work any more. "Show" gets the real ones.
- A paused family's page gives the help address.

How we'll know it worked after merge: staging's QA Wolf run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| "Sign out on every device" still sends one request, after the yes | test | yes |
| Names QA Wolf flows use | none changed; a flow that signs a kid out everywhere now presses "Yes, sign out" too | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 2 / 5 / 1 | Fixed: the keyboard was lost after a failed "New secret", and when a question was opened mid-save; the note stays only until a badge is printed; clearer words |
| 2 | The fixes | 0 / 2 / 0 | Fixed: the new name is said with "Old badges have the old name"; a wrong message while the login check runs |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 15: a long paste, words written twice, and paging

## Size

Normal: the Write page and My sentences.

## Goal

- A paste over 600 characters isn't cut without a word: the page says only
  the first part fit.
- Words typed for a Tell already written in another tab go along to that
  sentence, whose page offers them.
- "For this Tell", not "for this day". My sentences' page buttons go to the
  top of the new page.

How we'll know it worked after merge: staging's QA Wolf run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Words a kid hasn't sent are never lost | tests (drafts) | yes |
| What can be sent, and so what Scribbles and a teacher can see | the 600 limit on the box is as it was | yes |
| The server's own 600 limit | untouched | yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C, medium | 2 / 4 / 0 | Fixed: words let go of before they were kept in the new place; a promise that wasn't always true. The first try let the box take more than 600 and refused to send it: dropped, since a worrying paste that is sent today might not have been, and the other findings went with it |

## The owner's OKs

- "Be autonomous, take care of the list of issues if logical and verified" (Jan 1, 2027)

# Plan 16: "I've checked in", for a worry

## Size

Big: kids' safety, `backend/controllers`, a button on a screen, and what a kid sees.

## Goal

Today a teacher can end a "Check in" card in only two ways: "Approve" (the sentence goes in the public gallery) or "Try
again" (a kid who may have told us something hard is asked to write it better). Neither says "I talked with this kid".

A third way: **"I've checked in"**. The card leaves the list, the sentence goes nowhere, and the kid is not asked to fix it.

How we'll know it worked after merge: on staging, a made-up worry is checked in on, leaves the queue and the count, is not
in the gallery, and comes back with Undo. A new QA Wolf flow does the same.

## What changes

One pull request for the server and the contract, then one for the pages.

1. **A third decision, "checked-in"**, in `PATCH /Admin` and `PATCH /Admin/undo` (contract `ReviewBody`, `UndoBody`).
2. **How it's stored:** `toRedo: true` and a new `checkedIn: true`, in the one write of `saveDecision`, with `decidedAt`,
   `decidedBy: "teacher"`, no tip, and no count toward the send-back limit. Why `toRedo` too: every place that asks "is this
   still waiting?" already leaves it alone (the gallery, likes, Scribbles deciding, the review line, deletions, pauses). If
   one place forgets the new mark, the worst is the words "Try again", never a worry in the gallery or read again.
   A sentence counts as checked in only when both are true, so a leftover mark does nothing.
   `checkedIn` is on `OwnSentence` and `RecentDecision` only, never in the gallery's contract.
   The same write adds the words to `undoneHashes`, so Scribbles can never decide them by himself, even if the kid sends
   them again unchanged.
3. **The kid's own list** (`OwnSentenceToRead`) sends it with `toRedo: false` and `checkedIn: true`. The label on the kid's
   pages is **"Read · not in the gallery"**, in place of "Scribbles is checking…". No tip, no praise, no cheer, no "came back" count
   on Home. "Edit" stays. Home (`checking`) and the Write page (`Sent`, `sentWords`, `waiting`) also stop saying that Scribbles
   is checking it.
4. **New words** from the kid clear `checkedIn` with the rest (`newWordsUpdate`), so an edited sentence is read again from
   the start.
5. **The Teacher page:** the button is on "Needs you now" cards only. It asks first, as "Approve" does there: "Have you
   checked in with Mia?" / "This card will leave the list. The sentence stays out of the gallery, and Mia won't be asked to
   fix it." / "Yes, I've checked in" / "Not yet" (the keyboard lands there). Not on a removed kid's card: nobody is left to
   talk with, and both buttons there delete the sentence. The server refuses it there too (409), so a page opened before the
   kid was removed can't delete a worry. What the page says after a press, and where the keyboard goes, get a third case.
   It works as `ApproveAsk` does: "Yes" waits 800 ms, Escape closes it. On the card the button is white with an outline
   ("I've checked in: Mia Torres's sentence" to a screen reader); only "Yes, I've checked in" is coral. The row of buttons
   wraps, since with "Pause Family" a fourth one ran off the card between 576 and 768 px.
6. **Recent decisions** lists it as "Checked in", with "Put back in the list": back in the list as it was, worry mark and all
   (`seenMark`, as today). Undo always clears `checkedIn`, and lowers the send-back count only for a real send-back (an older
   open page asks to undo it as "Try again").
   "Put back in the list" works only while the stored sentence is still checked in (else 409).
7. **The shadow report** compares Scribbles with a teacher's "approve" or "redo". A check-in is neither: it isn't recorded
   in `ReviewDecision`, and the report's fallback that reads the sentence itself leaves it out.
8. **A record:** the server writes one log line for a check-in and for its undo (the sentence's id, the teacher's id, which
   one; never the words or the kid's name), and the card in Recent decisions shows the date. Today's log says only that
   something was decided, not what or on which sentence. Logs are kept 30 days.

Don't roll the server back past the first pull request once check-ins exist: those kids would see "Try again".

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Which sentences are held as a worry, and when | `backend/reviewer` isn't touched | |
| A checked-in sentence is never in the gallery, liked, tagged, or decided by Scribbles | a test for each | |
| A worry leaves the list only by a teacher's own press, after a question | tests | |
| Undo brings it back as it was, earlier words too | test | |
| New words after a check-in are read from the start | test | |
| The same words sent again after a check-in are never approved by Scribbles | test, with a worry only in the earlier words | |
| A removed kid's worry isn't deleted by a check-in | test | |
| A stale page can't check in on words the teacher didn't read (409) | test | |
| The test admin reaches only test accounts; a paused family's sentence can't be decided | tests | |
| "Approve" and "Try again" work as today, by the same names | existing tests and QA Wolf flows | |
| A kid is never told their sentence was a worry | wording; the answer to the kid holds only `checkedIn` | |

## Questions for the owner

1. Does the card leave after the check-in, or stay with a "checked in" mark until it's decided? *Recommended:* leave.
2. What does the kid see? *Recommended:* "Read · not in the gallery": someone did read it. Only these cards get it, so it is a small hint in itself.
3. Is a 30-day log line, with the date on the card, enough of a record? *Recommended:* yes. The date stays until the kid
   changes the sentence; who did it is in the log only.

## Tools

Defaults, and the low "scan changes" (`backend/controllers`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 5 / 4 / 1 | **Important, all in the plan now:** a check-in on a just-removed kid's card deleted the worry; an older page's Undo left the mark and lowered the count; Home and the sent page still said "checking"; the same words sent again could be approved by Scribbles; the log didn't say who or what. Nits: the kid's label (see round 1, B), a third case for what's said, a rollback line; the server takes a check-in on any waiting card (kept: only a teacher can send it). Older: "Approve" or "Try again" from a stale page deletes a just-removed kid's sentence |
| 1 | B, the mockup | 4 on option A / 4 / 1 | **Important, all in the plan now:** "Kept private" could read as "nobody saw this" (now "Read · not in the gallery"); Home and Write still said "checking" (also found by A); four buttons ran off the card; what a screen reader hears after a check-in. It picks A: B clears a worry on one press, and C said "You" to a teacher who hadn't checked in. Nits taken: a calmer button, "Put back in the list", button names. Older: the faint edge of white buttons on pink |
| 2 | A, the fixes | 0 / 1 / 0 | All five closed; nothing on the list broken. Nit, in the plan: a stale "Put back in the list" gets 409 |

## The owner's OKs

- Plan for the button asked for: "Yes sure" (Jan 2, 2027)
- Mockup (https://claude.ai/artifact/R2EmmJtTeEHhqyBVDJ2sEy): waiting for the owner's pick
