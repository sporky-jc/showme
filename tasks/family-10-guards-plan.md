# Plan: sign-up guards (task 10 of the family plan)

The next session reads this first (see `.claude/playbook.md`).

## Size

Big, because it changes sign-up on the server (`backend/controllers`), a
workflow's secrets (`.github`), and two screens (the sign-up step and the
owner's settings on the Teacher page).

## Goal

A new family can only be made by a person, and only so many a day:

- **A daily ceiling** on new families (50 to start), counted in the
  database by Pacific day. Past it, sign-up is refused until the next
  day, one log line says so, and the Teacher page shows it. The owner
  changes the number there, with no deploy.
- **A bot check** (Cloudflare Turnstile) on the grown-up sign-up step
  only, never on a page a kid uses. The server refuses to make a new
  account without a passed check.
- One account that signs up, deletes and signs up again can't use the
  ceiling up (spec, check 17).

How we'll know it worked after merge: on staging, the owner's panel shows
"New families today"; with the ceiling set to 0 a new Google account is
refused with the day's words; with the keys in place a sign-up shows the
check and goes through. Sign-up is checked by hand (QA Wolf can't use
Google).

## Two pull requests

| | What | Needs from the owner |
|---|---|---|
| **10a** | The daily ceiling: the count, the refusal, the log line, the owner's setting and the Teacher page | Nothing |
| **10b** | The bot check: the server's check, the widget on the sign-up step, the keys' path, the Privacy page | A Turnstile widget and its two keys (below) |

10a goes first: it needs no key, and it is the guard that still holds
if the bot check is ever down.

## What changes

### 10a, the ceiling

- `backend/models/signUpDay.ts` (new): one small record for each Pacific
  day: the day, how many new families, and when the log line was written.
  It holds counts only: no ids and no emails. Records older than 60 days
  are deleted by themselves.
- `backend/models/ownerSettings.ts`, `backend/controllers/ownerSettings.ts`,
  `backend/contract/api.ts`: a new setting, `signUpCeiling` (a whole
  number, 0 to 500, 50 when never set; 0 closes sign-up). The owner's
  answer also gives today's count. Only the owner can read or change it,
  as with the other settings.
- `backend/controllers/auth.ts`: only on the path that makes a **new**
  grown-up account, after every other check has passed: take one place
  from today's count, in one database step that can't go past the
  ceiling even when requests arrive together. No place: refuse (429)
  with the day's words. If the account then isn't made (two requests for
  the same account at once, or a fault), the place is given back.
- One warn log line the first time a day's ceiling is reached, counts
  only (`signUpCeiling: "reached"`, the count and the ceiling), so an
  alert can be set on it.
- `client/src/components/OwnerSettings.tsx`: a new row for the owner:
  "New families today: 3 of 50", a number box with a real `<label>`, and
  a "Save" button. When the day is full it says so.
- `client/src/pages/Login.tsx`: nothing new; the step already shows the
  server's words when it is refused.
- `client/src/pages/Privacy.tsx`: no change in 10a (a count is not about
  anyone). Checked by the page's snapshot staying as it is.

### 10b, the bot check

- `backend/controllers/turnstile.ts` (new): asks Cloudflare whether the
  check's token is good (their "siteverify" address), with a 5-second
  limit. It sends the token and the secret key only: no internet address
  and nothing about the account.
