# Spec: Parents sign up their kids — V1

Status: proposed

## Objective

A parent signs up with Google, adds their kid or kids, and gets a slip for
each. The kid signs in alone with the family's code, a picked name and
secret words, and writes as kids do today.

- **Who it's for.** Kids in grades 4 to 7 are the audience. Their parents
  do the sign-up and hold the account. The owner is the only admin and the
  only one with the Teacher page.
- **Why now.** Parents will arrive before teachers, and the owner can't get
  schools or parents to sign anything. So the app must hold no personal
  information about a child: no real name, no email, no grade.
- **What success looks like.** A parent goes from the home page to a kid
  signed in with no help from the owner. The owner never approves an
  account. Nothing a kid writes is public until it is reviewed. Every kid
  is linked to their parent in the data, ready for a parent page later.

This replaces the earlier seven-step "class code" plan from step 4 on. What
that plan already built is kept (see "What exists").

## Decisions the owner made

1. Any parent can sign up on their own. There is no approval step.
2. Parents sign up with Google only.
3. A parent gets one small "My kids" page. They see nothing of the Teacher
   page and, in V1, nothing their kid wrote.
4. The data must link each kid to their parent, so a parent's kids'
   writing is easy to fetch later.
5. The owner stays the grown-up of today's tutoring students and moves
   each one by hand. A moved student signs in alone with their slip.

## Words

One set of words for everyone, with no school in them:

| Thing | Word on the site | In the code |
|---|---|---|
| The parent or the owner | grown-up | profile with role `grownUp` |
| A grown-up's kids together | family (shown only as "My kids") | `Class` (models/class.ts), kept as is |
| What kids type first | "code" | `Class.code` |
| A kid's name | picked name | `firstName` on a `kid` profile |
| A kid's password | secret words | `secret` on a `kid` profile |

Kid-facing help says "ask your grown-up". (The site's wording test bans
"your teacher"; it stays banned.)

## What exists

