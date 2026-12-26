# Plan: "Delete my account" only ever means the person on the page

## Size

Big, because it's `backend/controllers`, `backend/middlewares` and student data.
It is a small change all the same: one pull request, no new screen.

## Goal

One browser keeps one login, shared by its tabs. Someone presses "Yes, delete it"
or "Keep my account" on their page while another person has signed in from another
tab. The press must never touch the other person's account.

- **A student who signs in with Google** (My sentences, Today): the page asks who
  is signed in just before it sends the press. Only a sign-in in the moment
  between the two gets through.
- **A grown-up** (My kids): the page doesn't ask at all. With two grown-ups in two
  tabs, the press sets the date on the account of whoever signed in last. When it
  comes, their kids go too. They have 7 days to press "Keep my account", if they
  see the note.

After this, each press says whose page it came from, and the server refuses it,
changing nothing, if someone else is signed in.

How we'll know it worked after merge: server tests of all four presses with two
accounts, and QA Wolf's staging run and nightly account deletion flow for an
ordinary press. Staging has no two Google accounts, but its tester login has more
than one person: a "Keep" sent with the wrong id is tried there (never a Delete:
a tester's comes due in a minute).

## What changes

- `backend/middlewares/pageOf.ts` (new, a few lines): if `X-Page-Of` is there and
  isn't the signed-in person's id, answer 403, "Someone else is signed in here
  now." with `wrongWriter`, as the list of sentences does since pull request 600.
  A request that doesn't say is answered as today: a page opened before the
  change can still press "Keep". The list of sentences uses it too, in place of its
  own copy of the same check.
- `backend/routes/routes.ts`: it goes on `/MyAccount/delete`, `/MyAccount/keep`,
  `/Family/delete` and `/Family/keep`, after `auth`. The two family ones are
  `auth, classCodesOn, pageOf, grownUp`, so with the feature off they are still 404,
  and nobody is told anything about the other person's account.
- `client/src/api/index.ts`: those four requests take the person's id and send it.
- `client/src/components/useLeaving.ts` and `client/src/pages/MyKids.tsx` pass the
  id of the person the page was drawn for. My kids offers "Delete my account" only
  once the page knows who that is. (Its tests start with nobody signed in: they
  get a signed-in grown-up, and what they check stays the same.)
- What the person sees when refused: the server's words, in the red line both pages
  already have beside the button. The keyboard goes where it goes today when a press
  is refused. No new words and no new look, so no mockup.

The student page's own check before the press stays: it turns the page into the
other person's, with "Are you ...?" first.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Delete and Keep work for the person signed in, student and grown-up | The tests there today; QA Wolf | Yes: the tests there and new ones; QA Wolf on the pull request |
| A page opened before this change (it doesn't say who) is answered as today | The server tests there today, unedited | Yes, unedited |
| Who can never be deleted (teacher, owner, kid) is still refused | `deleteStudent.test.ts`, `removeRoutes.test.ts` (the new family tests go there too) | Yes |
| With the family feature off, the family routes answer 404 | A test with the feature off, with the wrong id too | Yes: a new test, and 401 first when signed out |
| A student who signs in meanwhile gets their own page, asked first | `Leaving.test.tsx`, unedited | Yes, those tests unedited |
| A refused press signs nobody out | New test with the real 401 rule | Yes, for both pages |
| The id stays out of the address and the logs | It is a header; the diff | Yes |
| Names QA Wolf uses ("Delete my account", "Yes, delete it", "Keep my account") | The diff | Yes, none changed |

## Left out

- "Remove" and "Keep" for one kid, and everything else on My kids about one kid or
  one family: each names the kid or the family, and the server checks it is the
  signed-in grown-up's.
- My kids going on showing the first grown-up's family after a refusal, until the
  page is loaded again. The same as today.
- My kids when the page couldn't find out who is signed in, but the family came:
  "Keep my account" still works there and doesn't say whose it is. Hiding it could
  cost someone their account; a wrong press only keeps one.
- "Try again" on My kids can load the other grown-up's family (older). A press there
  is now refused.

## Tools

Defaults, and a low "scan changes" (`backend/controllers` and `backend/middlewares`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 1 important: with the family feature off, a wrong id would get 403, not 404. 7 nits: Keep with nobody known, My kids' tests, the keyboard, a test file's name, kids and the date, a check on staging, a second copy of the check. 1 older: "Try again" | The important one is fixed the way the auditor said, with a test. The nits are in the plan; Keep and the older one are under "Left out" |
| 1 | C: the code (`code-reviewer`, high) | Approved. 3 nits: two comments, the keyboard after a refusal on My kids untested, Keep with nobody known untested. 2 older, both under "Left out" | All three fixed |
| 1 | Security: Claude Security "scan changes", low | 0 findings | |

## The owner's OKs

- Plan: OK, Dec 25, in chat ("Plan OK, build it").