- `backend/controllers/auth.ts`, `backend/contract/api.ts`: the sign-up
  request carries the token. On the new-account path, before the ceiling
  is touched (so a bot can't use the day up): no token or a failed check
  is refused (403); Cloudflare not answering is refused too (503, "try
  again"). An account that already exists signs in as today, with no
  check.
- When the secret key is not set: on the staging project the check is
  off (so staging keeps working until the keys are in); anywhere else a
  new account is refused. Production can't open sign-up without the
  check.
- `client/src/turnstileScript.ts` (new) and `client/src/pages/Login.tsx`:
  Cloudflare's script loads only on the sign-up step, only once the box
  is ticked, the same way Google's does. The check shows first; Google's
  button shows once it has passed. After a refusal the check starts
  again. If the script can't load, the step says so.
- `.github/scripts/reviewer-env.sh`, both deploy workflows: one new
  secret, `TURNSTILE_SECRET_KEY`, written the way the others are (shape
  checked, never printed).
- The site key is not a secret. It goes in Netlify's settings as
  `VITE_TURNSTILE_SITE_KEY`, beside the Google one (the family plan said
  "two keys in GitHub"; only the secret goes there).
- `client/src/pages/Privacy.tsx` and its snapshot: the Cloudflare line
  gains the check; "On your device" gains a line for what the check may
  keep in the browser. The words are in "Choices" below.
- `client/netlify.toml`: no change (the site sets no rule yet about
  which scripts may load).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A grown-up or Google student who already has an account signs in exactly as today: no check, no count | `backend/tests/auth.test.ts`, `grownUpSignUp.test.ts`: existing sign-in tests pass unchanged | |
| With family sign-up off (production today), nothing changes: no count, no check, no script | The existing classCodes-off tests pass unchanged; a new test that the day's record is never written | |
| Kids' sign-in (badge, number, tap) and every page a kid uses: no check, no outside script | `Login.test.tsx` "Google's script" tests, and a new one: Cloudflare's script isn't asked for on any step but sign-up | |
| Test accounts and the test login: untouched by the ceiling and the check | `backend/tests/testLogin.test.ts` passes unchanged; a test parent's family is made with the ceiling at 0 | |
| The other refusals keep their order and words: the box, "deleted not long ago", "being deleted" | `grownUpSignUp.test.ts` passes unchanged but for a passing check stub | |
| The owner's other settings, and who may use them | `ownerSettings.test.ts`, `OwnerSettings.test.tsx` pass unchanged | |
| Nothing new is stored about a person: the day's record holds counts only; no internet address is kept or sent | A test reads the saved record's fields; a test reads what is sent to Cloudflare | |
| The request log gains no email, token or key | A test reads the log lines of a refused and a passed sign-up | |
| Existing names QA Wolf uses | New names listed in each pull request | |
| The Privacy page stays true | 10a: snapshot unchanged. 10b: the new lines, snapshot updated on purpose | |
| House rules: plain words, American spelling, tokens, 44px targets, real `<label>` and `<button>` | `wording.test.ts`, `contrast.test.ts`, a look at both screens on a phone and a desktop | |

## Choices for the owner

1. **The words when the day is full** (a grown-up reads them on the
   sign-up step). My pick: "Sign-up is full for today. Please come back
   tomorrow."
2. **The words when the check fails.** My pick: "We couldn't check that
   you are a person. Please try again." And when Cloudflare doesn't
   answer: "That didn't work. Please try again in a minute."
3. **How you are told.** The spec says "the owner is told". My pick: the
   Teacher page's panel says "Sign-up is full for today", and one warn
   log line is written that you can set a Google alert on (as with the
   Scribbles watch). The app sends no email, so nothing reaches you by
   itself unless you set that alert. Or: also show it in the menu's
   badge.
4. **The ceiling's range.** My pick: 0 to 500, and 0 means sign-up is
   closed for now (a switch you may want one day). 50 until you change
   it.
5. **A place is given back** if the account wasn't made after all. A
   family deleted later doesn't give its place back (a place is for a
   sign-up that day, and a deleted account can't sign up again for 30
   days anyway).
6. **Where the check sits.** My pick: tick the box, then the check, then
   Google's button. The check mostly passes by itself with no puzzle.
7. **The Turnstile widget** (needed before 10b can be tried on
   staging). In Cloudflare's dashboard: Turnstile, "Add widget"; mode
   "Managed"; hostnames as in the note below. Then:
   the **secret key** goes in GitHub as the secret
   `TURNSTILE_SECRET_KEY`; the **site key** goes in Netlify's
   environment variables as `VITE_TURNSTILE_SITE_KEY`.
   - Note on hostnames: Cloudflare's docs say a listed hostname covers
     its subdomains, and stars are not allowed. `staging--show-me-not-tell.netlify.app`
     is not a subdomain of `show-me-not-tell.netlify.app`, so list both.
     Preview sites (`deploy-preview-…`) would not pass unless
     `netlify.app` itself is listed, which would let any Netlify site
     use the widget; my pick is not to, so sign-up can't be tried on a
     preview, only on staging.
   - One widget for both sites, or one each. My pick: one each (staging
     and production), so a key that leaks from staging is not
     production's.
   - This session can reach Cloudflare's API. If you want, I can make
     the widgets and tell you where to copy the keys from; I would not
     see or handle the secret beyond that. Say so if you want it.
8. **What the docs do and don't say** (the spec's open question 3):
   - Free plan: up to 20 widgets, 10 hostnames each, no limit on checks.
   - The docs say the check reads "signals about the visitor or browser"
     and doesn't read form entries. They don't say whether it keeps
     anything in the browser, and they say nothing about sites for
     children. Cloudflare's Turnstile privacy page could not be opened
     from here. The check is on the grown-up step only, but this is one
     for the lawyer.
   - Cloudflare says the widget meets WCAG 2.2 AA.
9. **The Privacy page's new lines** (10b). My pick:
   - Other companies: "Cloudflare: computer models may run there. The
     sign-up page asks Cloudflare to check that you are a person. For
     that, your browser talks to Cloudflare, which sees your internet
     address and facts about your browser."
   - On your device: "The check on the sign-up page may keep Cloudflare's
     own data in your browser."
   - "uses no tracking tools of its own" stays; the lawyer should read
     it beside the new lines.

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
| Mockup | A design page: the owner's row, and the sign-up step with the check |
| Audit B, and the built screens | `accessibility-auditor` agent |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review`, run by a fresh agent (high) |
| Security | `claude-security` "scan changes", low, each pull request |
| Check a screen | the `run` skill and a screenshot |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- Mockup:
