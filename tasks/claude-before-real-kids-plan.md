# Plan: the before-real-kids list

What has to be true before a real class uses Show ME in production, in
order, with who does each step. It follows the "Before real kids" list
from the Dec 19 system review and `tasks/production-readiness-plan.md`
(steps 3, 4 and 6), which this plan does not replace.

## Size

Big, as a list: several items touch `backend/reviewer`, the worker,
`.github/workflows` and kids' safety. Each item below is its own pull
request with its own size, plan section, audits and checks. This file is
the order and the owner's choices; no code changes with it.

## Goal

When this list is done, a real class can start in production with:
Scribbles only suggesting at first, teachers told about worries without
opening the page, a production worker and alarms, a checked backup and a
short "what to do when…" guide, a sign-in that works for real kids, a
Privacy page that is true for them, and an address grown-ups can write to.

How we'll know it worked: every row in "The list" is ticked with its
proof, and the owner's promote of staging to production lands with a
copy of the database taken first.

## Where things stand (Dec 20)

- Done: a worry on words a kid then edits away still reaches a teacher
  (#522, #531), and the "have a look" note and list (#523, #524, #533).
- Done today: the Privacy and About pages promise only that Scribbles
  reads every sentence (#536).
- Answered by the owner on Dec 17: the production worker is a second
  service on the same machine, kept apart from class weeks
  (`production-readiness-plan.md`, Q2).
- Not started: everything else in the list.
- Staging is 217 commits ahead of production.

## The list

| # | Item | Who | Size | Needs first |
|---|---|---|---|---|
| 1 | How real kids sign in (Q1) | Owner decides | — | — |
| 2 | An address grown-ups and schools can write to, for questions and deletes (Q3) | Owner picks it | — | — |
| 3 | The Privacy page is true for real kids: how they sign in (from 1), what is kept, how to delete, the address (from 2) | Claude | Normal | 1, 2 |
| 4 | A short guide: promote, roll back, turn Scribbles off, worker down, database down; how to check and restore a backup | Claude writes (docs) | Tiny | — |
| 5 | The owner checks production's database backups are on, and tries one restore to a spare database. Any cost is the owner's. | Owner | — | 4 |
| 6 | A health check that really asks the database, for an uptime check (a robot that visits the site every few minutes) to call | Claude | Normal, or Big if it needs a rate limit in `middlewares` | — |
| 7 | Production alarms: Scribbles stuck or stopped, server errors, database down, the uptime check, a teacher note that fails to send | Claude writes the how-to; owner sets them up | Tiny + owner | 6 |
| 8 | A production worker that runs the same version as production, as a second service on the same machine | Claude builds; owner sets up the machine | Big | — |
| 8b | Before Scribbles is on in production: the two workers take turns with the models, production first, and production's safety reading trusts only the models it expects (pinned, or its own Ollama). Split from 8 by its audits | Claude | Big | 8 |
| 8c | Before Scribbles is on in production: staging's worker can't change Ollama's models or take its port (a firewall rule by user and a small local gate that only lets it read and ask). From 8b's security check; the owner said yes Dec 22 | Claude, then the owner on the VM (plan: `tasks/claude-ollama-gate-plan.md`) | Big | 8b |
| 9 | Teachers hear about a waiting worry without opening the page (Q2) | Claude builds; owner makes the mail account and adds its secret | Big, a screen changes | Q2 |
| 10 | The "suggest" report compares teachers with the new reviewer's choices, and leaves out test kids (readiness plan, step 3) **Parked Dec 23 until real students are planned**; the plan is ready: `tasks/claude-suggest-report-plan.md` | Claude | Big | A planned class week with real students |
| 11 | Owner-only screens say what is true: a worry waits for a teacher, except one the hosted check cleared, which Scribbles may decide with a "have a look" note | Claude | Normal | — |
| 12 | The owner checks production's settings by name: the owner's email is set (or the stop switch can't be reached), the worker key is set, the reviewer mode is "off" or "suggest" and sits behind the production approval (OK'd Dec 17), and no helper whose terms forbid kids under 13 is turned on | Owner | — | 8 |
| 13 | Promote staging to production, outside class hours, with a copy first, then a by-hand try (sign in, write, approve, Gallery) | Owner | — | 1–12 |
| 14 | A first real class week in production with Scribbles on "suggest" only (readiness plan, step 6.1). After it, ask the teacher: "Did any sentence worry you that Scribbles didn't flag?" The report can't show that | Owner turns it on | — | 13, 8b, 8c |
| 15 | Only after 14's numbers: the owner decides about "decide" | Owner | — | 14 |

Claude builds 4, 11, 6, 7 (the how-to), 3, 8, 8b, 8c, 10 and 9, one pull request
each, in about that order (small and safe first; 3 waits for 1 and 2, 9
for Q2). The alarm for a failed teacher note is added with 9. None of them turns Scribbles on anywhere, changes either
REVIEWER_MODE, or makes Scribbles less strict about a worry. Pull requests
that touch a workflow's secrets (9), the reviewer (10) or
`backend/middlewares` (6, if it adds a rate limit) get the low "scan
changes".

### Item 9, in more words

- What a teacher gets: a short note that a sentence is waiting, with a
  plain link to the Teacher page (no sign-in key in it). **No sentence, no
  kid's name and no class in the note**, so nothing about a kid leaves
  Show ME.
- What counts: a worry, a kept worry mark, a put-down report, and a "have a
  look" sentence. Plain waiting sentences don't send a note.
- Who gets it: teachers who turned notes on. Notes start **on** for a
  teacher account made for a real class, and a teacher can turn them off.
  (Today every teacher account sees every class, so with more than one
  class each teacher would hear about all of them; see "Known, left".)
- At most one note per teacher per hour.
- On staging: notes are off, so class weeks and QA Wolf don't send any.
- A note that fails to send writes a log line, so item 7 can alarm on it.
- The Privacy page changes with it: "The app sends no email" goes; the mail
  company goes under "Other companies"; a short part for teachers (their
  email goes to the mail company, the on/off switch).
- Its own plan section, mockup and Audit B (the switch and the note's
  words) before it's built.

## Questions for the owner

- **Q1. How do real kids sign in?** Today production has only Google
  sign-in (class codes are off).
  - A. Google only to start (recommended): no new sign-in to build; fits
    schools that use Google accounts. Item 3 makes the Privacy page true
    for it, and the owner decides who may make an account; if that needs
code, it is built as part of item 3.
  - B. Turn class codes on in production: works for kids without Google;
    needs the bot-check keys in production, a QA Wolf flow for it, and its
    own small plan.
- **Q2. How are teachers told?**
  - A. Email (recommended): every teacher has one; needs a mail service
    (free tiers exist; the owner picks it, and any paid plan is the
    owner's).
  - B. A push note in the browser: no mail company of our own, but teachers
    must turn it on in each browser, and it doesn't reach a closed laptop.
- **Q3. Which address can grown-ups write to?** The owner has no email
  for this yet (Dec 20). Item 2 stays the owner's step and blocks only the
  promote (13); the Privacy page keeps "no address yet" until then. Item 3
  waits for it. (An in-app "write to us" form was weighed and not taken:
  it would be a new place that keeps grown-ups' words.)
- **Q4.** When is the first real class? It sets when 13 and 14 happen.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every step that tells a teacher (a worry or a review) waits for a teacher, in every mode; a worry the hosted check cleared is never decided without a "have a look" note | The decide tests; the class-week worry gate | |
| Scribbles stays off or "suggest" in production until the owner says | No pull request here touches REVIEWER_MODE or the owner's switches; item 12 | |
| Sense stays off in production | The promote step's sense check and its test | |
| Nothing about a kid (sentence, name, class) is sent outside Show ME in a teacher note | Item 9's tests | |
| The Privacy page stays true: each item that changes what is kept or sent updates it | Each pull request's check | |
| Staging and its class weeks work as today | CI, QA Wolf, the next class week | |

## Tools

| Job | Tool |
|---|---|
| Plan, build, Audit A and C | Playbook defaults |
| Mockup and Audit B (item 9) | Design page with `paper.css` colors; a fresh auditor |
| Screen check (items 3, 9, 11) | Accessibility auditor, a look at the page |
| Security (items 8, 9, 10) | `claude-security` "scan changes" at low |

## Known, left

- Teacher accounts see every class and are made by hand in the database.
  Fine for one class; needs its own plan before a second class or school.
- Production's settings are never tested end to end by QA Wolf; item 13's
  by-hand try covers the first promote.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A2 | Same agent, fixes only | 0 / 3 / 0 | All four fixed. Nits taken: build 7 after 6 and add the note alarm with 9; scan 6 if it touches middlewares; who may make an account is built in item 3 if it needs code. |
| A1 | Fresh agent | 4 / 9 / 2 | All four important fixed: the worry row says what is true (matches item 11); Q1-A no longer says "nothing to build" and item 3 makes Privacy true; item 12 checks production's settings; item 2 adds an address. Nits taken: PR numbers, Q2 marked answered, item 9 details and Privacy changes, order and scans, item 6 size, cost of item 5, Tools table, glosses. Older: under "Known, left". |

## The owner's OKs

- Plan: "Build the no-email items", Dec 20 PT (Google-only sign-in for now; teacher notes last).
- Q3: no email yet (Dec 20); item 2 waits. **Answered Dec 26:** the owner
  made a mailbox; the address is on the Privacy page
  (`tasks/claude-contact-email-plan.md`). Item 2 is done.
- Item 5: "Skip the copy, Flex later", Dec 23: production is on Atlas's Free
  plan with no backups; the owner moves it to Flex and tries a restore just
  before the promote (13). Changed Dec 25: the owner wants the database free,
  so the server saves its own nightly copies instead of Flex
  (`tasks/claude-nightly-backup-plan.md`). Steps: `docs/backups.md`.
- Q1, Q2, Q4:
