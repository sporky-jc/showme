# Plan: six bugs kids can meet today

Phase 1 of the system review (8 December 2026). Six small pull requests
into `staging`, one bug each, in the order below. All six are in the code
production runs now, so the fixes ride the next promotion.

## Size

Big, because pull requests 1, 2 and 6 change `backend/controllers` (6 also
`backend/middlewares`). Pull requests 3, 4 and 5 alone would be Normal.

## Goal

A kid who meets a server hiccup is told the truth, never loses their words
to the wrong day, and never lands on a blank page. One odd sentence can't
take the gallery down for everyone.

How we'll know it worked after merge: on staging, `GET /Collections`
answers 200; QA Wolf's flows pass; the new tests below are green on
`staging`.

## What changes

One pull request each. Every one starts with the failing test named here.

### 1. The gallery reads a sentence with no stored date

- **Today:** the gallery reads sentences without the schema's fill-ins
  (`gallerySentences` in `backend/controllers/routes.ts`). A few old
  sentences have no stored `createdAt`. Once a teacher approves one, the
  contract refuses the whole list and `GET /Collections` fails for everyone.
  `npm run check:contract` says the same data fits.
- **Fix:** in `gallerySentences`, a sentence with no `createdAt` gets the
  time held in its own id (when it was first saved), and one with no
  `toRedo` gets `false`. Nothing is written to the database. The gallery
  shows no dates; the date only sorts the list, so an undated sentence now
  sorts by when it was first written.
- **Fix:** `backend/scripts/check-contract.ts` also checks the gallery the
  way the route reads it (it calls `gallerySentences` and checks each
  against `GallerySentence`).
- **Failing tests first:** "GET /Collections still answers 200 when an
  approved sentence has no stored date" and the same for no `toRedo`
  (`backend/tests/public.test.ts`); "check-contract sees a sentence the
  gallery can't send".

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
- **Failing test first:** "POST /MyPage answers 500, not 409, when the save
  throws" (and PATCH, and the three lists). The one test that expects 409
  for a list that doesn't fit the contract (`public.test.ts:136`) changes
  to 500 with it.

### 3. After "already sent", Write stays on that day

- **Today:** a kid has Write open for day 3 and already sent day 3 from
  another device. "Ask Scribbles" is refused, the list reloads, and the
  page moves on to Tell 4 with the day-3 words still in the box. A second
  press saves those words under day 4. If day 3 was the last Tell, the
  words vanish.
- **Fix:** `client/src/pages/Write.tsx` remembers the day a save was
  refused for. While the "You already wrote a sentence for this day"
  message shows, the page keeps that day's Tell (and its draft key), so a
  second press is refused the same way. Leaving the page, or opening the
  sentence from the message, clears it.
- **Failing test first:** after the 409, the heading still says Tell 3,
  and a second press sends nothing with `title: "day4"`
  (`client/src/pages/Write.test.tsx`).

### 4. A failed Google sign-in says so

- **Today:** with the family feature off (production), when our server
  refuses or can't finish a Google sign-in, "Signing you in…" goes away and
  nothing is said.
- **Fix:** the Google-only pop-up in `client/src/pages/Login.tsx` shows the
  same line the family pop-up already shows, in the same style
  (`paper-signin__refused`, `role="alert"`): the server's own words if it
  sent any, or "That didn't work. Check your internet connection, then try
  again."
- **No mockup:** it reuses a message and a style that are already on the
  site. The owner can ask for one.
- **Failing test first:** family feature off, `/auth` answers 500: an alert
  with "That didn't work." (`client/src/pages/Login.test.tsx`).

### 5. An unknown address goes home

- **Today:** an address no page has (`/nope`, an old bookmark) shows an
  empty page.
- **Fix:** a last route in `client/src/components/NavbarComp.tsx` sends any
  unknown address to `/`. A smaller way than a new "not found" screen.
- **Care:** `/MyKids` only exists once the server has said the family
  feature is on, so on a reload it would be sent home before that answer
  arrives. The site learns one more fact, "the server has answered about
  features (or couldn't be asked)", kept beside `session.checked` and never
  saved in the browser. Until then `/MyKids` shows the page loader; after,
  it is My kids or, with the feature off, home.
- **Failing tests first:** `/nope` ends at `/`; `/MyKids` with the feature
  on and the answer late ends on My kids, not home
  (`client/src/components/NavbarComp.test.tsx`).

### 6. One plain line for every caught error

- **Today:** most `catch` blocks send the caught error's own text back
  (database and contract wording). `backend/controllers/auth.ts` already
  sends a plain line and keeps the detail for the log.
- **Fix:** one helper, `failed(res, error)`, in `backend/utils/errors.ts`:
  it keeps the error for the request's log line (`res.locals.error`) and
  answers 500 with "Something went wrong. Try again." Every `catch` that
  sent `messageOf(error)` uses it (33 places in `backend/controllers` and
  `backend/middlewares`).
- **Not changed:** every message written for people (limits, "Someone else
  is signed in here now.", a kid's sign-in messages and their
  `waitSeconds`, `ended`) and every status that isn't a caught error.
- **Failing test first:** "GET /Collections doesn't send the database's
  words when the query throws", and one for a signed-in route.

### Left for the owner (not built here)

A Google student's unsent words are lost when the one-hour session runs
out. It is pinned as deliberate for shared tablets
(`Write.test.tsx:739`, `:949`). The choice: keep the words in memory for
the same account only, or leave it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A real second sentence for a day answers 409 with the same words | `mypage.test.ts` "saves exactly one of two requests…", "refuses a day the database's unique dayKey already holds…", "refuses a second sentence for the same day…" | |
| A stale review or undo answers 409 | `admin.test.ts` 409 tests | |
| The gallery sends the same fields, first name and last initial only, sense highlights only while shown and for the current words | `public.test.ts` gallery tests; the contract | |
| The gallery fix writes nothing to the database | A test reads the stored sentence back: still no `createdAt` | |
| The same words sent twice still show "You already sent this one!" | `Write.test.tsx` already-sent tests | |
| A different sentence already sent keeps the words and links to it | `Write.test.tsx:580` | |
| Nothing of a Google student's is kept on the device | `Write.test.tsx:739`, `:949` | |
| The Google pop-up stays open and Google's button comes back after a refusal | `Login.test.tsx:105`, `:155` | |
| The family pop-up's words and steps | `Login.test.tsx` family tests | |
| Old addresses still lead on (`/Collections`, `/MyPage`), `/login` opens the pop-up | `NavbarComp.test.tsx` | |
| A grown-up who reloads `/MyKids` on staging stays on My kids | New test in pull request 5 | |
| Messages written for people, and `waitSeconds`, `ended`, `wrongWriter` | `kidLogin.test.ts`, `mypage.test.ts`, `likes.test.ts`, `classes.test.ts` stay green untouched | |
| The request log still holds the real error | `requestLog` tests; a new one for `failed()` | |
| Headings, "Start showing", "Ask Scribbles", sense buttons, labels | No name changes; QA Wolf on each preview, outside quiet hours | |
| Production's flags stay empty | `promote-production.yml` untouched | |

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
| | | | |

## The owner's OKs

- Plan: 
- No mockup for the sign-in line (4): 
- Security scans on 1, 2 and 6: 
