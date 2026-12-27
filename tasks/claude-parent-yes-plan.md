# Plan: a parent's clear, saved yes

## Size

Big: it touches `backend/controllers/auth.ts`, saves something new about a
parent, and changes a sign-up screen.

## Goal

Before a parent's account can have kids, the parent reads in a few short
lines what Show ME keeps and what is public, says yes, and we save the day
and which words they saw. Today the tick only says "I am this child's
parent or guardian", and nothing about it is saved.

This is about family sign-up, which is on in staging and off in
production. It does not turn it on in production.

How we'll know it worked after merge: the owner signs up on staging with a
Google account that is new to Show ME, and My kids shows "Your yes" with
that day.

## What changes

Both designs:

- The words live in one client file, each version under its own date and
  never edited once it has shipped (a test holds each version's text). The
  sign-up screen draws the newest; "Read what you said yes to" draws the
  version that parent saw.
- `backend/models/profile.ts`: `saidYes: { at, words }` on a grown-up.
  The server sets `at`; `words` must be a version the server knows.
- `backend/controllers/classes.ts` and the contract: My kids gets the day
  and the version.
- My kids: a "Your yes" part with the day. "To take it back, delete your
  account." It shows only to a grown-up who has a saved yes and can delete
  their account there (not a teacher or the owner).
- `Privacy.tsx`: "What we keep about you" gains the day they said yes and
  which words they saw. Its date changes.
- `Terms.tsx`: "or check that a grown-up said yes" stays true only with
  family sign-up off. New words that are true either way: "Show ME
  doesn't check a student's age. We can't be sure that a grown-up said yes,
  or that it was the student's parent." Its date
  changes.
- `spec/SPEC-family-sign-up.md`: the new tick's words.

Design A (in the sign-up box):

- `Login.tsx`: the sign-up step gets the heading "Sign up your kids", the
  points and the new tick (tied to the points for screen readers). The
  keyboard starts on that heading, so it is
  read out.
- `POST /auth`: a new grown-up is made only with the yes, saved in the same
  step as the account. The page sends the yes **in place of** `guardian`.
  So whichever half deploys first, or if an old page is still open, sign-up
  is refused, never made without a yes. The server's refusal to an old page
  says to reload.
- An account the site already knows is signed in as today; its tick saves
  nothing.
- Tests that send `guardian` change what they send, and nothing else:
  `grownUpSignUp`, `signUpCheck`, `signUpCeiling`, `deleteAccount`, and
  the sign-up cases in `Login.test.tsx`. `Terms.test.tsx` changes for
  the new Terms line.

Design B (on My kids, before the first kid):

- The sign-up box and its tick stay as today, so a parent ticks twice.
- A route saves the yes; "Add a kid" is refused without one. After "Save
  my yes" the keyboard goes to "Add a kid" and the save is read out. An
  unticked press says what to do.
- Test parents (`testLogin.ts`) start with a yes. The owner, who may look
  after kids who aren't theirs, needs a rule of their own.

Not in this change: stronger proof of who the parent is (the lawyer's
answer comes first), a school's yes, asking again when the words change,
turning family sign-up on in production, and moving Google students.

## The words

1. We keep the sentences your kids write, under a name the app picks, like
   Brave Otter. We don't ask for real names.
2. Approved sentences show in the Gallery. Anyone can read them.
3. People who help run Show ME and computer models may read the sentences,
   and may decide what goes in the Gallery. Some models run at other
   companies.
4. Kids type their own words, so something private could slip in. No check
   catches everything.
5. We keep your email, your Google account id and the day you said yes. We
   don't keep your name.
6. You can remove a kid or delete your account any time. We start deleting
   after 7 days. A few things stay longer: Privacy says which.

The tick: "I am the parent or guardian of the kids I add, and I say yes to
the points above".

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With family sign-up off, sign-in is exactly as today | `auth.test.ts`, `Login.test.tsx` with the feature off, unedited | Yes |
| A known account is just signed in; nothing about it changes | `grownUpSignUp.test.ts` | Yes |
| No yes, no bot check, a full day or a deleted account: nothing is stored | `grownUpSignUp.test.ts`, `signUpCheck.test.ts`, `signUpCeiling.test.ts` | Yes |
| Google and the bot check load only after the tick | `Login.test.tsx` | Yes |
| A parent already signed up on staging can still use My kids (design A) | A new test: no `saidYes`, no "Your yes", all else as today | Yes |
| No answer holds a parent's email | `privacy.test.ts` | Yes |
| Deleting an account deletes the yes with it | `deleteAccount.test.ts` | Yes |
| Names QA Wolf flows use | No flow reaches the sign-up step (A); with B, any flow that adds a kid is checked too; new names are listed in the pull request | Yes |

## Tools

Defaults. Security: the low "scan changes" (`backend/controllers`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and B in one pass (fresh agent) | 12 / 5 / 0 | All fixed here and in the pictures: untrue words ("7 days", taking the yes back, who reads), versions kept, deploy order, Terms, the tests that change, B's second tick, the length of A, where the keyboard goes. |
| 2 | Same agent, fixes only | 0 for A / 4 / 0 | A is ready to build. B still needs a rule for the owner's own families first. Nits added to the plan. |
| 3 | C, code (fresh agent, high) | 0 / 6 / 1 | Comments, the spec, and "Making sure is up to you." on Terms fixed. If the page deploys before the server, sign-up is refused for a few minutes on staging: accepted, nothing is stored. |
| 4 | C, accessibility (fresh agent) | 1 / 3 / 1 | The tick stayed on after Back: now off each time, with a test. The heading also reads "Please read this first"; the show button has an arrow. |
| 5 | Low "scan changes" | 0 findings | |

## The owner's OKs

- Mockup asked for: "Mock up the parent yes", Dec 26 PT.
- Which design: A ("Build design A", Dec 26 PT).
