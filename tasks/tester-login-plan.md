# Plan: a tester login for people, on staging and previews

## Size

Big. It changes the test login (`backend/controllers/testLogin.ts`), the
build settings (`client/netlify.toml`), and adds a new screen.

## Goal

A person can sign in on a preview of their own pull request, or on the
staging site, as a tester parent or tester student, without Google. Google won't sign
anyone in on previews, because each preview has a new web address. These
tester accounts are theirs alone: QA Wolf never uses them, so a run never
wipes their kids or sentences partway through a check.

How we'll know it worked after merge:
- On the next pull request's preview, the owner signs in as the tester
  parent, adds a kid, and signs in as that kid.
- On production, `/tester` goes to the home page (as any unknown address
  does) and `POST /api/auth/test` still answers 404.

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

1. **Two tester accounts** in `backend/controllers/testLogin.ts`:
   `tester-parent` and `tester-student`. Their ids start with `test-`, so
   every rule for test accounts covers them. No QA Wolf flow names them.
   They show as "Tester P." and "Tester S." (first name and initial only),
   which needs a first-name parameter on the existing helpers.
   - **No tester teacher** (Audit A, I2). Every test teacher shares one
     queue of all test sentences and may pause any test family
     (`backend/controllers/routes.ts` review queue, `backend/utils/whoMayPause.ts`).
     A tester teacher could approve a QA Wolf student's sentence or pause
     QA Wolf's family in the middle of a run. Neither tester can do that:
     only teachers review and pause. If teacher testing is wanted later, it
     needs its own queue first (the owner's choice 2).
2. **A `/tester` page in the client**, built only for previews and branch
   deploys (the staging site is a branch deploy):
   - `client/netlify.toml` sets `VITE_TESTER_LOGIN = "on"` for the
     `deploy-preview` and `branch-deploy` contexts only.
   - The route and the page load only when that is set. The page is a lazy
     import inside that check, so production's build leaves the page's code
     out entirely.
   - The page holds:
     - a password box, "Tester pass";
     - two buttons: "Sign in as tester parent" and "Sign in as tester
       student";
     - a checkbox, "Start clean", off by default. It removes that tester's
       own sentences and kids first, using `fresh: true`.
   - It sends the pass once, as JSON, to `POST /api/auth/test`, then goes to
     that role's home page. The call lives in the lazy page itself, never in
     `client/src/api/index.ts`, so production's bundle has no `/auth/test`.
   - Plain messages in `role="alert"` for: a wrong or expired pass (401);
     "This tester is still being removed. Check Start clean and try again." (409); "too many
     sign-ins just now, wait a minute" (429, the limit is shared with QA
     Wolf); and "that didn't work, try again" (400 or 500).
   - From the mockup review (Audit B): the "Start clean" help line is tied
     to its checkbox (`aria-describedby`); the alert is cleared and set
     again on each failure, so a second failure is read out too, and the
     pass box gets `aria-invalid` after a 401; pasting the pass works; the
     page title is "Tester sign-in"; both buttons use `aria-disabled` while a
     sign-in is pending, so a double tap sends one request; buttons and the
     box use the app's own focus rings; the card has its own small style (the
     sign-in card's phone rules turn it into a bottom sheet), with its shadow
     color as a new token, `--paper-action-glow`, rather than a raw color.
   - The pass is never saved: not in local storage, the address bar or a
     cookie. The box uses `autocomplete="one-time-code"` (Safari may offer a
     code from a text message there; that's expected and harmless).
   - No link to `/tester` appears anywhere in the app, and `/tester` is not
     added to `pageRoutes` in `client/vite.config.ts` (production has no
     such chunk, so that would break its build).
   - **A warning on the page:** "Only type the pass on the staging site, or
     on a preview of a change you made yourself." (Audit A, I1: a preview runs
     that pull request's own code, so a stranger's pull request could send
     the pass elsewhere.)
3. **Where a person gets a pass:** copy `TEST_LOGIN_SECRET` from QA Wolf
   (Chi Sandbox workspace, staging environment, variables). It lasts up to
   24 hours. No new code, and the key stays only in GitHub and the staging
   backend. (A local "print" mode was dropped after Audit A, N4: it would put
   the key on a laptop and in shell history.)
4. **Docs:** a "Testing by hand" section in `README.md`:
   - where to find the pass, and the page address;
   - the pass never goes in chat, a pull request or an issue (the repo is
     public), and is typed only on staging or a preview of your own pull
     request;
   - what testers can't check: Scribbles never reviews test sentences, no
     refresher opens by itself, and test kids have no writing limit;
   - that QA Wolf's test teacher shares one queue of all test sentences, so a
     QA Wolf run may approve, send back or pause the testers' work partway
     through a check (best to test outside QA Wolf runs);
   - that `VITE_TESTER_LOGIN` must never be set in Netlify's dashboard for
     all contexts, since that would reach production.
5. **An owner check outside the code (Audit A, I1):** in Netlify's
   settings, see whether deploy previews are built for pull requests from
   forks, and turn that off (or accept it in writing here).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Production: `/auth/test` answers 404 | Existing tests in `testlogin.test.ts`, still passing | Yes: the shut-door tests pass (39/39) |
| Production's build has no tester page, words or call (the page's unused `.paper-tester` styles do stay in the CSS: PurgeCSS keeps classes named in `src/`) | A test builds the client twice, clearing `VITE_TESTER_LOGIN` itself: once with it `on`, where `build/` must hold "Tester pass", `tester-parent` and `/auth/test` (so the search is proven to work), and once without, where none of them may appear | Yes: `testerBuild.test.ts` passes, and fails with the guard removed |
| `VITE_TESTER_LOGIN` is set only for previews and branch deploys | A test reads `client/netlify.toml`: only under `[context.deploy-preview.environment]` and `[context.branch-deploy.environment]` | Yes: the netlify.toml test; Audit C checked it fails in `[build.environment]` and production |
| QA Wolf's roles and `fresh: true` work exactly as today, and a person testing can't wipe QA Wolf's data or act as a teacher | Existing test-login tests pass. New tests: a fresh login as `parent` never touches `tester-parent`'s kids, and the reverse; neither tester role is an admin | Yes: 3 new tests in `testlogin.test.ts` |
| Pass rules: format, at most 26 hours, checked in constant time, checked before the rate limit | `testPass.test.ts` unchanged and passing | Yes: unchanged, passing |
| A wrong pass learns nothing (401 whatever the role) | Existing test, plus one with a tester role | Yes |
| Tester accounts get the test-account rules (sentences kept out of real queues and Scribbles) | Tests: `isTestAccount` is true for both ids; a kid added by `tester-parent` gets a `test-kid-` id | Yes: both in the testers' tests |
| The pass is never stored or sent in an address | A client test: after a sign-in, local storage, session storage and `location` hold no pass, and the request is a JSON POST | Yes: `TesterLogin.test.tsx` |
| Google sign-in and kids' badge sign-in unchanged | Existing `Login` tests pass | Yes: client 1023/1023 |
| No QA Wolf flow name changes; no new link in the menus | `NavbarComp` tests unchanged; no headings or buttons renamed | Yes: only a `/tester` route added |
| The page's words pass `wording.test.ts` (checked before building whether it scans every page; if so, the page's words follow it) | `wording.test.ts` | Yes: it scans every page; 16/16 |
| House rules: plain American words, paper.css colors, dark ink on coral, 44px targets, real elements, reduced motion, no surnames | `wording.test.ts`, `contrast.test.ts`, the accessibility auditor, a screenshot at 375 and 1280px | Yes: tests pass, the auditor found 0 important, screenshots at 375, 1280 and 320 |

## Tools

| Job | Tool |
|---|---|
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Mockup | One simple design page (a sign-in card); Audit B by the `accessibility-auditor` agent |
| Build check | A real build of the client both ways (see the list), not only unit tests |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` at high, run by a fresh agent |
| Security | `claude-security` "scan changes" at low (it touches `backend/controllers`), only with the owner's words accepting its time and tokens |

## Not in this plan

- Automated VoiceOver checks (Guidepup): a separate plan, if wanted later.
- A pass for anyone but the owner. Anyone the owner gives a pass to can sign
  in as a tester on staging until it expires. That is the same as today's QA
  Wolf pass.

## The owner's choices

1. **Fork previews:** turn off Netlify previews for pull requests from forks
   (recommended), or keep them and only ever type the pass on staging or your
   own previews.
2. **Teacher testing:** none for now (the plan), or a later plan for a tester
   teacher with its own queue that sees only the testers' sentences and may
   pause only the tester family.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (the plan) | 3 / 7 / 2 | I1: a stranger's preview could take the pass, now a warning on the page and in the README, plus an owner check of fork previews. I2: a tester teacher would share QA Wolf's queue and pausing, now no tester teacher. I3: the build check had no control, now it builds both ways and also searches for `/auth/test`, with the call kept in the lazy page. Nits taken: the netlify.toml test (N1), "goes to the home page" (N2), not in `pageRoutes` (N3), print mode dropped (N4), `one-time-code` (N5), messages for 409, 429, 400 and 500 (N6), what testers can't check (N7). Older: the test-login limit is shared with QA Wolf (O1, now a message); QA Wolf's two test teachers share a queue (O2). |
| 2 | A (the fixes) | 0 / 3 / 0 | I1, I3 and N2–N7 fixed. I2 partly: QA Wolf's test teacher still shares the queue with the testers, now said plainly in the README and the list row reworded. N1 partly: a README line about Netlify's dashboard. New nits taken: the row's wording, plainer words on the page, a note on Safari's code offer. |
| 1 | B (the mockup) | 0 / 8 / 1 | All AA contrast passes; every target 44px or more. Nits taken into item 2: help text tied to the checkbox, the alert set again on each failure plus `aria-invalid`, "Check" not "Tick", focus rings, paste allowed, page title, busy buttons. B's missing alert: moot if A is picked. Older: the card's coral shadow is a raw color used 4 times already; this page reuses the existing card style. The auditor picks A. |
| 1 | C (the code, high) | 0 / 4 / 0 | Nits taken: a test that the same message twice is a new alert (it fails if the clear-first step goes); an `isTestAccount` check for both ids; the plan now says the page's unused styles stay in production's CSS (PurgeCSS keeps classes named in `src/`) and that the card has its own style with a new shadow token. Not taken: pointing the four older raw shadow colors at the token (outside this change). |
| 1 | C (accessibility of the built page) | 0 / 4 / 1 | Nits taken: the page gives the old title back when you leave (with a test), and the pass box points to the error after a wrong pass (with a test). Not taken: "Signing in…" words while busy (it would rename the buttons; the fade and `aria-disabled` stay), and the older shadow colors (as above). Older: after a sign-in, focus isn't moved to the new page's heading, as everywhere in the app. Manual: the repeated alert on VoiceOver. |
| — | Security scan (changes, low) | 0 findings, verified | Nothing to fix. |

## The owner's OKs

- Asked: "Plan tester login", 15 December, in the chat.
- Plan: "Plan OK, scan OK", 15 December, in the chat. Choices: fork
  previews off (the owner changes Netlify's setting), no tester teacher.
- Mockup: two options (A: one button per tester; B: pick, then one button), https://claude.ai/artifact/Um17L16LCUcShmHdpXuz4f. Owner's pick: A ("Build option A", 15 December).
- Security scan: yes ("scan OK", 15 December).
