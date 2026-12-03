# Implementation Plan: Parents sign up their kids — V1

Source spec: `spec/SPEC-family-sign-up.md` (proposed; nothing here starts
until the owner approves it).

## Overview

Twenty-one small pull requests into `staging`, each leaving the site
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
- **Only "New secret", "Sign out on every device", remove, pause and the
  move end a kid's sign-ins everywhere** (they raise `tokenVersion`).
  Nothing a kid can press or send does: for a kid, log-out only ends that
  device's session.
- **The kid sign-in, tap, number and forget routes take JSON only and
  check the request comes from the site.**
- **The device stores kid ids and one-use passes only.** The server keeps
  the list of devices that know each kid, so a copied cookie can be
  caught and a grown-up can see and end them.
- **My kids sits behind the grown-up's lock number**, checked on the
  server for every family route, not only on the page.
- **The owner has a family for each home**; there are no special rules
  for the owner's kids.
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
  routes; the cap; the paused mark.
  - Done when: a grown-up has at most one family, made on first use, with
    no name or grade; the owner may make more, one for each home (a
    family made before this keeps working); the routes answer role `grownUp` for their own
    family only and `/Admin/classes` is gone; a 7th kid is refused even
    when requests arrive together; a family can be
    marked paused (nothing reads it yet); the test login has a test
    parent whose `fresh` empties its family.
  - Check: `backend/tests/classes.test.ts`, `backend/tests/testlogin.test.ts`.
  - Files: `backend/models/class.ts`, `backend/controllers/classes.ts`,
    `backend/routes/routes.ts`, `backend/contract/api.ts`,
    `backend/controllers/testLogin.ts`.

**Checkpoint A:** staging deploys; existing QA Wolf flows pass; nothing
new is reachable in production (flag off there, on in staging).

### Phase 2: A kid gets in with a slip

- [ ] **4. `kid-sign-in`** (M). The slip routes, from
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
- [ ] **5. `device-cookie`** (M). The device cookie, the server's list
  of devices, and "tap your name" on the server.
  - Done when: a cookie entry is (kid id, one-use pass) and nothing else;
    the kid's profile lists the devices that know them (10 at most), each
    with its current pass and lasts-until date; a tap starts a one-hour
    session only if the pass is current, the date is ahead and the family
    isn't paused, then swaps the pass and moves the date out (a year for
    a device a grown-up's number set up, 30 days for one a kid added); an
    old pass used after a minute's grace signs the kid out everywhere and
    is recorded for My kids; a forged or expired entry starts nothing;
    "forget me" removes the signed-in kid from this device only; the
    cookie holds 8 kids at most; no session is longer than an hour.
  - Check: `backend/tests/kidLogin.test.ts`, with the clock moved 7, 31
    and 100 days, a copied cookie, two taps at once, and a request from
    another site.
  - Files: `backend/config/session.ts`, `backend/controllers/kidLogin.ts`,
    `backend/models/profile.ts`, `backend/routes/routes.ts`,
    `backend/contract/api.ts`.

### Phase 3: A grown-up signs up

- [ ] **6. `grown-up-sign-up`** (M). The server side.
  - Done when: sign-up with the box ticked stores a profile holding the
    Google account id and email and no name, and its family; without the
    box, or outside sign-up, an unknown account stores nothing; a known
    account is just signed in and plain sign-in never changes a role; a
    Google student with no sentences who signs up becomes a grown-up, one
    with sentences does not; a deleted account is refused for 30 days;
    no answer a parent or kid can get holds a parent's email; with the
    flag off `/auth` is exactly as today.
  - Check: `backend/tests/auth.test.ts`, `backend/tests/privacy.test.ts`.
  - Files: `backend/controllers/auth.ts`, `backend/contract/api.ts`,
    `backend/models/profile.ts`.
- [ ] **7. `sign-up-page`** (M). The page a grown-up signs up on.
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
- [ ] **7b. `grown-up-lock`** (M). The lock number on My kids.
  - Done when: a new grown-up picks a 4-digit lock number, kept scrambled;
    every `/Family` route refuses until the number has been given in this
    sign-in; wrong tries slow the next try, counted in the database;
    "I forgot my lock number" sets a new one that works after 24 hours,
    shows as waiting, and can be cancelled with the old one; the owner
    has one too.
  - Check: `backend/tests/classes.test.ts`; a component test.
  - Files: `backend/models/profile.ts`, `backend/controllers/classes.ts`,
    a small middleware, the sign-up page, the My kids page.
- [ ] **8. `sign-up-guards`** (M). The bot check and the daily ceiling.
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
- [ ] **9. `grown-up-home`** (S). Where a grown-up lands, and what they
  can't do.
  - Done when: a grown-up who isn't an admin lands on My kids, sees Home,
    Gallery and My kids in the menu, and their attempt to save a sentence
    is refused.
  - Check: `backend/tests/mypage.test.ts`, `client/src/components/NavbarComp.test.tsx`.
  - Files: `backend/controllers/routes.ts`, `client/src/components/NavbarComp.tsx`,
    `client/src/pages/Login.tsx`.
- [ ] **10. `my-kids-page`** (M). The page, from `MyClass.tsx` and the
  slips branch.
  - Done when: with no kids there is one button, "Add a kid"; each kid has
    show secret, "New secret", how many devices know them and "Sign out
    on every device", "Keep this notebook private", print slip;
    "Pick another name" works until the kid's first sign-in; "New code"
    works; each press that breaks an old slip warns first; the honest
    line about Google is there.
  - Check: a component test beside the page; the browser look; a printed
    page read. New QA Wolf flow: a test parent adds a kid and shows the
    secret.
  - Files: `client/src/components/MyClass.tsx` (renamed), a new page under
    `client/src/pages/`, `client/src/api/index.ts`,
    `client/src/theme/paper.css`, `backend/controllers/classes.ts`.
- [ ] **11. `writing-budget`** (S). Daily saves, counted in the database.
  - Done when: a kid past their budget (10 a day; 5 until their family's
    first approved sentence) can't save more that Pacific day and reads
    why; new families together stop at their
    shared cap; other families are untouched.
  - Check: `backend/tests/mypage.test.ts`.
  - Files: `backend/controllers/routes.ts`, `backend/models/class.ts`.

**Checkpoint B:** the owner signs up a second Google account on staging by
hand and adds a kid (success criterion 1).

### Phase 4: The screens kids use

- [ ] **12. `join-screens`** (M). The pop-up for kids.
  - Done when: "I have my slip" is the one coral button and leads through
    code, tap your name (two columns), secret words; "I forgot" says what
    to do; the Welcome page's button follows; the wording test bans "your
    class" and "class code".
  - Check: `client/src/pages/Login.test.tsx`; the browser look, including
    the largest text size. New QA Wolf flow: a kid joins with a slip.
  - Files: `client/src/pages/Login.tsx`, `client/src/api/index.ts`,
    `client/src/theme/paper.css`, `client/src/wording.test.ts`,
    `client/src/components/WelcomeFilm.tsx`.
- [ ] **13. `who-is-writing`** (M). The name buttons and the question.
  - Done when: a device that knows kids shows "Who's writing?" with a
    button each; tapping gets the kid in, after their secret words if
    their notebook is kept private; nobody can forget another kid; after a
    first slip sign-in the question is asked once, its two buttons alike
    and neither coral; "Yes, it's ours" makes the device know the kid;
    "No" or closing it leaves nothing on the device.
  - Check: a component test; the browser look. New QA Wolf flow: two kids
    take turns on one device.
  - Files: `client/src/pages/Login.tsx`, a new component,
    `client/src/api/index.ts`, `client/src/theme/paper.css`.
- [ ] **14. `keep-writing`** (S). A session that runs out never costs a
  sentence.
  - Done when: on a device that knows the kid, a save refused because the
    session ran out goes through with nothing asked; on any other device
    the words stay on the page, the kid is asked for their secret words,
    and the save then goes through; the same holds after "New secret".
  - Check: `client/src/api/interceptors.test.ts`, `client/src/pages/Write.test.tsx`.
  - Files: `client/src/api/interceptors.ts`, `client/src/pages/Write.tsx`.
- [ ] **15. `kid-menu`** (S). What a signed-in kid's menu holds.
  - Done when: it shows the whole picked name, "Let someone else write"
    and "Forget me on this computer" (which asks first); kids have no
    "Log out"; neither ever signs a kid out on another device.
  - Check: `client/src/components/NavbarComp.test.tsx`.
  - Files: `client/src/components/NavbarComp.tsx`.
- [ ] **16. `grown-up-number`** (M). A number from the grown-up.
  - Done when: My kids gives a 6-digit number for the ticked kids, one
    live per family, kept
    scrambled, good for 30 minutes; it is used up in one database step,
    so two devices can't both use it; after 5 wrong tries it is dead and
    My kids says so; a right number works whatever the waits on secret
    words are; the kids' device takes the code and the number and then
    knows those kids for a year from last use; "New secret", "New code"
    and pause kill a live number.
  - Check: `backend/tests/kidLogin.test.ts`, with two requests at once; a
    component test. New QA Wolf flow: a kid joins with a number.
  - Files: `backend/models/class.ts`, `backend/controllers/classes.ts`,
    `backend/controllers/kidLogin.ts`, the My kids page, `client/src/pages/Login.tsx`.

**Checkpoint C:** the owner tries a week of use on staging with two kids
on one device: a slip, tap a name, take turns, forget, come back with a
number, write past the hour.

### Phase 5: The owner's tools, and the end of Google for kids

- [ ] **17. `pause-family`** (M).
  - Done when: each waiting sentence shows a short family tag with "Pause
    this family"; pausing ends the kids' sign-ins everywhere, sets their
    waiting sentences aside so neither the Teacher queue nor Scribbles'
    queue finds them, and makes every way in (slip, tap, number) say why;
    the grown-up can't add kids, renew secrets or get numbers; unpausing
    puts each sentence back exactly where it stood. No file under
    `backend/reviewer/` or `backend/tagger/` changes.
  - Check: `backend/tests/admin.test.ts`, `backend/tests/kidLogin.test.ts`,
    `backend/tests/reviewerQueue.test.ts` (a test only).
  - Files: `backend/models/class.ts`, `backend/models/sentences.ts`,
    `backend/controllers/routes.ts`, `backend/controllers/kidLogin.ts`,
    `client/src/pages/Admin.tsx` (one small part of its own).
- [ ] **18. `remove`** (M).
  - Done when: removing a kid ends their sign-ins and deletes their
    profile, their sentences, the copies of those sentences in the
    reviewer's records, and the likes they gave, freeing a place; a
    worrying sentence the owner hasn't decided stays, cut loose from the
    kid; "Delete my account" removes the family, its kids and the
    grown-up's profile, and that Google account can't sign up again for
    30 days; both ask first.
  - Check: `backend/tests/classes.test.ts`, searching every collection for
    anything left; a component test.
  - Files: `backend/controllers/classes.ts`, `backend/models/profile.ts`,
    the My kids page.
- [ ] **19. `move-students`** (M).
  - Done when: the owner moves a Google student into one of the owner's
    families, one for each home, so two homes have different codes;
    the profile keeps its sentences, likes and seen refreshers and gets a
    `kid-` id, a picked name and secret words; `GID` and `dayKey` are
    rewritten; email, last name and grade are gone; their sign-ins end;
    it is all or nothing, or safe to run again; no document holds the old
    Google id; the teacher, reviewer and tagger queues still find the
    sentences (tests only, their code untouched); an unmoved student
    still signs in with Google as today; "Still signing in with Google"
    lists who is left.
  - Check: a new `backend/tests/moveStudent.test.ts`.
  - Files: `backend/controllers/classes.ts`, the My kids page.
- [ ] **20. `privacy-notice`** (S). A short page for grown-ups, saying
  only what is true when it ships. The owner's lawyer reads it before it
  goes to production.
  - Files: a new page under `client/src/pages/`, the footer.

**Checkpoint D:** every success criterion in the spec is checked off; the
owner decides when to turn `classCodes` on in production.

## Risks

| Risk | How bad | What we do |
|---|---|---|
| The device cookie is a new way in | High | It only ever starts a one-hour session; it carries the kid's sign-in version; task 5 is scanned and tested with forged and stale cookies before any screen uses it. |
| The move rewrites ids on real students' work | High | It comes last, runs with the student there, is all or nothing or safe to re-run, and is tried on staging copies first. |
| Open sign-up invites abuse | Medium | Tasks 3, 8 and 11 land before the flag goes on in production. |
| The bot check needs keys only the owner can make | Low | Asked for before task 8; tasks 1 to 7 don't wait on it. |
| Pausing changes sentences' state to hide them from Scribbles | Medium | A mark says where each stood; a test proves unpause restores it exactly; settled with the owner before task 17. |
| Other sessions change `routes.ts` and the Teacher page | Medium | Small pull requests, rebased often; the Teacher page gets parts of its own. |
| QA Wolf can't use Google | Low | The test parent (task 3); sign-up itself is checked by hand. |

## Open questions

See the spec. One needs the owner before task 17: how pausing keeps
sentences from Scribbles.
