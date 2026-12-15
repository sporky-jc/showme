# Plan: a tester login for people, on staging and previews

## Size

Big. It changes the test login (`backend/controllers/testLogin.ts`), the
build settings (`client/netlify.toml`), and adds a new screen.

## Goal

A person can sign in on a pull request's preview or on the staging site as
a tester parent, teacher or student, without Google. Google won't sign
anyone in on previews, because each preview has a new web address. These
tester accounts are theirs alone: QA Wolf never uses them, so a run never
wipes their kids or sentences partway through a check.

How we'll know it worked after merge:
- On the next pull request's preview, the owner signs in as the tester
  parent, adds a kid, and signs in as that kid.
- On production, `/tester` shows the normal "page not found" and
  `POST /api/auth/test` still answers 404.

## How it works today

- The staging backend has a hidden test login (`POST /auth/test`) for QA
  Wolf's robots. It needs a pass: a short-lived code signed with
  `TEST_LOGIN_KEY`, which only GitHub's secrets and the staging backend hold.
  On production the door is shut, and the route answers 404.
- Previews and the staging site both send `/api` to the staging backend
  (`client/scripts/use-staging-api.js`), on the page's own address, so a
  login cookie set there works on that preview.
- GitHub keeps a fresh 24-hour pass in QA Wolf's staging environment as
  `TEST_LOGIN_SECRET`, refreshed every few hours.
- QA Wolf's flows sign in as fixed roles (`student`, `admin`, `parent`, and
  so on), often with `fresh: true`, which wipes that account's sentences and
  kids.

## What changes

1. **Three tester accounts** in `backend/controllers/testLogin.ts`:
   `tester-parent`, `tester-teacher`, `tester-student`. They are made the same
   way as the existing test parent, admin and student, so their ids start
   with `test-` and every rule for test accounts covers them. No QA Wolf flow
   names them. They show as "Tester P.", "Tester T." and "Tester S.", first
   name and initial only, never a surname.
2. **A `/tester` page in the client**, built only for previews and branch
   deploys (the staging site is a branch deploy):
   - `client/netlify.toml` sets `VITE_TESTER_LOGIN = "on"` for the
     `deploy-preview` and `branch-deploy` contexts only.
   - The route and the page load only when that is set. The page is a lazy
     import inside that check, so production's build leaves the page's code
     out entirely.
   - The page holds:
     - a password box, "Tester pass";
     - three buttons: "Sign in as tester parent", "Sign in as tester
       teacher", "Sign in as tester student";
     - a checkbox, "Start clean", off by default. It removes that tester's
       own sentences and kids first, using `fresh: true`.
   - It sends the pass once, as JSON, to `POST /api/auth/test`, then goes to
     that role's home page. On a wrong or expired pass it says so in
     `role="alert"`.
   - The pass is never saved: not in local storage, the address bar or a
     cookie. The browser's password manager is told not to offer to save it.
   - No link to `/tester` appears anywhere in the app.
3. **Where a person gets a pass** (the owner's choice, below):
   - **A:** copy `TEST_LOGIN_SECRET` from QA Wolf: Chi Sandbox workspace,
     staging environment, variables. It lasts up to 24 hours. No new code.
   - **B:** if the owner keeps `TEST_LOGIN_KEY` in a password manager, run
     `node .github/scripts/test-login-pass.mjs print` on their own computer.
     This would be a new mode that prints a 12-hour pass to the screen and
     refuses to run inside GitHub Actions, so a pass can't land in the public
     logs.
4. **Docs:** a "Testing by hand" section in `README.md` covering where to
   find the pass, the page address, and that the pass must never go in chat,
   a pull request or an issue, because the repo is public.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Production: `/auth/test` answers 404 | Existing tests in `testlogin.test.ts`, still passing | |
| Production's build has no tester page or its words | A test builds the client without `VITE_TESTER_LOGIN` and searches `build/` for "Tester pass" and "tester-parent": none found | |
| QA Wolf's roles and `fresh: true` work exactly as today | Existing test-login tests pass. A new test: a fresh login as `parent` never touches `tester-parent`'s kids, and the reverse | |
| Pass rules: format, at most 26 hours, checked in constant time, checked before the rate limit | `testPass.test.ts` unchanged and passing | |
| A wrong pass learns nothing (401 whatever the role) | Existing test, plus one with a tester role | |
| Tester accounts get the test-account rules (sentences kept out of real queues and Scribbles; the tester teacher sees only test accounts' sentences) | Tests: `isTestAccount` is true for all three ids; the tester teacher's review queue holds only test sentences | |
| The pass is never stored or sent in an address | A client test: after a sign-in, local storage, session storage and `location` hold no pass, and the request is a JSON POST | |
| Google sign-in and kids' badge sign-in unchanged | Existing `Login` tests pass | |
| No QA Wolf flow name changes; no new link in the menus | `NavbarComp` tests unchanged; no headings or buttons renamed | |
| House rules: plain American words, paper.css colors, dark ink on coral, 44px targets, real elements, reduced motion, no surnames | `wording.test.ts`, `contrast.test.ts`, the accessibility auditor, a screenshot at 375 and 1280px | |

## Tools

| Job | Tool |
|---|---|
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Mockup | One simple design page (a sign-in card); Audit B by the `accessibility-auditor` agent |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` at high, run by a fresh agent |
| Security | `claude-security` "scan changes" at low (it touches `backend/controllers`), only with the owner's words accepting its time and tokens |

## Not in this plan

- Automated VoiceOver checks (Guidepup): a separate plan, if wanted later.
- A pass for anyone but the owner. Anyone the owner gives a pass to can sign
  in as a tester on staging until it expires. That is the same as today's QA
  Wolf pass.

## The owner's choices

1. Where a person gets a pass: **A** (copy it from QA Wolf, no new code) or
   **B** (a local `print` mode, for owners who keep the key).
2. Should the tester teacher be an admin (it sees the review page, but only
   test sentences), like QA Wolf's test admin? The plan says yes.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Asked: "Plan tester login", 15 December, in the chat.
- Plan:
- Mockup:
- Security scan:
