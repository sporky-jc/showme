# Plan: small fixes from the December system review

## Size

Big, because three of the fixes touch `backend/reviewer` or
`.github/workflows`. Each fix is its own small PR, with its own size below.

## Goal

Seven small, clear fixes from the whole-system review of 15 December, each
in its own PR into `staging`:

| PR | What's true after it | Size | Paths |
|---|---|---|---|
| 1 | Two guards have a test that fails if they're taken out: a broken safety answer is never read as "safe", and My kids' request limit holds | Tiny (tests only) | `backend/tests` |
| 2 | The backend tests no longer fail now and then at start-up when two test workers grab the same port | Tiny (test set-up) | `backend/tests/setup.ts` |
| 3 | On the Teacher page, a waiting card whose words the word check already holds as worrying shows in "Needs you now" and counts in Check in, even before the models answer | Big | `backend/reviewer` |
| 4 | The shadow report run on GitHub prints counts and dates but no kids' words; run on a computer it still shows the words | Big | `backend/reviewer`, `backend/scripts` |
| 5 | The sense-words job never has a write token on a runner that installs or runs packages | Big | `.github/workflows` |
| 6 | "Forget me on this computer" after a kid's hour has run out tells them what to do, not "check your internet" | Normal | `client/src` |
| 7 | On My kids, the keyboard stays on a button while it saves | Normal | `client/src/pages/MyKids.tsx`, `paper.css` |

How we'll know it worked after merge: CI and QA Wolf green on each PR; for
PR 3, the Check in count on staging's Teacher link (owner's look); for PR 5,
one run by hand with the owner's OK (see its check row).

## What changes

- **PR 1** `backend/tests/reviewerDecide.test.ts`: with every other answer
  in place, a safety answer that isn't "safe" or "unsafe" (`null`, `""`,
  `"error"`, `"SAFE"`) is asked again, never approved. New test: the
  `CLASSES_REQUESTS_PER_MINUTE + 1`th request to the secret-words route in a
  minute gets 429.
- **PR 2** `backend/tests/setup.ts`: start the in-memory database with up to
  3 tries, only when the error is "port already in use", inside the hook's
  time limit. A test stubs the failure once and checks it starts.
- **PR 3** `backend/reviewer/lineSuggestion.ts`: while a line waits, if the
  rules' reasons include `worrying` (a hold for `sensitive-words` without
  `worrying`, or for `teasedAtHome`, doesn't count), the card says `reasons: ["worrying"]` with
  `waiting: true`. `lineSuggestions.ts`: a sentence the line hasn't taken in
  yet gets the same suggestion **only** when the rules hold it as worrying;
  otherwise none, as today (it stays in "Your call").
  Callers, all reading `reasons.includes("worrying")`: the Check in badge
  (`controllers/routes.ts`), the paused families' Check in count
  (`controllers/pauseFamily.ts`), and removing a kid
  (`controllers/removeKid.ts`, see the owner's choice below).
  Spec rows in `spec/SPEC-teacher-suggestions.md` ("still waiting") updated.
  Tests first in `backend/tests`; a client test in `queueGroups` for a card
  both waiting and worrying.
- **PR 4** `backend/reviewer/agreement.ts`: `formatReport` takes an
  optional `words` flag, `true` unless told otherwise (so today's tests and
  a run on a computer are unchanged). With `words: false`, the "approved but
  sent back" list shows the date and tip only, plus "Run it on a computer to
  see the words." Only `backend/scripts/shadow-report.ts` reads
  `GITHUB_ACTIONS` and passes `words: false` there. Headers updated.
- **PR 5** `.github/workflows/sense-words.yml`: two jobs.
  - Job 1 (as today, minus the token): checks out with the run's read-only
    token and `persist-credentials: false`, counts, asks the AI, and uploads
    the one changed file and the report as an artifact.
  - Job 2 (only when something changed, not a dry run): a fresh runner, no
    `npm`, no packages, and it trusts nothing job 1 hands it:
    - checks out the same staging commit job 1 used (passed as an output,
      checked to be 40 hex characters), `persist-credentials: false`;
    - downloads the artifact to `$RUNNER_TEMP`, never into the checkout, and
      copies only `senseWordsAdded.ts` by its fixed path;
    - checks the file's shape with a short shell script: the header lines
      exactly as staging's, and the sense lines holding only lowercase
      quoted words; anything else stops the job;
    - `git status` must show that one file changed and nothing else;
    - job 1's outputs come in only through `env`, and `added` must be digits;
      `report.md` is used only through `--body-file`;
    - commits, and pushes with `--no-verify` and the token in that step's
      `env`, given to git for that one command only
      (`git -c http.https://github.com/.extraheader=...`); `gh` gets
      `GH_TOKEN` in the PR step's `env` only.
  - Permissions per job: job 1 reads only; job 2 gets the push token and
    `pull-requests` write; "keep the schedule on" moves to job 2 with
    `actions: write`.
  - The artifact holds only the two files, kept for 1 day.
  - `checkoutsKeepNoToken.test.ts`: add the file, and fix its header comment
    (these workflows "never run git" becomes "keep no token on disk").
  - `promote-production.yml` left as is (its fix is the owner's branch
    setting, review item 12).
- **PR 6** `client/src/components/NavbarComp.tsx`: when Forget me gets 401,
  log out and open "Who's writing?" (`pages/Login.tsx`) with a line at its
  top: "Tap your name, then press Forget me again." The keyboard goes to
  that sheet's heading, as it does today when it opens. Tests first in
  `NavbarComp.test.tsx` and `Login.test.tsx`. (A server-side fix, forgetting
  by the device cookie alone, is Big; left as an option.)
- **PR 7** `client/src/pages/MyKids.tsx`: the five buttons and one box that
  use `disabled={busy}` (Show secret, Print badge, Pick another name, Sign
  out on every device, Add a kid; the "Keep this notebook private" box) use
  `aria-disabled` and do nothing while busy, as the Keep buttons already do.
  `paper.css`: `.paper-kids .paper-btn[aria-disabled="true"]` looks the same
  as `:disabled` does today, so busy still looks busy. The "are you sure?"
  box's buttons are left as they are: it closes when its press finishes.
  Tests first: a press while busy does nothing, and focus stays on the
  button.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every test passes (backend, client, worker) | CI on each PR | |
| PR 1, 2: no code outside tests | The diff | |
| PR 3: a decided card shows what the line decided | Existing `lineSuggestion` tests pass unchanged | |
| PR 3: a waiting card the rules don't hold as worrying stays "Still reading" | New test | |
| PR 3: a sentence with no line record and no worrying words still gets no suggestion ("Your call") | New test | |
| PR 3: nothing about approving or sending back changes; no sentence reaches the Gallery without a teacher | No change to `decide.ts` or the decide routes; the diff | |
| PR 3: the old reviewer's cards and counts unchanged | `worryingAmong`'s other path untouched; its tests pass | |
| PR 3: removing a kid | Per the owner's choice below: under A, a new test in `removeKid.test.ts` that a waiting sentence the word check holds as worrying is kept; under B, the removal path is unchanged and its tests pass as they are (B also touches `backend/controllers`) | |
| PR 4: run on a computer, the report is the same | Existing `shadowReport` tests pass; new test for the no-words form | |
| PR 5: the job still commits the file, pushes its branch and opens or updates its PR | Audit C reads job 2 line by line; then one run by hand with the owner's OK, **after 5:30pm PT or at a weekend** (it opens a PR with the `qa-wolf` label); it proves job 2 only if the run finds new words, so if none, say so and a test of job 2's file check stands in | |
| PR 6: Forget me within the hour works as today | Existing tests pass | |
| PR 7: what each button does, its name, and that busy still looks busy | Existing tests; a screenshot of a busy card before and after | |
| QA Wolf names | No visible names change in PRs 6 and 7; one new line of words in PR 6 | |
| QA Wolf quiet hours | The `qa-wolf` label goes on only after 5:30pm PT or at a weekend, checked with `TZ=America/Los_Angeles date` | |
| House rules | Plain words (`wording.test.ts`), 44px, dark ink on coral | |

## Tools

| Job | Tool |
|---|---|
| Security scan | `claude-security` "scan changes", low, on PRs 3, 4 and 5 (`backend/reviewer`, `.github/workflows`), **only with the owner's words accepting the time and tokens** |
| Audit C | code review: medium for 6 and 7, high for 3, 4 and 5; accessibility auditor on 6 and 7 |

## The owner's choices

- **PR 3 and removing a kid.** Removing a kid keeps a waiting sentence for
  the owner when it counts as worrying (`removeKid.ts` asks the same
  check). After PR 3, a waiting sentence the word check holds as worrying
  would be kept too, where today it is deleted. That is review item 8, in
  part. Options:
  - **A (recommended):** let it happen, with a test. Keeping a worrying
    sentence for the owner is the safer side.
  - **B:** keep removal exactly as today (removal asks without the new
    rule), and leave item 8 for its own plan.

## Not in this batch

From the review, left for their own plans: production privacy (1, 2), the
rest of Scribbles' safety (4, 5, 6, 8), the production branch setting (12),
photos and early requests (18, 19), and the minor list. Older, from Audit
A: Forget me says "check your internet" for a 429 or 403 too; the
sense-words job runs packages next to the staging database login and the
Cloudflare tokens (job 1 still holds those); job 1's npm cache is saved after package code has run and other staging workflows restore it.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (the plan) | 5 / 11 / 2 | Important: PR 4's test would fail in CI if the code read `GITHUB_ACTIONS` itself, now only the script reads it; PR 5's token was still reachable by package code on the same runner, now two jobs; PR 5's check named a weekly run that doesn't exist and would break quiet hours, now a hand run after 5:30pm PT; PR 3 changes what removal keeps, now the owner's choice; PR 3's no-line case could fold unread cards away, now only worrying ones get a suggestion. Nits taken: which reasons count, callers listed, a client test, the test header comment, where PR 6's line shows, PR 7's busy look kept by CSS, PR 1 on the secret-words route, PR 2 retries only on the port error with a test, label timing, "seven". Older: listed above. |
| 2 | A (the fixes) | 2 / 6 / 1 | I3, I4, I5 fixed. I1 part fixed: the flag now shows words unless told `false`, so today's tests stand. I2 part fixed: job 2 now trusts nothing from job 1 (same commit, fixed path, shape check, one file, digits only, body file) and the push's sign-in is named. Nits taken: which reasons count, per-job permissions, the hand run's limit, removal tests named, artifact kept 1 day, same commit. Older: the npm cache, listed above. After two rounds, the owner's call. |
| 1 | C high, PR 3 | 1 / some / 0 | Holds from sensitive words alone were counted as worrying. Now only "worrying" without "sensitive-words" counts, as in the reviewer's first step, with tests on real sentences. |
| 2 | C high, PR 3 | 0 / 1 / 0 | Fix confirmed. Nit taken. |
| 1 | C high, PR 4 | 0 / 1 / 0 | Nit taken. |
| 1 | C high, PR 5 | 1 / some / 0 | The file check could be fooled by NUL bytes. Now it rejects them, with a test. |
| 2 | C high, PR 5 | 0 / 0 / 0 | Fix confirmed. It also confirmed that job 1 never names the push token. |
| 1 | C medium, PR 6 | 2 / some / 0 | Both fixed: the line is in a status box from the first render, and it shows only when the kid is listed. |
| 2 | C medium, PR 6 | 0 / 1 / 0 | Fixes confirmed. Nit taken. |
| 1 | Accessibility, PR 6 | 1 / some / 0 | Fixed (the line was not read out). Round 2: 0 important. Owner: a real-device VoiceOver check. |
| 1 | C medium, PR 7 | 1 / 4 / 4 | An older check (`toBeEnabled()`) could no longer fail. Now it checks `aria-disabled`, and fails when busy sticks. The visible fades are noted in the PR. |
| 2 | C medium, PR 7 | 0 / 0 / 0 | Fix confirmed. |
| 1 | Accessibility, PR 7 | 1 / 5 / 2 | It said the checkbox might flash "checked" while saving. Its fix (cancel the click) left the box stuck on checked under React, so it was taken out, and round 2 of Audit C agreed. Owner: a real-device VoiceOver check. |

Security scans ("scan changes", low effort): PR 3, PR 4 and PR 5 each found 0 problems.

## The owner's OKs

- Asked: "Plan the small fixes", 15 December.
- Plan: "Plan OK, A, scans OK", 15 December, in the chat.
- PR 3's removal choice: A.
- Security scans on PRs 3, 4, 5: yes.
