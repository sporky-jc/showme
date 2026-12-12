# Implementation Plan: Parents sign up their kids — V1

Source spec: `spec/SPEC-family-sign-up.md` (approved by the owner on
2026-12-03).

## Overview

Twenty small pull requests into `staging`, each leaving the site working,
all off unless the `classCodes` flag is on. The code already built on
`class-code-class-page`, `class-code-slips` and `class-code-kid-login` is
reused piece by piece; those branches are not merged as they are.

Every task ends the same way, so it isn't repeated below:

- Backend: `npm run typecheck && npm test && npm run build` in `backend/`.
- Client: `npm run check` in `client/`.
- A pull request that touches `backend/controllers`, `backend/middlewares`,
  `backend/config` or `.github/workflows`: the low-effort Claude Security
  "scan changes", with the result in the pull request.
- A pull request that changes a page: a look in a real browser at 375,
  768 and 1440px, with the keyboard, and the names QA Wolf flows use
  listed in the pull request. The `qa-wolf` label goes on outside weekday
  8:30am to 5:30pm Pacific.
- The owner says "merge". Nothing is promoted to production.

## Decisions that shape the build

- **Sessions stay one hour.** Staying signed in is the device cookie
  starting a fresh one-hour session when a name is tapped, never a longer
  session.
- **The device stores kid ids and one fixed random key each.** The server
  keeps, on each kid's profile, the list of devices that know them, with
  a scrambled copy of each key. Nothing rotates.
- **Only "New secret", "Sign out on every device", remove, pause and the
  move end a kid's sign-ins everywhere.** Nothing a kid can press or send
  does: for a kid, log-out only ends that device's session.
- **The kid sign-in, tap, number and forget routes take JSON only and
  check the request comes from the site.**
- **One family per grown-up**, stored in the existing `Class` collection,
  with no name or grade. The owner has one for each home; there are no
  other special rules for the owner's kids.
- **A grown-up's profile holds a Google account id and an email, no
  name** (`firstName` stops being required for a grown-up). No answer a
  parent or kid can get holds a parent's email.
- **The family routes live at `/Family`**, for role `grownUp`.
- **A kid is told apart by role `kid`, not by the start of their id**, so
  a test parent's kids can be test accounts (`test-kid-...`).
- **Pausing changes nothing about a sentence.** It filters the family out
  of the Teacher page; no file under `backend/reviewer/` or
  `backend/tagger/` changes.
- **Counts that guard anything live in the database**, never in a
  server's memory.

## Task list

Where it stands on 11 December 2026 (Pacific): 18 of 20 done in
`staging`, plus 20's page (#413), whose words wait for the owner and the
lawyer. Open: 19 and 20, and 21, added later. Task 10 merged as #414 and
#416, tried by the owner on staging with the real check; 17 as #398 to
#402; 18 as #407 to #411. Merged earlier as
#326 (1), #325 (2), #328 (3), #329 (4), #331 (5), #333 (6), #335 (7),
#340 (8), #341 (9), #343 (11), #344 (12), #345 (13), #346 (14), #347 (15),
#357 and #358 (16).

### Phase 1: Ground

- [x] **1. `flag`** (S). The `classCodes` flag, server and client.
  - Done when: `GET /features` sends it; the client knows it; with it off
    nothing on the site or in `/auth` differs from today.
  - Check: `backend/tests/features.test.ts`, `client/src/features.test.tsx`.
  - Files: `backend/config/features.ts`, `client/src/features.ts`, the six
    client test setups that list every flag.
- [x] **2. `longer-code`** (S). Codes are 8 characters, shown as two
  groups of four.
  - Done when: new codes are 8 characters with no look-alikes or vowels;
    a code typed with a space, a dash or small letters is accepted.
  - Check: `backend/tests/classes.test.ts`.
  - Files: `backend/utils/kidWords.ts`, `backend/contract/api.ts`.
- [x] **3. `family-model`** (M). One family per grown-up; `/Family`
  routes; the cap; the paused mark; test kids.
  - Done when: a grown-up has at most one family, made on first use, with
    no name or grade (the owner may have more; a family made before this
    keeps working); the routes answer role `grownUp` for their own
    families only and `/Admin/classes` is gone; a 7th kid is refused even
    when requests arrive together; a family can be marked paused (nothing
    reads it yet); the test login has a test parent whose `fresh` empties
    its family, and whose kids' ids start `test-kid-`; a kid is told
    apart by role; a test shows Scribbles' queue and the real Teacher
    queue skip a test parent's kids' sentences.
  - Check: `backend/tests/classes.test.ts`, `backend/tests/testlogin.test.ts`,
    `backend/tests/reviewerQueue.test.ts` (a test only).
  - Files: `backend/models/class.ts`, `backend/controllers/classes.ts`,
    `backend/routes/routes.ts`, `backend/config/kidAccounts.ts`,
    `backend/controllers/testLogin.ts`.

**Checkpoint A:** staging deploys; existing QA Wolf flows pass; nothing
new is reachable in production (flag off there, on in staging).

### Phase 2: A kid's sign-in, on the server

- [x] **4. `kid-sign-in`** (M). The slip routes, from
  `class-code-kid-login`, changed.
  - Done when: `POST /auth/class` and `/auth/kid` work (257 words, two
    wrong-try counts, no shared ceiling, one answer for every failure);
    no device is remembered yet; the class name is no longer sent; every
    message says "your grown-up" and "code"; the routes take JSON only
    and refuse a request that doesn't come from the site; a kid's log-out
    ends only that device's session and never raises `tokenVersion`;
    both routes answer "Not found" with the flag off.
  - Check: `backend/tests/kidLogin.test.ts`, `backend/tests/auth.test.ts`.
  - Files: `backend/controllers/kidLogin.ts`, `backend/models/profile.ts`,
    `backend/utils/kidWords.ts`, `backend/routes/routes.ts`,
    `backend/controllers/routes.ts`.
- [x] **5. `device-cookie`** (M). The device cookie, the server's list of
  devices, and "tap your name" on the server.
  - Done when: a cookie entry is (kid id, the device's key) and nothing
    else; the kid's profile lists the devices that know them (10 at
    most), each with a scrambled key and a lasts-until date; one route
    lists this device's kids' names; a tap starts a one-hour session only
    if the key is on the kid's list, the date is ahead and the family
    isn't paused, then moves the date out (a year for a device a grown-up
    set up, 30 days for one a kid added); a kid marked private needs
    their secret words as well; a forged or expired entry starts nothing;
    "forget me" removes the signed-in kid from this device only; emptying
    a kid's list ends every device at once; the cookie holds 8 kids at
    most; no session is longer than an hour.
  - Check: `backend/tests/kidLogin.test.ts`, with the clock moved 7, 31
    and 100 days, two taps at once, a copied cookie before and after the
    list is emptied, and a request from another site.
  - Files: `backend/config/session.ts`, `backend/controllers/kidLogin.ts`,
    `backend/models/profile.ts`, `backend/routes/routes.ts`,
    `backend/contract/api.ts`.

### Phase 3: A grown-up signs up

- [x] **6. `grown-up-sign-up`** (M). The server side.
  - Done when: sign-up with the box ticked stores a profile holding the
    Google account id and email and no name, and its family; without the
    box, or outside sign-up, an unknown account stores nothing; a known
    account is just signed in and neither signing in nor signing up ever
    changes what a profile is; a deleted account is refused for 30 days;
    no answer a parent or kid can get holds a parent's email; with the
    flag off `/auth` is exactly as today.
  - Check: `backend/tests/auth.test.ts`, `backend/tests/privacy.test.ts`.
  - Files: `backend/controllers/auth.ts`, `backend/contract/api.ts`,
    `backend/models/profile.ts`.
- [x] **7. `my-kids-page`** (M). The page, from `MyClass.tsx` and the
  slips branch. Reachable only by its address until task 8.
  - Done when: with no kids there is one button, "Add a kid"; each kid has
    show secret, "New secret", how many devices know them and "Sign out
    on every device", "Keep this notebook private", print slip; "Pick
    another name" works until the kid's first sign-in; "New code" works;
    each press that breaks an old slip warns first; the honest line about
    Google is there.
  - Check: a component test beside the page; the browser look; a printed
    page read. New QA Wolf flow: a test parent adds a kid and shows the
    secret.
  - Files: `client/src/components/MyClass.tsx` (renamed), a new page under
    `client/src/pages/`, `client/src/api/index.ts`,
    `client/src/theme/paper.css`, `backend/controllers/classes.ts`.
- [x] **8. `grown-up-home`** (S). Where a grown-up lands, and what they
  can't do.
  - Done when: a grown-up who isn't an admin lands on My kids, sees Home,
    Gallery and My kids in the menu, and their attempt to save a sentence
    is refused.
  - Check: `backend/tests/mypage.test.ts`, `client/src/components/NavbarComp.test.tsx`.
  - Files: `backend/controllers/routes.ts`, `client/src/components/NavbarComp.tsx`,
    `client/src/pages/Login.tsx`.
- [x] **9. `sign-up-page`** (M). The page a grown-up signs up on.
  - Done when: "I'm a grown-up" asks "What year were you born?" first;
    under 18 reads "Ask a grown-up to sign you up", Google never shows,
    and the device gives the same answer for a day; nothing typed there
    is stored or sent; otherwise Google shows, its script loading only
    then, with no One Tap anywhere; the box must be ticked; a refused
    account reads the "Got a slip?" line; "I sign in with Google" shows
    while any Google student is unmoved and signs them in exactly as
    today; "Hi! Ready to write?" and "Not now" are unchanged.
  - Check: `client/src/pages/Login.test.tsx`; the browser look.
  - Files: `client/src/pages/Login.tsx`, `client/index.html`,
    `client/src/api/index.ts`, `backend/controllers/routes.ts` (says
    whether any Google student is left).
- [x] **10. `sign-up-guards`** (M). The bot check and the daily ceiling. Changes the Privacy page (`client/src/pages/Privacy.tsx`) in the same pull request.
  - Done when: sign-up without a passed bot check is refused; past the
    ceiling (counted in the database, by Pacific day) sign-up is refused,
    one log line says so, and the Teacher page shows it; the owner can
    change the ceiling there; one account that signs up, deletes and
    signs up again can't use the ceiling up.
  - Check: `backend/tests/auth.test.ts`, `backend/tests/ownerSettings.test.ts`.
  - Needs from the owner first: a Cloudflare Turnstile widget, and its two
    keys added to GitHub.
  - Files: `backend/controllers/auth.ts`, `backend/models/ownerSettings.ts`,
    `backend/controllers/ownerSettings.ts`, `client/src/components/OwnerSettings.tsx`,
    `.github/scripts/reviewer-env.sh`.
- [x] **11. `writing-budget`** (S). A kid's daily saves, counted in the
  database.
  - Done when: a kid past their budget (10 a day; 5 until their family's
    first approved sentence; an edit counts) can't save more that Pacific
    day and reads why; other kids are untouched; today's Google students
    and test accounts keep their present limits.
  - Check: `backend/tests/mypage.test.ts`.
  - Files: `backend/controllers/routes.ts`, `backend/models/profile.ts`.

**Checkpoint B:** the owner signs up a second Google account on staging by
hand and adds a kid (success criterion 1).

### Phase 4: The screens kids use

- [x] **12. `join-screens`** (M). The pop-up for kids.
  - Done when: "I have my slip" is the one coral button and leads through
    code, tap your name (two columns), secret words; "I forgot" says what
    to do; the Welcome page's button follows; the wording test bans "your
    class" and "class code".
  - Check: `client/src/pages/Login.test.tsx`; the browser look, including
    the largest text size. New QA Wolf flow: a kid joins with a slip.
  - Files: `client/src/pages/Login.tsx`, `client/src/api/index.ts`,
    `client/src/theme/paper.css`, `client/src/wording.test.ts`,
    `client/src/components/WelcomeFilm.tsx`.
- [x] **13. `who-is-writing`** (M). The name buttons and the question.
  - Done when: a device that knows kids shows "Who's writing?" with a
    button each; tapping gets the kid in, after their secret words if
    their notebook is kept private; nobody can forget another kid; after
    a first slip sign-in the question is asked once, its two buttons
    alike and neither coral; "Yes, it's ours" makes the device know the
    kid; "No" or closing it leaves nothing on the device.
  - Check: a component test; the browser look. New QA Wolf flow: two kids
    take turns on one device.
  - Files: `client/src/pages/Login.tsx`, a new component,
    `client/src/api/index.ts`, `client/src/theme/paper.css`.
- [x] **14. `keep-writing`** (M). A session that runs out never costs a
  sentence.
  - Done when: every save says which kid it is from and the server
    refuses a mismatch; what a kid has typed and not saved is kept on the
    device until a save succeeds; on a device that knows the kid, a save
    refused because the session ran out goes through with nothing asked,
    and several refused at once share one new session; a private kid, or
    a kid on a device that doesn't know them, is asked for their secret
    words and the save then goes through; a kid whose sign-in was ended
    on purpose reads "Ask your grown-up to get you back in. Your words
    are safe here."
  - Check: `client/src/api/interceptors.test.ts`,
    `client/src/pages/Write.test.tsx`, `backend/tests/mypage.test.ts`.
  - Files: `client/src/api/interceptors.ts`, `client/src/pages/Write.tsx`,
    `backend/controllers/routes.ts`, `backend/contract/api.ts`.
- [x] **15. `kid-menu`** (S). What a signed-in kid's menu holds.
  - Done when: it shows the whole picked name, "Let someone else write"
    and "Forget me on this computer" (which asks first); kids have no
    "Log out"; neither ever signs a kid out on another device.
  - Check: `client/src/components/NavbarComp.test.tsx`.
  - Files: `client/src/components/NavbarComp.tsx`.
- [x] **16. `grown-up-number`** (M). A number from the grown-up.
  - Done when: My kids gives a 6-digit number, one live per family, kept
    scrambled, good for 30 minutes, either "Just this once" for one kid
    (the device remembers nothing) or "This is our device" for the ticked
    kids (known there for a year from last use); it is used up in one
    database step, so two devices can't both use it; after 5 wrong tries
    it is dead and My kids says so; a right number works whatever the
    waits on secret words are; "New secret", "New code" and pause kill a
    live number.
  - Check: `backend/tests/kidLogin.test.ts`, with two requests at once; a
    component test. New QA Wolf flow: a kid joins with a number.
  - Files: `backend/models/class.ts`, `backend/controllers/classes.ts`,
    `backend/controllers/kidLogin.ts`, the My kids page, `client/src/pages/Login.tsx`.

**Checkpoint C:** the owner tries a week of use on staging with two kids
on one device: a slip, tap a name, take turns, forget, come back with a
number, write past the hour.

### Phase 5: The owner's tools, and the end of Google for kids

- [x] **17. `pause-family`** (M).
  - Done when: each waiting sentence shows a short family tag with "Pause
    this family"; pausing ends the kids' sign-ins everywhere, takes the
    family's sentences off the Teacher page and its counts without
    changing them, and makes every way in (slip, tap, number) say why;
    the grown-up can't add kids, renew secrets or get numbers; unpausing
    brings the sentences back as they were. No file under
    `backend/reviewer/` or `backend/tagger/` changes.
  - Check: `backend/tests/admin.test.ts`, `backend/tests/reviewCount.test.ts`,
    `backend/tests/kidLogin.test.ts`.
  - Files: `backend/controllers/routes.ts`, `backend/controllers/classes.ts`,
    `backend/controllers/kidLogin.ts`, `client/src/pages/Admin.tsx` (one
    small part of its own).
- [x] **18. `remove`** (M).
  - Done when: removing a kid, and "Delete my account", each show as
    waiting for 7 days and can be cancelled; then a removed kid's
    sign-ins end and their profile, their sentences, the copies of those
    sentences in the reviewer's records (`reviewsuggestions`,
    `reviewdecisions`, the review line) and the likes they gave are
    deleted, freeing a place; a worrying sentence the owner hasn't
    decided stays under the stand-in author "Removed kid"; a deleted
    account's family, kids and profile go, and that Google account can't
    sign up again for 30 days.
  - Check: `backend/tests/classes.test.ts`, searching every collection by
    name for anything left; a component test.
  - Files: `backend/controllers/classes.ts`, `backend/models/profile.ts`,
    `backend/models/sentences.ts`, `backend/index.ts` (the daily step
    that carries out what has waited 7 days), the My kids page.
- [ ] **19. `move-students`** (M). Changes the Privacy page (`client/src/pages/Privacy.tsx`) in the same pull request.
  - Done when: the owner's My kids lists their families (60 at most) and
    makes a new one for a new home; the owner moves a Google student into
    one of them; the profile keeps its sentences, likes and seen
    refreshers and gets a `kid-` id, a picked name and secret words;
    `GID` and `dayKey` are rewritten; email, last name and grade are
    gone; their sign-ins end; it is all or nothing, or safe to run again;
    no collection (searched by name in the test) holds the old Google id;
    the teacher, reviewer and tagger queues still find the sentences
    (tests only, their code untouched); an unmoved student still signs in
    with Google as today; "Still signing in with Google" lists who is
    left, with "This one is a parent", which makes that profile a
    grown-up and deletes its name.
  - Check: a new `backend/tests/moveStudent.test.ts`. Checked by hand by
    the owner on staging: test accounts are never the owner.
  - Files: `backend/controllers/classes.ts`, `backend/models/class.ts`,
    the My kids page.
- [ ] **20. `privacy-notice`** (S). A short page for grown-ups, saying
  only what is true when it ships. The owner's lawyer reads it before it
  goes to production.
  - It must say, from task 18 (true as of December 2026):
    - A removed kid, or a deleted account, goes 7 days after the press.
      Until then "Keep" calls it off.
    - A worrying sentence the owner hasn't decided yet is kept, with no
      name on it, until the owner decides.
    - For 30 days after an account is deleted, a scrambled copy of its
      Google account id is kept, and nothing else, so it can't sign up
      again in that time.
    - Google's request logs keep, for 30 days, a kid's app-made id and
      a grown-up's Google account id. No names and no words.
    - A kid's own device keeps their app-made id in a cookie until the
      device is next used.
  - Files: a new page under `client/src/pages/`, the footer.
- [ ] **21. `tell-the-grown-up`** (size it when it starts). Added on
  the owner's ask, 11 December 2026, after a look at how another kids'
  learning app tells a parent when its safety filter stops a session.
  Not needed for Checkpoint D; it comes after task 19.
  - Goal: when Show ME's existing safety checks hold back something a kid
    wrote that a grown-up should know about, that kid's parent is told.
    Today only the owner sees it. Parents come first; a teacher page is
    out of scope in the spec, so teachers are added only when one exists.
  - Done when (draft, for its own plan): the kid's parent, and only
    that parent, sees a short notice naming their own kid by first
    name; other parents see nothing; the kid is told kindly, in
    plain words, that a grown-up will check in; nothing new is kept
    about the kid beyond what the notice needs; no file under
    `backend/reviewer/` or `backend/tagger/` changes (it reads what the
    checks already decide).
  - For the owner, in its plan: which kinds of hold count; whether the
    parent sees the kid's words (in V1 a parent sees nothing their kid
    wrote) or only that something was held; how they are told (on My
    kids first; an email or
    text would be a new outside service, so ask first); the words a kid
    and a grown-up read.
  - Files: to be found in its plan.

**Checkpoint D:** every success criterion in the spec is checked off; the
owner decides when to turn `classCodes` on in production.

## Risks

| Risk | How bad | What we do |
|---|---|---|
| The device cookie is a new way in | High | It only ever starts a one-hour session; its key is checked against the kid's own list; task 5 is scanned and tested with forged, copied and stale cookies before any screen uses it. |
| The move rewrites ids on real students' work | High | It comes last, runs with the student there, is all or nothing or safe to re-run, and is tried on staging copies first. |
| Whoever holds the grown-up's Google sign-in holds the family | Medium | Named in the spec's trades; removing and deleting wait 7 days. A lock can be added later without changing anything else. |
| Open sign-up invites abuse | Medium | Tasks 3, 10 and 11 land before the flag goes on in production. |
| The bot check needs keys only the owner can make | Low | Asked for before task 10; tasks 1 to 9 don't wait on it. |
| Other sessions change `routes.ts` and the Teacher page | Medium | Small pull requests, rebased often; the Teacher page gets parts of its own. |
| QA Wolf can't use Google or be the owner | Low | The test parent (task 3); sign-up and the move are checked by hand. |
| Three review rounds each still found real problems | Medium | The riskiest pieces (tasks 5, 14 and 16) are reviewed again as code, with the security scan, before anything builds on them. |

## Open questions

None that block the build. The spec lists what is for the owner's lawyer.
