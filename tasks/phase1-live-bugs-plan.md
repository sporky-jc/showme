# Plan: six bugs kids can meet today

Phase 1 of the system review (8 December 2026). Six small pull requests
into `staging`, one bug each, in the order below. All six are in the code
production runs now, so the fixes ride the next promotion.

## Size

Big, because pull requests 1, 2 and 6 change `backend/controllers` (6 also
`backend/middlewares`). Pull requests 3, 4 and 5 alone would be Normal.

## Goal

A kid who meets a server hiccup is told the truth, never loses their words
to the wrong day, and never lands on a blank page. An approved sentence
with no stored date, or no stored `toRedo`, can't take the gallery down for
everyone.

How we'll know it worked after merge: the new tests below are green on
`staging`; QA Wolf's flows pass; and the owner's read-only count on the
practice and real databases (approved sentences with no `createdAt` or no
`toRedo`) says whether either holds such a sentence today. If one does,
`GET /Collections` answering 200 there is the proof.

## What changes

One pull request each. Every one starts with the failing tests named here.

### 1. The gallery reads a sentence with no stored date

- **Today:** the gallery reads sentences without the schema's fill-ins
  (`gallerySentences` in `backend/controllers/routes.ts`). A few old
  sentences have no stored `createdAt`. Once a teacher approves one, the
  contract refuses the whole list and `GET /Collections` fails for everyone.
  `npm run check:contract` says the same data fits.
- **Fix, the gallery:** `gallerySentences` moves to a models-level file
  (`backend/models/gallery.ts`, beside `models/sentenceWrites.ts`) so a
  script can use it; `newestFirst` moves with it and is exported, since the
  Teacher lists use it too. Before the list is sorted, a sentence whose
  `createdAt` is missing or `null` gets the time held in its own id (when
  it was first saved; only when the id is a real ObjectId), and one whose
  `toRedo` is missing or `null` gets `false`. Nothing is written to the
  database. The gallery shows no dates; the date only sorts the list.
- **Fix, the check:** the checks in `backend/scripts/check-contract.ts`
  move into a function in a file of its own
  (`backend/scripts/contractChecks.ts`) that can be imported without
  running anything (the script file only connects, calls it and
  disconnects). It gains one check: the gallery as the route
  reads it, each sentence against `GallerySentence`, with sense tags read
  whatever the owner's switch says.
- **Failing tests first** (`backend/tests/public.test.ts`, and a new test
  for the check function):
  - "GET /Collections still answers 200 when an approved sentence has no
    stored date", the same for a stored `null`, and for no `toRedo`.
  - "puts a sentence with no stored date where its first save belongs":
    the order with dated ones around it.
  - "the contract check sees a sentence only the gallery can't send": an
    approved sentence with a stored sense tag that names no real sense,
    for its current words. The older checks pass it; the gallery check
    counts it.
- **Not fixed here (older, for the owner):** an approved sentence whose
  author's profile is gone still fails the whole list (it takes a hand
  edit of the database); a waiting sentence with no `toRedo` never shows in
  the Teacher queue.

### 2. A failed save answers 500, not 409

- **Today:** when anything throws inside `POST` or `PATCH /MyPage` (a
  failed write, a blip), the answer is 409. The Write page reads 409 as
  "You already sent a sentence for this day!" though nothing was saved.
  `GET /MyPage` answers 404, and `GET /Admin` and `GET /Collections`
  answer 409, for the same kind of failure.
- **Fix:** those five `catch` blocks answer 500. The website already reads
  500 as "We couldn't send your sentence. Check your internet connection,
  then press Ask Scribbles again." and shows each list's "Try again".
- **Not changed:** a real second sentence for a day still answers 409 with
  `DAY_ALREADY_WRITTEN` (both the first check and the unique-key path); a
  stale review or undo still answers 409.
- **Known and accepted:** if something throws after the sentence was
  written, the kid reads "We couldn't send…" though it is saved. Pressing
  again gets the real 409 and the "You already sent this one!" card, so it
  mends itself. (Today the wrong 409 reaches the same card by accident.)
- **Failing tests first:** "POST /MyPage answers 500, not 409, when the
  save throws" (and PATCH, and the three lists). Two tests that pin the old
  statuses change with it, status only: `public.test.ts:136` (409 → 500)
  and `requestLog.test.ts:63` (404 → 500; its logged error text stays, and
  its comment "The answer to the browser is unchanged" is reworded).

### 3. After "already sent", Write stays on that day

- **Today:** a kid has Write open for day 3 and already sent day 3 from
  another device. "Ask Scribbles" is refused, the list reloads, and the
  page moves on to Tell 4 with the day-3 words still in the box. A second
  press saves those words under day 4. If day 3 was the last Tell, the
  words vanish. For one frame the page is on Tell 4 before the message
  shows, which is enough to open Tell 4's refresher and mark it seen.
- **Fix:** `client/src/pages/Write.tsx` remembers the day at the press,
  before it asks the server, in a state of its own (not tied to the
  message, which is cleared at each press), and never lets it go. (The
  first plan dropped it on any answer but "already sent"; Audit C showed
  that brings the bug back one press later, see C3.) While kept, the page shows
  that day's Tell and uses its draft key, so a second press is refused the
  same way. Leaving the page, or opening the sentence from the message,
  starts fresh (the page is keyed by student and sentence).
- **Failing tests first** (`client/src/pages/Write.test.tsx`): after the
  409 the page still shows day 3's Tell words; a second press sends nothing with
  `title: "day4"`; no refresher pop-up opens and no
  `PUT /Login/refreshers/<day 4's technique>` is sent; and when day 3 was
  the last Tell, the words are still in the box. Also "a normal save
  opens no refresher": the day is let go in the same step that shows the
  sent card, not before. (Today a plain save puts the page on the next
  Tell for a frame, which marks that Tell's refresher as seen; holding the
  day at the press mends that too.)
- **Not fixed here (older, for the owner):** a kid's draft for the refused
  day stays in the browser under that day's key.

### 4. A failed Google sign-in says so

- **Today:** with the family feature off (production), when our server
  refuses or can't finish a Google sign-in, "Signing you in…" goes away and
  nothing is said.
- **Fix:** the Google-only pop-up in `client/src/pages/Login.tsx` shows one
  fixed line, in the style the family pop-up already uses
  (`paper-signin__refused`, `role="alert"`): "That didn't work. Check your
  internet connection, then try again." Never the server's own words: for
  a Google sign-in those are "Invalid Google token" and "Google
  authentication failed", which aren't for kids.
- **No mockup:** it reuses a line and a style that are already on the
  site. The owner can ask for one. Audit C still runs the accessibility
  check on it.
- **Failing tests first** (`client/src/pages/Login.test.tsx`): family
  feature off, `/auth` answers 500 with
  `{ message: "Google authentication failed" }`: an alert that says "That
  didn't work." and doesn't say "Google authentication failed". The same
  for a 401 and for no answer at all.
- **Not fixed here (older):** the family pop-up on staging shows those two
  server lines today.

### 5. An unknown address goes home

- **Today:** an address no page has (`/nope`, an old bookmark) shows an
  empty page.
- **Fix:** a last route (`path="*"`) in
  `client/src/components/NavbarComp.tsx`. It shows the page loader until
  the server has answered about features (or couldn't be asked), then
  sends the visitor to `/`. A smaller way than a new "not found" screen,
  and `/MyKids` needs no special case: on a reload it waits, then is
  My kids (feature on) or home (feature off).
- **The new fact** lives in the `session` slice beside `checked` (already
  never saved in the browser). `getFeatures` sets it when the answer
  arrives and when the asking fails.
- **Failing tests first** (`client/src/components/NavbarComp.test.tsx`):
  `/nope` ends at `/`; `/MyKids` with the feature on and the answer late
  ends on My kids, not home; `/MyKids` with the asking failed ends at `/`.

### 6. One plain line for every caught error

Comes after 2, so this one changes words only, never a status.

- **Today:** most `catch` blocks send the caught error's own text back
  (database and contract wording). `backend/controllers/auth.ts` already
  sends a plain line and keeps the detail for the log.
- **Fix:** one helper, `failed(res, error)`, in `backend/utils/errors.ts`:
  it keeps the error for the request's log line (`res.locals.error`) and
  answers 500 with "Something went wrong. Try again." It replaces the 29
  answers that send `messageOf(error)` in `backend/controllers` and
  `backend/middlewares`. Two of those are local helpers
  (`classes.ts:33`, `kidLogin.ts:103`, 17 call sites between them), which
  go away.
- **Left as they are:** `testLogin.ts:231` (staging only; its error text
  helps when a QA Wolf login fails), the request log itself
  (`requestLog.ts:53`) and the two `logger.warn` lines.
- **What people will read differently:** only on a kid's sign-in screens
  and the "secret words" box on Write, which show a 500's message: the
  database's words become "Something went wrong. Try again." No other page
  shows a 500's message.
- **Not changed:** every message written for people (limits, "Someone else
  is signed in here now.", a kid's sign-in messages and their
  `waitSeconds`, `ended`) and every status.
- **Failing tests first:** "GET /Collections doesn't send the database's
  words when the query throws", one for a signed-in route, and one for a
  kid's sign-in route.

### Left for the owner (not built here)

A Google student's unsent words are lost when the one-hour session runs
out. It is pinned as deliberate for shared tablets
(`Write.test.tsx:739`, `:949`). The choice: keep the words in memory for
the same account only, or leave it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A real second sentence for a day answers 409 with the same words | `mypage.test.ts:277`, `:297`, `:381` | |
| A stale review or undo answers 409 | `admin.test.ts:226`–`:269`, `:328`; `undo.test.ts:206`, `:225` | |
| The gallery sends the same fields, first name and last initial only | `public.test.ts` "shows only each author's first name and last initial…", "sends each sentence as the contract lists it, and nothing else" | 1 ✓ |
| The gallery's order | `public.test.ts` "keeps newest first even for sentences written within the same second", "sorts old sentences whose date was stored as text among the others" | 1 ✓ |
| Sense highlights only while shown, and only for the current words | `ownerSettings.test.ts:136`; the edit test in `mypage.test.ts` (near `:360`) | |
| The gallery fix writes nothing to the database | New test in 1: the stored sentence still has no `createdAt` | 1 ✓ |
| The same words sent twice still show "You already sent this one!" | `Write.test.tsx:502`, the `it.each` at `:609` | |
| A different sentence already sent keeps the words and links to it | `Write.test.tsx:580` | |
| A refresher opens only for the Tell on screen | New test in 3 | |
| A kid's drafts stay apart and are kept | `Write.test.tsx:898`, `:941` | |
| Nothing of a Google student's is kept on the device | `Write.test.tsx:739`, `:949` | |
| The Google pop-up stays open and Google's button comes back after a refusal | `Login.test.tsx:105`, `:155` | |
| The family pop-up's words, steps and refused line | `Login.test.tsx:212` on; `:424`, `:437` | |
| Old addresses still lead on (`/Collections`, `/MyPage`), `/login` opens the pop-up | `NavbarComp.test.tsx:43`, `:354`, `:361` | |
| A grown-up who reloads `/MyKids` on staging stays on My kids | New test in 5 | |
| The features-answered fact is never saved in the browser | `persistConfig.test.ts:42` | |
| `wrongWriter`, `ended`, `waitSeconds` and the messages beside them | `mypage.test.ts:941`–`:955`; `kidLogin.test.ts` | |
| The request log still holds the real error | `requestLog.test.ts:63` (its status changes in 2, its error text doesn't); a new test for `failed()` in 6 | |
| Headings, "Start showing", "Ask Scribbles", sense buttons, labels | No name changes; QA Wolf on each preview, outside quiet hours | |
| Production's flags stay empty | No test: `promote-production.yml` isn't in any of the six diffs | |

## Tools

| Job | Tool |
|---|---|
| Audit A, build, Audit C | defaults |
| Security | `claude-security` "scan changes" at low on pull requests 1, 2 and 6 (`backend/controllers`, `backend/middlewares`), with the owner's words |
| Check a screen | pull requests 3, 4, 5: the `run` skill and a screenshot; QA Wolf after 5:30pm PT or on a weekend |
| Mockup, Audit B | none planned: no new screen (see 4) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| R1 | A: the plan (fresh agent, doubt-driven) | 4 important, 12 nits, 5 older | **Important, all fixed in the plan.** 1: the check script runs on import and `gallerySentences` wasn't exported, so the named test couldn't be written → the query moves to `models/gallery.ts`, the checks into a function, the test uses a sentence with no `show`. 2: `requestLog.test.ts:63` also pins an old status → listed. 3: remembering the day after the answer is a frame late (Tell 4's refresher opens and is marked seen) → remembered at the press, in its own state, with tests. 4: "the server's own words" would show "Google authentication failed" to kids → one fixed line, tested against that body. **Nits taken:** fill in before the sort, and test the order; `null` counts as missing; the check reads tags whatever the switch says; the Goal narrowed to the two fields; the throw-after-write note; the catch-all waits by itself; the new fact lives in `session`; the real count for 6 (29, two local helpers) and what stays; 6 after 2; the after-merge check; the missing and wrong rows in "Must not change". **Older, listed for the owner:** an author's profile gone; a waiting sentence with no `toRedo`; a refused day's draft staying in the browser; the family pop-up showing the server's two Google lines; a grown-up's reload of `/MySentences` flashing the student page. |
| R2 | A: only the four fixes (fresh agent) | 0 important, 5 nits, 1 older | All four fixed, and no fix breaks the list or a house rule (each was tried in a throwaway copy: with the five catches at 500 exactly the two listed tests move; with the day held at the press all 63 Write tests pass; with the fixed line all Login tests pass). **Nits taken:** the check's test uses a bad sense tag, which only the gallery check catches; the check function's file is named and `newestFirst` moves with the query; the Write test checks day 3's Tell words; the stale test comment. **Nit left:** "Check your internet connection" isn't quite true for a bad Google token; it stays the house line. **Older, mended by 3:** a normal save marks the next Tell's refresher as seen; a test for it is added. |
| C1 | C: pull request 1 (fresh agent, code review at high) and the security scan ("scan changes", low) | 0 important, 3 nits, 3 older. Scan: 0 findings, verified | **Nits, all taken:** the order test gives the undated sentence an id from 2023 between two dated ones, so "now" in place of the id's time fails it (tried); a comment says an id that isn't an ObjectId holds no time; a comment says the Teacher's list uses `newestFirst` too. **Older, left:** a stale comment on `sentencesWithAuthorNames`; a date stored as empty text isn't filled in; the two already listed in R1. All 2,180 backend tests pass. |
| C2 | C: pull request 2, #369 (fresh agent, high) | 0 important, 2 nits, 3 older. Scan: not run yet, waits for the owner's yes | **Nit taken:** a check that proved nothing is gone. **Nit left (accepted in 2):** a throw after the write reads "We couldn't send…"; the next press mends it. |
| C3 | C: pull request 3, #371 (code, high; accessibility and a look at the page) | R1: 1 important, 3 nits; accessibility 0 important, 3 older. R2: fixed, nothing new | **Important, fixed:** after "already sent", a second press that failed another way let the day go, and a third press saved under the next day → the day is held until the page is left; a test pins it. **Older, for the owner:** the message's link is default blue (3.63:1) and 20px tall on a phone; focus falls to the page after a refusal. |
| C4 | C: pull request 4, #370 (code, high; accessibility and a look at the page) | 0 important, 5 nits, 6 older | **Nits left for the owner:** the line is left-aligned on a phone (centering it would move the family pop-up's line too); the house line blames the internet. **Older:** focus after a failed try by keyboard; a failed fetch of the user after `/auth` says nothing; the heading under Close at 320px. |
| C5 | C: pull request 5, #372 (code, high; accessibility and a look at the page) | 0 important, 6 nits, 7 older | **Nits left for the owner:** no timeout on the features call; nothing says the address was wrong; a short dark blink on a quick answer. **Older (the shared loader):** its spinner doesn't stop under reduced motion; no `role="status"`; it covers the top of the phone's bottom bar. |
| C6 | C: pull request 6, #373 (fresh agent, high) | 0 important, 2 nits, 3 older. Scan: not run yet, waits for the owner's yes | Every swapped line was a 500 before; none lost the log line. **Nit taken:** the kid test breaks only the first query. **Older:** a tapped name vanishes on any failure; a body that isn't JSON goes to Express's own handler. |

## The owner's OKs

- Plan: OK, 8 December 2026, in the chat.
- No mockup for the sign-in line (4): OK, 8 December 2026, in the chat.
- Security scans on 1, 2 and 6: "run the scans", 8 December 2026, in the chat.