- **Merged:** profiles may have no email and have a role (#310); the
  owner-only routes that make a class, add a kid and look up or renew a
  secret (#316).
- **Built, not merged:** the "My class" panel (#317), adding many kids and
  printed slips (`class-code-slips`), and kid sign-in with its slow-down
  and the `known_kids` cookie (`class-code-kid-login`).

V1 keeps all of it and changes who may use it and what it says.

## What V1 builds

Each row is one small pull request into `staging`, in this order.

| Id | What | Depends on |
|---|---|---|
| `longer-code` | Codes are 8 characters, shown in two groups of four. | — |
| `kid-sign-in` | The kid sign-in routes as built, with the scan's fixes. | `longer-code` |
| `grown-up-sign-up` | Google sign-in makes a grown-up profile, and their family with it, only from the sign-up page and only with the "I am the parent or guardian, and an adult" box ticked. Any other unknown Google account gets "No account yet" and nothing is stored. Today's Google students keep signing in. | — |
| `my-kids` | The class routes open to any grown-up, for their own family only. The panel becomes a "My kids" page of its own, off the Teacher page: add a kid, pick another name, show or renew the secret words, print a slip. | `grown-up-sign-up` |
| `sign-up-guards` | The automatic guards (below). | `grown-up-sign-up` |
| `join-screens` | In the sign-in pop-up: "I have a code" (the one coral button), then the code, tap your name, type your secret words. Google sits below, for grown-ups, and its script loads only when a grown-up picks it. | `kid-sign-in` |
| `pause-family` | For the owner, on the Teacher page: pause a family. Its kids can't sign in, and their waiting sentences leave the queue until it is unpaused. | `my-kids` |
| `move-students` | The owner moves a Google student into the owner's own family: same profile, sentences and likes; a picked name and secret words; email, last name and grade deleted. All or nothing. Then "Still signing in with Google" on the owner's My kids page. | `kid-sign-in`, `my-kids` |
| `privacy-notice` | A short page for grown-ups saying only what is true when it ships. | all above |

### The automatic guards (`sign-up-guards`)

So the owner is never the bottleneck:

- A parent can have **6 kids** at most. (The owner has no such cap.)
- A **bot check** on the grown-up sign-up page only, never on a page a kid
  uses. Planned: Cloudflare Turnstile.
- A **daily ceiling**: past 50 new families in a day, sign-up pauses by
  itself until the next day, and the owner is told (a log line the
  existing alerts can watch, and a line on the Teacher page).
- What already holds: nothing a kid writes shows until reviewed, and each
  kid has a daily writing limit (200 saves).

### The data link (decision 4)

- A kid's profile has `classId`; that family has `owner`, the grown-up's
  profile; every sentence has its author's profile and id.
- So "everything this grown-up's kids wrote" is: the grown-up's families,
  their kids, those kids' sentences. The last step uses the index
  sentences already have on the author's id.
- A test builds a parent with two kids and sentences and fetches them that
  way. It also checks the link survives `move-students`.

## Success criteria

1. Signed out, a grown-up can sign up, add a kid and see that kid's slip,
   using only the site.
2. With that slip alone, on a device that has never seen the site, the kid
   reaches the Write page.
3. A kid's profile holds a picked name, an app-made id, its family and its
   secret words, and no email, last name or grade.
4. A parent's requests reach only their own family. A parent can't open
   the Teacher page or any `/Admin` route.
5. A parent can't add a 7th kid. Sign-up refuses without the bot check or
   the parent-or-guardian box. The 51st new family of a day is refused,
   and the owner is told.
6. An unknown Google account that didn't come through sign-up stores
   nothing.
7. A paused family's kids can't sign in, and their waiting sentences are
   out of the queue.
8. A moved student keeps every sentence and like, and is still found by
   the teacher queue, the reviewer queue and the tagger queue.
9. Everything new is behind the `classCodes` flag until the owner turns it
   on in production.
10. The existing QA Wolf flows still pass, and new flows cover: a test
    parent adds a kid and shows the secret; a kid joins with a code.

## Tech stack and commands

As the repo has them (`CLAUDE.md`): React, Vite and Vitest in `client/`;
Express, Mongoose and zod in `backend/`.

- Backend: `npm run typecheck`, `npm test`, `npm run build` in `backend/`.
- Client: `npm run check` in `client/` (typecheck, lint, tests, build).

## Project structure

- `backend/controllers/classes.ts`, `kidLogin.ts`, `auth.ts`: families,
  kid sign-in, grown-up sign-up.
- `backend/models/class.ts`, `profile.ts`: the family and the profiles.
- `backend/utils/kidWords.ts`: codes, picked names, secret words.
- `client/src/components/MyClass.tsx` (to become the My kids page) and
  `client/src/pages/Login.tsx` (the join screens).
- `backend/tests/`, and a `.test.tsx` beside each client file.

## Code style

The house rules in `CLAUDE.md`: American spelling and short plain words;
theme tokens; coral buttons with dark ink text; real buttons, links and
labels; 44px touch targets; every animation stops under reduced motion;
never a surname where kids see other kids' work. Comments say why, in
plain words, as the files around them do.

## Testing strategy

- Every route: who may use it, what it refuses, and that a secret never
  rides along in another answer.
- Every screen: a component test, then a look in a real browser at 375,
  768 and 1440px, with the keyboard, and at the largest text size.
- QA Wolf: the test login (staging only) gains a test parent with a
  family, so flows can reach My kids and the join screens.
- Security: the low-effort Claude Security "scan changes" on every pull
  request that touches logins, sessions or workflows, with the result in
  the pull request.

## Boundaries

- **Always:** one small pull request per row, into `staging`; tests and a
  look at the page; the scan where the house rules ask for it; list every
  new or changed name QA Wolf flows use.
- **Ask first:** turning `classCodes` on in production; any new outside
  service or secret (the bot check needs a Cloudflare Turnstile key added
  to GitHub); any change to how long sessions last; any wording a kid
  reads.
- **Never:** store a child's real name, email or grade; show a parent
  another family's kids; change `backend/reviewer/` or `backend/tagger/`;
  promote to production; delete an unmoved student.

## Out of scope (deferred)

- A parent seeing their kid's writing, feedback or progress: the later
  parent page. The data link is ready for it.
- A teacher page, and teachers running classes.
- Handing a kid from one grown-up to another (so a tutoring student's own
  parent can take over).
- Sign-up without Google (an emailed link).
- Screening sentences for personal details: the reviewer's own piece.
- Showing the owner which kids have many wrong tries.
- Removing a kid or a family.

## Open questions

1. **Can a parent write sentences themselves?** Assumed no: a grown-up who
   isn't an admin gets Home, Gallery and My kids, and the server refuses
   their sentences.
2. **How long does a kid stay signed in?** Today one hour, so a kid types
   their secret words every lesson. Longer is easier at home and riskier
   on a shared device.
3. **The `known_kids` cookie.** It stays a year on a kid's device and
   holds only app-made ids, for security alone. For the lawyer.
4. **The parent-or-guardian box.** A tick can't prove age, so a child with
   their own Google account could sign themselves up, storing a child's
   email. For the lawyer.
5. **The bot check.** Turnstile's current terms and free allowance are
   not checked, and it loads an outside script on the sign-up page.
6. **What a kid types stays the largest gap**: a child can write their own
   name or school in a sentence. Nothing in V1 changes that.
7. **#317.** Assumed: not merged as it is, and reworked into `my-kids`.
