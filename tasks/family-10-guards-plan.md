# Plan: sign-up guards (task 10 of the family plan)

The next session reads this first (see `.claude/playbook.md`).

## Size

Big, because it changes sign-up on the server (`backend/controllers`), a
workflow's secrets (`.github`), and two screens (the sign-up step and the
owner's settings on the Teacher page).

## Goal

A new family can only be made by a person, and only so many a day:

- **A daily ceiling** on new sign-ups (50 to start), counted in the
  database by Pacific day. Past it, sign-up is refused until the next
  day, one log line says so, and the Teacher page shows it. The owner
  changes the number there, with no deploy.
- **A bot check** (Cloudflare Turnstile) on the grown-up sign-up step
  only, never on a page a kid uses. The server refuses to make a new
  account without a passed check.
- One account that signs up, deletes and signs up again can't use the
  ceiling up (spec, check 17).

How we'll know it worked after merge, by hand (QA Wolf can't use Google):

- 10a, on staging: the owner's panel shows "New sign-ups today"; with
  the ceiling set to 0, a new Google account is refused with the day's
  words; set back to 50, it gets in and the count goes up by one.
- 10b, on staging, after the backend's deploy: the sign-up step shows
  the check, then Google's button, and a new account gets in.

## Two pull requests

| | What | Needs from the owner |
|---|---|---|
| **10a** | The daily ceiling: the count, the refusal, the log line, the owner's setting and the Teacher page | Nothing |
| **10b** | The bot check: the server's check, the widget on the sign-up step, the keys' path, the Privacy page | Two Turnstile widgets and their keys in GitHub, **before it merges** (below) |

10a goes first: it needs no key, and it is the guard that still holds
if the bot check is ever down. The family plan's box for task 10 stays
unticked until 10b is in (its Privacy change is in 10b).

## What changes

### 10a, the ceiling

- `backend/models/signUpDay.ts` (new): one small record for each Pacific
  day: the day, how many new sign-ups, and when the log line was
  written. Counts only: no ids and no emails. Old records are deleted by
  themselves (choice 5).
- `backend/models/ownerSettings.ts`, `backend/controllers/ownerSettings.ts`,
  `backend/contract/api.ts`: a new setting, `signUpCeiling` (a whole
  number, 0 to 500, 50 when never set; 0 closes sign-up). The owner's
  answer also gives today's count. Only the owner can read or change it.
  A change that names only the old settings, or only the ceiling, works.
- `backend/controllers/auth.ts`: only on the path that makes a **new**
  grown-up account, after every other check has passed, take one place
  from that day's count:
  - First make sure the day's record is there (starting at 0). Then, in
    one database step, add one only if the count is under the ceiling.
    So a ceiling of 0 lets nobody in, a full day reads as full (429 and
    the day's words, never a 500), and requests that arrive together
    can't go past the ceiling.
  - If the account then isn't made (two requests for the same account at
    once, an email another profile holds, or a fault), the place is
    given back to the day it was taken from, never below 0.
  - If the server dies between taking the place and making the account,
    that place is lost until midnight. Accepted: it can only make the
    day a little tighter.
- The log line: one warn line at the **first refusal** of a Pacific day,
  counts only (`signUpCeiling: "reached"`, the count and the ceiling).
  One a day at most, also when the owner raises the number and it fills
  again.
- `client/src/components/OwnerSettings.tsx`: a new row for the owner,
  shown only while family sign-up is on: "New sign-ups today: 3 of 50",
  a number box with a real `<label>`, and a "Save" button. When the day
  is full it says so. The panel still shows against a server that
  doesn't know the new setting yet (the row is left out).
- `client/src/pages/Login.tsx`: nothing new; the step already shows the
  server's words when it is refused.
- `client/src/pages/Privacy.tsx`: no change in 10a (a count is not about
  anyone). Checked by the page's snapshot staying as it is.

What is counted is new sign-up accounts. A teacher's first family, the
owner's extra homes and test accounts are not sign-ups and aren't
counted.

### 10b, the bot check

- **Both keys come from the server's settings.** Each site (staging,
  production) has its own widget. Its two keys are GitHub secrets,
  written into the server's settings on a deploy: `STAGING_TURNSTILE_SITE_KEY`
  and `STAGING_TURNSTILE_SECRET_KEY` for staging, `TURNSTILE_SITE_KEY`
  and `TURNSTILE_SECRET_KEY` for production. The server gives the site
  key (not a secret) to the page in its `/features` answer. So the two
  keys always go live together, nothing is set in Netlify, and the page
  knows from the server whether a check is on.
- `backend/config/features.ts`, `backend/routes/routes.ts`, the
  `Features` part of `backend/contract/api.ts`, `client/src/reducers/features.ts`,
  `client/src/features.ts` and their tests: the `/features` answer holds
  only on-or-off values today, so the site key gets its own place in
  the answer and in the page's state. A page built before 10b ignores
  it.
- **Family sign-up on, but no site key in the answer** (the minutes
  after a merge, when the site is built before the server; a failed
  deploy; an older server): the sign-up step shows "Sign-up isn't open
  right now." and no Google button.
- `.github/scripts/reviewer-env.sh` and both deploy workflows: write the
  two keys, shape checked, never printed. **With family sign-up on, a
  deploy fails when either key is missing or in the wrong shape**, as it
  does for the test login's key. The script also refuses Cloudflare's
  published test keys, on both sites (a local run doesn't use the
  script). The script's header, which says a deploy never fails for it,
  changes to match.
- `backend/controllers/turnstile.ts` (new): asks Cloudflare whether the
  check's token is good, with a 5-second limit. It sends the token and
  the secret key only: no internet address and nothing about the
  account. It takes the answer as passed only when Cloudflare says so
  and the answer's action is "sign-up".
- `backend/controllers/auth.ts`, `backend/contract/api.ts`: the sign-up
  request may carry the token (a request without one still parses, so a
  tab on the old site gets the right words). On the new-account path,
  after the box and the "deleted not long ago" checks and before the
  ceiling is touched (so a bot can't use the day up):
  - no token, or a failed check: 403 and the check's words;
  - Cloudflare says the secret or the key is wrong (a well-shaped key
    from the wrong widget): that is the server's fault, not the
    person's: 503, "Sign-up isn't open right now.", and an error line;
  - Cloudflare not answering: 503 and "try again in a minute";
  - the server has no keys: 503, "Sign-up isn't open right now.", and an
    error line in the log that says why. There is no "off" setting: the
    check can't be skipped anywhere. Tests stub the check; a local run
    uses Cloudflare's test keys.
  - An account that already exists signs in as today, with no check.
    With family sign-up off, nothing here runs.
- A 503 is an error line in the log, on purpose: it means sign-up is
  shut and the owner should know.
- One passed check may serve a few requests sent at the same moment
  (Cloudflare says its reuse check takes a few seconds to settle).
  Accepted: the ceiling still bounds it.
- `client/src/turnstileScript.ts` (new) and `client/src/pages/Login.tsx`:
  - Cloudflare's script loads only on the sign-up step, only once the
    box is ticked, the same way Google's does. The check shows first;
    Google's button shows once it has passed.
  - The token lasts 5 minutes. When it runs out the check runs again by
    itself, and the page sends whichever token is newest when Google
    answers. After a refusal the check starts again.
  - The widget is taken off the page when the step is left. (The script
    itself stays in the tab until a reload, as Google's does today.)
  - Size: the wide widget needs 300px. Where the sign-in card has less
    room inside than that (screens under about 348px wide; 272px of
    room at 320), the small one (150 by 140) is used. The choice is made
    from the card's own width. Checked at 320px wide and with text at
    200%.
  - If the script can't load, or the widget itself reports a fault, the
    step says so, with a way to try again.
  - Each site's hostname is held by its own widget, so the server
    doesn't check the hostname again.
- **Before 10b merges, a named stop:** with the keys in GitHub, run the
  staging workflow by hand on 10b's branch (on the owner's go-ahead). It
  deploys that branch's server to staging with the real keys, so a
  mistyped key fails there and not after the merge, and the built step
  can be tried on staging. The step can't be tried on the pull
  request's preview: previews are on neither widget.
- `client/src/pages/Privacy.tsx` and its snapshot: the Cloudflare line
  gains the check (choice 9).
- `client/netlify.toml`: no change (the site sets no rule yet about
  which scripts may load).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Someone who already has an account signs in exactly as today: no check, no count | Existing sign-in tests in `auth.test.ts` and `grownUpSignUp.test.ts` keep their expectations (10b adds a check stub to the second file's set-up, nothing else); a new test: a sign-in writes no day record and asks Cloudflare nothing | |
| With family sign-up off (production today): no count, no check, no script, and a new Google account is made as today | The classCodes-off tests pass with no edit; a new test: no day record, Cloudflare not asked | |
| Kids' sign-in (badge, number, tap), the "google" step for a known account, and every page a kid uses: no check, no Cloudflare script | New tests in `Login.test.tsx`: the script is asked for only on the sign-up step after the tick | |
| An unknown account that didn't ask to sign up still gets the "no account" words first | The existing test passes with no edit | |
| Test accounts and the test login: untouched | `backend/tests/testlogin.test.ts` passes with no edit; a new test: a test parent's family is made with the ceiling at 0 | |
| The other refusals keep their order and words: the box, "deleted not long ago", "being deleted" | Their tests in `grownUpSignUp.test.ts` keep their expectations; in 10b the file's set-up gains a passing check stub, and that is the only edit to them | |
| A just-deleted account that tries again takes no place (check 17) | A new test: delete, try again, refused with the 30-day words, the day's count unchanged | |
| A sign-up request with no check token still parses | A new contract test | |
| The owner's other settings, who may use them, and the panel against an older server | `ownerSettings.test.ts`, `OwnerSettings.test.tsx` pass with no edit; new tests for a change that names only old settings, one that names only the ceiling, and an answer without the new field | |
| The on-or-off values in `/features` read the same, also to a page built before 10b | The features tests on both sides pass with no edit; a new test: the old reducer's view of the new answer | |
| Nothing new is stored about a person: the day's record holds counts only; no internet address is kept or sent | A test reads the saved record's fields; a test reads what is sent to Cloudflare | |
| The request log gains no email, token or key | A test reads the log lines of a refused and a passed sign-up | |
| Names QA Wolf uses | I compare every name in the diff's screens with the names before; each pull request lists new and changed ones. Known now: after the tick, Google's button comes after the check (10b), and one client test changes for it | |
| The Privacy page stays true | 10a: snapshot unchanged. 10b: the new lines, snapshot updated on purpose | |
| House rules: plain words, American spelling, tokens, 44px targets, real `<label>` and `<button>` | `wording.test.ts`, `contrast.test.ts`, a look at both screens on a phone and a desktop | |

## Choices for the owner

1. **The words when the day is full** (a grown-up reads them on the
   sign-up step). My pick: "Sign-up is full for today. Please come back
   tomorrow."
2. **The words when the check fails.** My pick: "We couldn't check that
   you are a person. Please try again." When Cloudflare doesn't answer:
   "That didn't work. Please try again in a minute." When the server has
   no keys: "Sign-up isn't open right now."
3. **How you are told.** The spec says "the owner is told". My pick: the
   Teacher page's panel says "Sign-up is full for today", and one warn
   log line is written that you can set a Google alert on (as with the
   Scribbles watch). The app sends no email, so nothing reaches you by
   itself unless you set that alert. Or: also show it in the menu's
   badge.
4. **The ceiling's range.** My pick: 0 to 500, and 0 means sign-up is
   closed for now. 50 until you change it.
5. **How long a day's count is kept.** My pick: 60 days, then it is
   deleted by itself. It holds two numbers and a time.
6. **A place is given back** if the account wasn't made after all. A
   family deleted later doesn't give its place back.
7. **The bot check has no "off".** The spec says sign-up refuses
   without the check. So 10b can only merge once staging's two keys are
   in GitHub; from then on a deploy fails if a key is missing or wrong.
   The other way (leave the check off on staging until the keys come)
   would let 10b merge sooner, but a mistyped key would then turn the
   check off without a sound. My pick: no "off".
8. **The Turnstile widgets** (needed before 10b merges; a new outside
   service and four new GitHub secrets, so this is yours to say yes
   to). In Cloudflare's dashboard: Turnstile, "Add widget", mode
   "Managed", twice:
   - Staging: hostname `staging--show-me-not-tell.netlify.app`. Its keys
     go in GitHub as `STAGING_TURNSTILE_SITE_KEY` and
     `STAGING_TURNSTILE_SECRET_KEY`.
   - Production: the production site's hostname. Its keys go in GitHub
     as `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
   - Two widgets, so a key that leaks from staging is not production's.
   - This changes the family plan a little: it said "two keys in
     GitHub"; it is two for each site.
   - Preview sites (`deploy-preview-…`) are not on either widget, so
     sign-up can't be tried on a preview, only on staging. (Listing
     `netlify.app` itself would let any Netlify site use the widget.)
   - Free plan, from Cloudflare's docs: up to 20 widgets, 10 hostnames
     each, no limit on checks.
9. **The Privacy page's new line, and what we don't know.**
   - My pick, under "Other companies": "Cloudflare: computer models may
     run there. The sign-up page asks Cloudflare to check that you are a
     person. For that, your browser talks to Cloudflare, which sees your
     internet address and facts about your browser."
   - Cloudflare's docs say the check reads "signals about the visitor or
     browser" and doesn't read form entries. They don't say whether it
     keeps anything in the browser, and they say nothing about sites for
     children. Cloudflare's Turnstile privacy page and its terms could
     not be opened from here. So the page would not say what the check
     keeps in the browser, either way.
   - This is the spec's open question 3, still open. The check is on the
     grown-up step only. Your call: build 10b on this footing with the
     lawyer reading before production (my pick), or wait until you or
     the lawyer have read Cloudflare's Turnstile privacy page.
   - Cloudflare says the widget meets WCAG 2.2 AA.

## Found on the way (not fixed here)

- The sign-in address on the server has no limit on how often it can be
  asked. 10b adds a call to Cloudflare on the new-account path, which is
  reached only with a real Google token.
- A new grown-up whose email another profile already holds gets a
  server fault, not a kind refusal. 10a gives the place back in that
  case, and leaves the fault as it is.
- Google's script stays in the tab after sign-in, on the pages a kid
  then uses. Cloudflare's would do the same.

## Security scan

Both pull requests change `backend/controllers` (sign-up), and 10b
changes a workflow's secrets. Each needs "scan changes" at `low` before
a merge, with the result in the pull request. A scan runs only on the
owner's own words accepting the time and tokens.

## Tools

| Job | Tool |
|---|---|
| Plan | `planning-and-task-breakdown`, written to this file |
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Mockup | A design page: the owner's row (10a), and the sign-up step with the check (10b) |
| Audit B, and the built screens | `accessibility-auditor` agent |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review`, run by a fresh agent (high) |
| Security | `claude-security` "scan changes", low, each pull request |
| Check a screen | the `run` skill and a screenshot |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (the plan) | 5 / 12 / 3. Important, all in the bot check: one secret name for two widgets; the page with no site key was not defined, and the two keys could go live apart; the widget doesn't fit a 320px phone; "off on staging" was decided without the owner and had no end; an offer to make the widgets claimed I wouldn't see the secret. Nits: the token's 5 minutes; three traps in the ceiling's database step; rows that couldn't be checked or were missing; no test named for check 17; the log line loosely defined; the owner's row on production; Privacy guesses; the split's box. Older: no limit on the sign-in address; an email clash is a fault; Google's script stays loaded. | All taken. The server now gives the page the site key, so both keys go live together and each site has its own pair; the small widget on narrow phones; no "off" at all, put to the owner as choice 7; the offer is gone. The ceiling's step is spelled out; the rows are fixed and added; the Privacy line no longer guesses, and the open question is put to the owner. |
| 2 | A (fixes only) | 0 / 6 / 0. Fifteen of seventeen fixed, two partly. The new design holds against the code. Nits: the `/features` work wasn't listed; the step with sign-up on and no site key was undefined; a well-shaped key from the wrong widget would blame the person; the script can't tell the two sites apart; nothing proved the keys before the merge; the widget's size rule had no number and its own fault had no words. | All taken into the plan above. Not audited again (the playbook stops at two rounds); Audit C reads the built code. |
| 1 | B (10a's mockup: layouts A, B, C) | 7 / 5 / 1, mostly things the build must do. All layouts: no words for a bad number; "full, opens again tomorrow" is untrue at a ceiling of 0; the notice must be plain text and Save must speak through the page's polite line; focus sent to the box can land under the phone's bottom menu. B: breaks at 320px, and its buttons say too little. C: focus is lost three times unless moved. Nits: Save coral only when the number is new; the hint tied to the box and before Save; the house focus ring; a real form so Enter saves. The auditor's pick: A. | My pick is A too. Taken into the build: words for a bad number, a third state "Sign-up is closed" at 0, plain notice, the polite line after Save, room above the phone's menu, and each nit. |
| 1 | C (10a's code, high) | 0 / 9 / 2. Nothing important; 23 server and 9 client changes tried against the tests. Nits: a try at midnight could read the clock three times; a failed give-back hid the first fault; a ceiling of 0 wrote the "full" warn line each day; one test's fixed day was today; no test read the log line of a sign-up that works; a pasted number with a space was refused; the test-parent row is held by code, with a weak new test; a few changes no test catches (the 60-day clean-up, a give-back after a fault that isn't a clash). Older: the sign-in address has no ask limit; a fault after the account is made leaves no family. | Taken: one clock reading; the give-back can't hide the fault; **no warn line while the ceiling is 0** (closed on purpose isn't news; this narrows the plan's "first refusal of a day"); the test's day; the log test; spaces trimmed. Left: the weak test-parent test and the uncaught changes (small), and the two older ones (already in "Found on the way"). No round 2: nothing important. |
| 1 | C (10a's row, accessibility) | 1 / 7 / 3. Important: on a phone, new words after a save pushed the box or Save under the bottom menu. Nits: the bad-number words stayed until the next Save, and were silent on a second bad Save; the polite line didn't say when a new number made today full; "Saving…" looks like a live button; today's count isn't in the box's description. Older: the switch above is partly under the menu at 320 wide; the two switches drop the keyboard's place while saving; the bottom menu overflows at 320 wide with 200% text. | The important one fixed (the keyboard's place is scrolled back into view after every answer) and checked with the auditor's own script at 320 and 390 wide: box and Save stay clear of the menu. Three nits fixed with tests. The rest left; the older ones are not this change's. |
| 1 | Security scan of 10a (scan changes, `low`, at `dc8dbac`) | 0 findings; 9 changed files read, result verified | Put in pull request 414; the report folder is not committed. |
| | After merge (10a) | Merged as #414 (`cdee645`). Staging checks green, with the QA Wolf staging run. | The owner's panel and a refused sign-up at a ceiling of 0 are the owner's to check by hand (they need the owner's login and a new Google account). |
| 1 | B (10b's mockup: layouts A, B, C of the sign-up step) | 9 / 8 / 4. Pick: B, with A's line before the check and our own words when it passes. Important: A loses the keyboard's place when the check is removed, jumps on a narrow phone and can't renew after 5 minutes; B has no words of ours for a pass; C must be a real list and is cramped at 320 wide. All layouts: "Try again" goes away when pressed, so the keyboard's place must move; a second failure must be said again; when the check runs out, Google's button stays and the sign-in waits for a fresh check; a used check is reset before the next try; the box's size comes from the measured width (also at 400% zoom). Older: nothing is said when the tick brings Google's button; Google's button is 40px tall; "tick" is British usage. | An improved B drawn and shown to the owner as the pick. The "must do" list goes into the build. "Tick" left as it is (existing words and a QA Wolf name). |
| 1 | C (10b's code, high) | 0 / 14 / 2. Approved; 20 server and 30 client changes tried against the tests. Nits: a JSON `null` from Cloudflare gave a server fault (nothing was made); a failed check logged no reason; a swapped pair of keys passed the deploy's shape check; the deploy error didn't say which key; the Privacy page's date; "Signing you in…" could sit while Cloudflare waits for a press; a count that did nothing; the widget's size is measured once; the script couldn't be asked for again when it loaded empty; a too-long token gets the Google words; no doc for a local run's keys; whether Cloudflare's test keys hand back the "sign-up" action is unknown from here; some changes no test catches. Older: one My kids test failed once in three runs; the two in "Found on the way". | Taken: the `null` answer, the reason in the log (never the token), swapped keys refused and the wrong key named, the date, the held words ("One more moment. Finish the check above to go on."), the count removed, the script retry, and tests for these plus the keyboard's move to "Try again". Left: the widget's size after a turn of the phone, the too-long token's words, the local-run doc, the 5-second limit's test. The test-key question is answered at the staging try-out with real keys. No round 2: nothing important. |
| 1 | C (10b's step, accessibility) | 1 / 6 / 3. Important: a check that failed after it had passed left "That worked" and Google's button up, and a press on Google could wait for good. Nits: the pass words can be below the fold on a short screen; the widget's size is measured once; the held line is a new status box each time; "That worked" sits above a server refusal; the "isn't open" line wasn't what focus reads; the failure words weren't centered. Older: focus drops when Google's button is hidden; focused text lines show no ring; a small link behind the dialog. | The important one fixed with a test (a failure takes back the words, Google's button and a held answer, and the keyboard goes to "Try again"). Taken: the scroll into view, the centered words, the "isn't open" line first. Left: the rest. Cloudflare's own widget (its small box, its frame's name, its motion) and Google's 40px button are theirs; a real screen reader pass is still to do by hand. |
| 1 | Security scan of 10b (scan changes, `low`, at `018230a`) | 0 findings; one reader over the 28 changed files, about 10 seconds; result verified | Put in pull request 416, with a note that it was a light read; the report folder is not committed. |

## The owner's OKs

- Plan: December 9 (Pacific), in chat: "Plan 10 OK", with my picks for choices 1 to 9. The widgets and keys (choice 8) are the owner's to make before 10b merges.
- Mockup: December 10 (Pacific December 9), in chat: "Build layout A" (10a's row). December 10 (Pacific), in chat: "Build improved B" (10b's sign-up step).
- Keys: December 11 (Pacific), in chat: "keys are in" (the two Turnstile widgets made, four secrets added in GitHub).
- Merge: December 11 (Pacific), in chat: "Merge 416". 10b merged into `staging` as #416 (`0b7da1b`). A by-hand run from the branch deploys only the server, so the try-out on staging moved to after the merge.
