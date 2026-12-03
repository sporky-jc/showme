# Implementation Plan: Parents sign up their kids — V1

Source spec: `spec/SPEC-family-sign-up.md` (proposed; nothing here starts
until the owner approves it).

## Overview

Eighteen small pull requests into `staging`, each leaving the site
working, all off unless the `classCodes` flag is on. The code already
built on `class-code-class-page`, `class-code-slips` and
`class-code-kid-login` is reused piece by piece; those branches are not
merged as they are.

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
- **Only "New secret", remove, pause and the move end a kid's sign-ins
  everywhere** (they raise the kid's sign-in version). Nothing a kid can
  press does.
- **One family per grown-up**, stored in the existing `Class` collection,
  with no name or grade.
- **A grown-up's profile holds a Google account id and an email, no
  name.** No answer a parent or kid can get holds a parent's email.
- **The family routes live at `/Family`**, for role `grownUp`.
- **Counts that guard anything live in the database**, never in a
  server's memory.

## Task list

### Phase 1: Ground

- [ ] **1. `flag`** (S). The `classCodes` flag, server and client.
  - Done when: `GET /features` sends it; the client knows it; with it off
    nothing on the site or in `/auth` differs from today.
  - Check: `backend/tests/features.test.ts`, `client/src/features.test.tsx`.
  - Files: `backend/config/features.ts`, `client/src/features.ts`, the six
    client test setups that list every flag.
- [ ] **2. `longer-code`** (S). Codes are 8 characters, shown as two
  groups of four.
  - Done when: new codes are 8 characters with no look-alikes or vowels;
    a code typed with a space, a dash or small letters is accepted.
  - Check: `backend/tests/classes.test.ts`.
  - Files: `backend/utils/kidWords.ts`, `backend/contract/api.ts`.
- [ ] **3. `family-model`** (M). One family per grown-up; `/Family`
  routes; the cap.
  - Done when: a grown-up has at most one family, made on first use, with
    no name or grade; the routes answer role `grownUp` for their own
    family only and `/Admin/classes` is gone; a 7th kid is refused even
    when requests arrive together (the owner: a 41st); the test login has
    a test parent whose `fresh` empties its family.
  - Check: `backend/tests/classes.test.ts`, `backend/tests/testlogin.test.ts`.
  - Files: `backend/models/class.ts`, `backend/controllers/classes.ts`,
    `backend/routes/routes.ts`, `backend/contract/api.ts`,
    `backend/controllers/testLogin.ts`.

**Checkpoint A:** staging deploys; existing QA Wolf flows pass; the owner
can still reach nothing new (flag off in production, on in staging).

### Phase 2: A kid gets in with a slip

- [ ] **4. `kid-sign-in`** (M). The slip routes, from
  `class-code-kid-login`.
  - Done when: `POST /auth/class` and `/auth/kid` work as built (257
    words, two wrong-try counts, no shared ceiling, one answer for every
    failure); both answer "Not found" with the flag off.
  - Check: `backend/tests/kidLogin.test.ts`.
  - Files: `backend/controllers/kidLogin.ts`, `backend/models/profile.ts`,
    `backend/utils/kidWords.ts`, `backend/routes/routes.ts`,
    `backend/contract/api.ts`.
- [ ] **5. `device-cookie`** (M). Entries and "tap your name" on the
  server.
  - Done when: an entry is (kid id, sign-in version, lasts-until); a tap
    starts a one-hour session only if the version matches, the date is
    ahead and the family isn't paused, and moves the date a year out; the
    cookie holds 8 kids at most; a forged, expired or out-of-date entry
    starts nothing; no session is longer than an hour.
  - Check: `backend/tests/kidLogin.test.ts`, with the clock moved 7 and
    100 days.
  - Files: `backend/config/session.ts`, `backend/controllers/kidLogin.ts`,
    `backend/routes/routes.ts`, `backend/contract/api.ts`.
- [ ] **11. `join-screens`** (M). The pop-up for kids.
  - Done when: "I have my slip" is the one coral button and leads through
    code, tap your name (two columns), secret words; "I'm a grown-up"
    shows Google, whose script loads only then, with no One Tap; a refused
    Google account reads the "Got a slip?" line; "I forgot" says what to
    do; "Hi! Ready to write?" and "Not now" are unchanged; the wording
    test bans "your class" and "class code".
  - Check: `client/src/pages/Login.test.tsx`; the browser look, including
    the largest text size.
  - Files: `client/src/pages/Login.tsx`, `client/index.html`,
    `client/src/api/index.ts`, `client/src/theme/paper.css`,
    `client/src/wording.test.ts`.

**Checkpoint B:** on staging, with a kid made through the test parent, a
kid joins with a slip in a real browser. First new QA Wolf flow: a kid
joins with a slip.

### Phase 3: A grown-up signs up

- [ ] **6. `grown-up-sign-up`** (M). Sign-up makes a grown-up and their
  family.
  - Done when: sign-up with the box ticked stores a profile holding the
    Google account id and email and no name, and its family; without the box, or outside
    the sign-up page, an unknown account stores nothing; a known account
    is just signed in; a Google student with no sentences who signs up
    becomes a grown-up, one with sentences does not; with the flag off
    `/auth` is exactly as today.
  - Check: `backend/tests/auth.test.ts`.
  - Files: `backend/controllers/auth.ts`, `backend/contract/api.ts`,
    `backend/models/profile.ts`.
- [ ] **7. `sign-up-guards`** (M). The bot check and the daily ceiling.
  - Done when: sign-up without a passed bot check is refused; past the
    ceiling (counted in the database, by Pacific day) sign-up is refused,
    one log line says so, and the Teacher page shows it; the owner can
    change the ceiling there.
  - Check: `backend/tests/auth.test.ts`, `backend/tests/ownerSettings.test.ts`.
  - Needs from the owner first: a Cloudflare Turnstile widget, and its two
    keys added to GitHub.
  - Files: `backend/controllers/auth.ts`, `backend/models/ownerSettings.ts`,
    `backend/controllers/ownerSettings.ts`, `client/src/components/OwnerSettings.tsx`,
    `.github/scripts/reviewer-env.sh`.
- [ ] **8. `grown-up-home`** (S). Where a grown-up lands, and what they
  can't do.
  - Done when: a grown-up who isn't an admin lands on My kids, sees Home,
    Gallery and My kids in the menu, and their attempt to save a sentence
    is refused.
  - Check: `backend/tests/mypage.test.ts`, `client/src/components/NavbarComp.test.tsx`.
  - Files: `backend/controllers/routes.ts`, `client/src/components/NavbarComp.tsx`,
    `client/src/pages/Login.tsx`.
- [ ] **9. `my-kids-page`** (M). The page, from `MyClass.tsx` and the
  slips branch.
  - Done when: with no kids there is one button, "Add a kid"; each kid has
    show secret, "New secret", print slip; "Pick another name" works until
    the kid's first sign-in; "New code" works; each of those that breaks
    an old slip warns first; the honest line about Google is there.
  - Check: a component test beside the page; the browser look; a printed
    page read.
  - Files: `client/src/components/MyClass.tsx` (renamed), a new page under
    `client/src/pages/`, `client/src/api/index.ts`,
    `client/src/theme/paper.css`, `backend/controllers/classes.ts`.
- [ ] **10. `writing-budget`** (S). A family's daily saves, counted in the
  database.
  - Done when: a family past its budget can't save more that Pacific day
    and reads why; other families are untouched.
  - Check: `backend/tests/mypage.test.ts`.
  - Files: `backend/controllers/routes.ts`, `backend/models/class.ts`.

**Checkpoint C:** the owner signs up a second Google account on staging by
hand, adds a kid, prints a slip, and that kid joins on another device
(success criteria 1 and 2). New QA Wolf flow: a test parent adds a kid and
shows the secret.

### Phase 4: Easy every day

- [ ] **12. `who-is-writing`** (M). The name buttons and the question.
  - Done when: a device that knows kids shows "Who's writing?" with a
    button each and "Forget" on each; tapping gets the kid in; after a
    first slip sign-in the question is asked once; "Yes, it's ours" makes
    the device know the kid; "No" or closing it leaves nothing on the
    device.
  - Check: a component test; the browser look; a new QA Wolf flow, two
    kids take turns.
  - Files: `client/src/pages/Login.tsx`, a new component,
    `client/src/api/index.ts`, `client/src/theme/paper.css`.
- [ ] **13. `kid-menu`** (S). What a signed-in kid's menu holds.
  - Done when: it shows the whole picked name, "Let someone else write"
    and "Forget me on this computer" (which asks first); kids
    have no "Log out"; neither of the two ever signs a kid out on another
    device.
  - Check: `client/src/components/NavbarComp.test.tsx`,
    `backend/tests/kidLogin.test.ts`.
  - Files: `client/src/components/NavbarComp.tsx`,
    `backend/controllers/kidLogin.ts`, `backend/routes/routes.ts`.
- [ ] **14. `grown-up-number`** (M). A number from the grown-up.
  - Done when: My kids gives a 6-digit number for the ticked kids, one
    live per family, kept hashed, good once and for 30 minutes; the kids'
    device takes the code (unless it knows it) and the number, and then
    knows those kids; a used, expired or wrong number gets nobody in;
    wrong numbers slow only that family's numbers; a right number works
    whatever the secret-word waits are; "New secret", "New code" and pause
    kill a live number.
  - Check: `backend/tests/kidLogin.test.ts`; a component test; a new QA
    Wolf flow, a kid joins with a number.
  - Files: `backend/models/class.ts`, `backend/controllers/classes.ts`,
    `backend/controllers/kidLogin.ts`, the My kids page, `client/src/pages/Login.tsx`.

**Checkpoint D:** the owner tries a week of use on staging with two kids
on one device: tap a name, take turns, forget, come back with a number.

### Phase 5: The owner's tools, and the end of Google for kids

- [ ] **15. `pause-family`** (M).
  - Done when: each waiting sentence shows a short family tag with "Pause
    this family"; pausing ends the kids' sign-ins everywhere, takes their
    waiting sentences out of the queue and makes every way in say why;
    the grown-up can't add kids, renew secrets or get numbers; unpausing
    puts the sentences back.
  - Check: `backend/tests/admin.test.ts`, `backend/tests/kidLogin.test.ts`.
  - Files: `backend/models/class.ts`, `backend/controllers/routes.ts`,
    `backend/controllers/kidLogin.ts`, `client/src/pages/Admin.tsx` (one
    small part of its own).
- [ ] **16. `remove`** (M).
  - Done when: removing a kid ends their sign-ins and deletes their
    profile, sentences and likes, freeing a place; "Delete my account"
    removes the family, its kids and the grown-up's profile; both ask
    first.
  - Check: `backend/tests/classes.test.ts`; a component test.
  - Files: `backend/controllers/classes.ts`, the My kids page.
- [ ] **17. `move-students`** (M).
  - Done when: the owner moves a Google student into the owner's family;
    the profile keeps its sentences, likes and seen refreshers and gets a
    `kid-` id, a picked name and secret words; `GID` and `dayKey` are
    rewritten; email, last name and grade are gone; their sign-ins end;
    it is all or nothing, or safe to run again; no document holds the old
    Google id; the teacher, reviewer and tagger queues still find the
    sentences (tests only, their code untouched); "Still signing in with
    Google" lists who is left.
  - Check: a new `backend/tests/moveStudent.test.ts`.
  - Files: `backend/controllers/classes.ts`, the My kids page.
- [ ] **18. `privacy-notice`** (S). A short page for grown-ups, saying
  only what is true when it ships. The owner's lawyer reads it before it
  goes to production.
  - Files: a new page under `client/src/pages/`, the footer.

**Checkpoint E:** every success criterion in the spec is checked off; the
owner decides when to turn `classCodes` on in production.

## Risks

| Risk | How bad | What we do |
|---|---|---|
| The device cookie is a new way in | High | It only ever starts a one-hour session; it carries the kid's sign-in version; task 5 is scanned and tested with forged and stale cookies before any screen uses it. |
| The move rewrites ids on real students' work | High | It comes last, runs with the student there, is all or nothing or safe to re-run, and is tried on staging copies first. |
| Open sign-up invites abuse | Medium | Tasks 3, 7 and 10 land before the flag goes on in production. |
| The bot check needs keys only the owner can make | Low | Asked for before task 7; tasks 1 to 6 don't wait on it. |
| Other sessions change `routes.ts` and the Teacher page | Medium | Small pull requests, rebased often; the Teacher page gets parts of its own. |
| QA Wolf can't use Google | Low | The test parent (task 3); sign-up itself is checked by hand. |

## Open questions

See the spec. Two recommendations wait for the owner's yes: a parent's
email is stored and their name is not; kids get no "My slip".
