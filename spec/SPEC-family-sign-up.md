# Spec: Parents sign up their kids — V1

Status: proposed (third draft, after two rounds of independent review)

## Objective

A parent signs up with Google, adds their kid or kids, and gets a slip for
each. The kid gets in alone, most days with one tap on their name, and
writes as kids do today.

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
that plan already built is kept and reshaped (see "What exists").

## Decisions the owner made

1. Any parent can sign up on their own. There is no approval step, and
   abuse is held back automatically.
2. Parents sign up with Google only.
3. A parent gets one small "My kids" page. They see nothing of the Teacher
   page and, in V1, nothing their kid wrote.
4. The data must link each kid to their parent, so a parent's kids'
   writing is easy to fetch later.
5. The owner stays the grown-up of today's tutoring students and moves
   each one by hand. A moved student gets in alone afterwards.
6. Getting in must be easy for a kid on their own. Kids forget codes, and
   a parent won't always be there. Most kids use one device at home.
7. Brothers and sisters often share one device at home.
8. Parents can't write sentences.

## Words

One set of words for everyone, with no school in them.

| Thing | What a grown-up reads | What a kid reads | In the code |
|---|---|---|---|
| The parent or the owner | grown-up | "your grown-up" | profile with role `grownUp` |
| A grown-up's kids together | "My kids" | — | `Class` (models/class.ts): one per grown-up |
| What kids type first | code | "your code" | `Class.code` |
| A kid's name | picked name | "your name" | `firstName` on a `kid` profile |
| A kid's password | secret words | "your secret words" | `secret` on a `kid` profile |
| The paper with all three | slip | "your slip" | — |
| The grown-up's help | a number for your kid | "a number from your grown-up" | a set-up number |
| The device | this device | "this computer or tablet" | the device cookie |

Kid-facing buttons: "I have my slip", "I have a number from my grown-up",
"Let someone else write", "Forget me on this computer".

The site's wording test (`client/src/wording.test.ts`) keeps banning "your
teacher" and gains "your class" and "class code", in the first pull
request that shows kids any of this.

## What exists

- **Merged:** profiles may have no email and have a role (#310); the
  owner-only routes that make a class, add a kid and look up or renew a
  secret (#316).
- **Built, not merged:** the "My class" panel (#317), adding many kids and
  printed slips (`class-code-slips`), and kid sign-in with its slow-down,
  its `known_kids` cookie and the `classCodes` flag
  (`class-code-kid-login`).

V1 reuses the code in all of these. #317 is not merged as it is: its panel
becomes the My kids page.

## How it works

### A grown-up signs up

- The sign-up page has Google's button, a box to tick ("I am this child's
  parent or guardian, and I am an adult"), and a bot check.
- Signing up makes a grown-up profile and its one family, with a code.
  A family has no name and no grade.
- **A grown-up's profile holds their Google account id and their email,
  and no name.** The email is there for one reason: so the owner can
  reach a parent when it matters (a worrying sentence, a paused family,
  a problem with the account). Nothing shows it to anyone but the owner.
- An unknown Google account that didn't come through the sign-up page
  stores nothing and reads: "No account yet. Grown-ups can sign up. Got a
  slip? Tap 'I have my slip'."
- A Google account the site already knows is just signed in, and plain
  sign-in never changes what it is. One case only changes it: a Google
  student with no sentences who goes through the sign-up page, box ticked
  and bot check passed, becomes a grown-up. A student with sentences
  stays a student.
- While any of today's Google students is still unmoved, the pop-up keeps
  a plain link, "I sign in with Google", so they get in exactly as today
  without pressing "I'm a grown-up".
- A deleted account can't sign up again for 30 days. (Only a scrambled
  copy of its Google id is kept for that, then dropped.)
- A grown-up who isn't an admin lands on My kids, sees Home, Gallery and
  My kids in the menu, and their sentences are refused by the server.
- Google never offers itself: no One Tap, no automatic sign-in. Its button
  shows, and its script loads, only after "I'm a grown-up" is pressed.

### My kids

One page, for the grown-up's own family only:

- With no kids yet: one button, "Add a kid".
- "Add a kid" makes a kid with a picked name and secret words. "Pick
  another name" works until that kid has signed in once.
- Per kid: show the secret words, "New secret", print the slip, remove
  the kid.
- The family's code, and "New code".
- "Get a number for your kid" (below).
- "Sign out on every device" for a kid: ends every sign-in they have and
  makes every device forget them, without changing their secret words.
- "New secret", "New code" and removing a kid each warn first: "Old slips
  stop working."
- One honest line: "Use My kids on your own phone. On a device that knows
  your Google account, a kid could open this page."

### A kid gets in

Sessions stay one hour for everyone, as today. What makes it easy is the
**device cookie**: a signed cookie listing the kids this device knows.

- An entry holds a kid's app-made id, the kid's sign-in version when the
  entry was made (`tokenVersion` on the profile), and a date it lasts
  until. Nothing else: the family and its code are looked up from the
  kid, never stored on the device.
- Tapping a name starts a normal one-hour session if the entry's version
  still matches the kid's, its date is ahead, and the family isn't
  paused. It then moves the date out again.
- An entry a grown-up's number made lasts a year from its last use. One a
  kid made by answering the question lasts 30 days from its last use.
- A device knows 8 kids at most.
- **A kid isn't thrown out every hour.** When a session runs out on a
  device that knows the kid, the site quietly starts a new one and sends
  the save again. On any other device it keeps the words on the page,
  asks for the secret words, and then sends the save. A kid never loses a
  sentence to a sign-in.
- The sign-in, tap, number and forget requests are accepted only as the
  site's own (JSON only, and the request must come from the site), so
  another website can't change what a device knows.

The ways in, easiest first:

1. **Tap your name.** "Who's writing?" shows a button for each kid the
   device knows. Most days this is all a kid does.
2. **A number from your grown-up.** On My kids, the grown-up ticks which
   kids (all of them to start; in the owner's family, one kid at a time)
   and gets a 6-digit number that works once and lasts 30 minutes. On the kids' device: "I have a number from my
   grown-up", then the code (skipped if the device already knows it), then
   the number. The device now knows those kids, and nobody typed a secret
   word. This is also how a grown-up sets a device up for the first time,
   from their own phone.
3. **Your slip.** "I have my slip": the code, tap your name, type your
   secret words. For a new device with no grown-up near.

After a kid's first slip sign-in on a device, one question:
**"Is this your family's computer or tablet?"**

- "Yes, it's ours": the device knows the kid from now on.
- "No, it's at school or a library": the device remembers nothing.
- The two buttons look the same: neither is the coral one. Closing the
  question without answering counts as "No".

(A number from a grown-up skips the question: the grown-up chose.)

While signed in, a kid's menu has:

- Their whole picked name, so they can see whose notebook is open.
- "Let someone else write": back to "Who's writing?". The device still
  knows them.
- "Forget me on this computer": asks first ("You will need your slip to
  get back in"), then removes them from this device only.

Kids have no "Log out", and for a kid the server's log-out only ends the
session on that device. (Today's Log out signs a user out everywhere; it
stays that way for grown-ups.) "Who's writing?" also has a small "Forget" on each
name, usable when nobody is signed in.

"I forgot", on the join screens: "Ask your grown-up. They can see your
slip on My kids, or get you a number."

A kid can't look up their own secret words: only their grown-up can. A
kid alone who has lost both the device and the slip waits for a grown-up's
number, which a grown-up can get from any phone.

What ends a kid's sign-ins on every device: "New secret", "Sign out on
every device", removing the kid, pausing the family, and the move from
Google. Nothing a kid or a
brother or sister can press does.

Wrong tries, as built: wrong secret words make the next try wait (5
seconds after the third, then longer), never lock. A device that knows
the kid has its own count (5 minutes at most); every other device shares
one (an hour at most). 

A grown-up's number has a rule of its own. Wrong tries are counted on the
number itself: after 5 it is dead, and a new number starts clean. It is
used up by one single step in the database, so two devices can't both use
it. The waits on secret words never hold a number up, so a grown-up can
always get a kid back in. When a number dies from wrong tries, My kids
says: "Someone tried wrong numbers. Press New code."

### The automatic guards

So the owner is never the bottleneck:

- **One family per grown-up, 6 kids at most**, enforced so that requests
  sent at once can't pass it. (The owner's family holds up to 40.)
- **A bot check** on the grown-up sign-up page only, never on a page a
  kid uses. Planned: Cloudflare Turnstile.
- **A daily ceiling** on new families (50 to start), counted in the
  database by Pacific day. Past it, sign-up pauses by itself until the
  next day and the owner is told. The owner can change the number on the
  Teacher page, with no deploy.
- **A daily writing budget for each family**, counted in the database:
  60 saves a day, and 12 a day until the family has had a sentence
  approved. New families together share one more daily cap. In the
  owner's family the budget is for each kid, not the family. (Today's
  per-kid limit lives in each server's memory, so it can't be relied on.)
- What already holds: nothing a kid writes shows until reviewed.

### Pause a family (the owner)

- On the Teacher page, each waiting sentence shows a short family tag,
  with "Pause this family" there.
- Pausing ends every sign-in the family's kids have and sets their
  waiting sentences aside, each marked with where it stood, so they are
  out of the Teacher queue and out of Scribbles' queue with no change to
  the reviewer's code. Unpausing puts each back exactly where it was. Every way in then tells a kid:
  "Writing is paused for now. Ask your grown-up." The grown-up can't add
  kids, renew secrets or get numbers while paused.
- After unpausing, kids get in again with a slip or a number.

### Remove

- A grown-up can remove a kid: the kid's sign-ins end, and everything of
  theirs is deleted: the profile, their sentences, the copies of those
  sentences in the reviewer's records, and the likes they gave. It frees
  one of the six places.
- One thing stays: a sentence held as worrying that the owner hasn't
  decided yet. It is cut loose from the kid and kept until the owner has
  looked.
- A grown-up can delete their account: their family, kids and profile
  go.

### Moving today's Google students (the owner)

- The owner moves a student into the owner's own family, with the
  student there. In the same sitting the owner gets a number, sets up the
  student's device, and the slip goes home.
- The move keeps the same profile document, so sentences, likes and seen
  refreshers stay. It gives the profile a new app-made `kid-` id, a
  picked name and secret words; rewrites that id on the student's
  sentences (`GID` and `dayKey`); deletes email, last name and grade; and
  ends the student's sign-ins.
- It is all or nothing, or safe to run again after a failure.
- Afterwards the same Google account reads "No account yet... Got a
  slip?", and no document holds the old Google id.
- Until moved, a student signs in with Google exactly as today.
- The owner's My kids page lists "Still signing in with Google".
- The owner's family is one group of up to 40 kids from different homes,
  so two things differ there: a number is for one kid at a time, and the
  writing budget is per kid.

### The data link (decision 4)

- A kid's profile has `classId`; that family has `owner`, the grown-up's
  profile; every sentence has its author's profile and id.
- So "everything this grown-up's kids wrote" is: the grown-up's family,
  its kids, those kids' sentences. The last step uses the index sentences
  already have on the author's id.
- A test builds a parent with two kids and sentences and fetches them that
  way. It also checks the link survives a move.

## What V1 builds

Each row is one small pull request into `staging` that leaves the site
working. Everything is off unless the `classCodes` flag is on.

| # | Id | What | Depends on |
|---|---|---|---|
| 1 | `flag` | The `classCodes` flag, server and client. With it off, the site and `/auth` behave exactly as today. | — |
| 2 | `longer-code` | Codes are 8 characters, shown in two groups of four. | — |
| 3 | `family-model` | One family per grown-up, with no name or grade, and a paused mark (unused yet). The family routes move to `/Family`, for role `grownUp`, own family only; `/Admin/classes` goes. The 6-kid cap, enforced safely. The test login gains a test parent whose `fresh` empties its family. | 1 |
| 4 | `kid-sign-in` | The slip sign-in routes from the branch, changed: no device is remembered yet, the class name is no longer sent, the words say "your grown-up" and "code", requests are JSON only from the site, and a kid's log-out only ends that device's session. | 1, 2, 3 |
| 5 | `device-cookie` | The device cookie's entries (id, version, lasts-until), "tap your name" and "forget" on the server. Sessions stay one hour. | 4 |
| 6 | `grown-up-sign-up` | The server side: sign-up with the box ticked makes a grown-up (Google id and email, no name) and their family. The rules for unknown, known and deleted accounts. | 1, 3 |
| 7 | `sign-up-page` | The sign-up page: Google behind "I'm a grown-up", the box, no One Tap, the "Got a slip?" line, and "I sign in with Google" for unmoved students. | 6 |
| 8 | `sign-up-guards` | The bot check and the daily ceiling, with the owner's setting. | 7 |
| 9 | `grown-up-home` | A grown-up lands on My kids; their menu; their sentences refused. | 6 |
| 10 | `my-kids-page` | The page: add a kid, pick another name, show and renew secrets, print slips, "New code", "Sign out on every device", the warnings. | 3, 9 |
| 11 | `writing-budget` | The daily writing budgets. | 3 |
| 12 | `join-screens` | "I have my slip" (the one coral button): code, name, words. "I forgot". The Welcome page's button follows. | 4, 7 |
| 13 | `who-is-writing` | "Who's writing?", the family-device question, tap your name, "Forget" on a name. | 5, 12 |
| 14 | `keep-writing` | A session that runs out never costs a kid their sentence. | 13 |
| 15 | `kid-menu` | The whole picked name, "Let someone else write", "Forget me on this computer"; no Log out for kids. | 13 |
| 16 | `grown-up-number` | "Get a number for your kid" and "I have a number from my grown-up". | 10, 13 |
| 17 | `pause-family` | The family tag in the queue, pause and unpause; every way in honors it. | 3, 5, 16 |
| 18 | `remove` | Remove a kid; delete my account. | 10 |
| 19 | `move-students` | The move, and "Still signing in with Google". | 4, 10, 16 |
| 20 | `privacy-notice` | A short page for grown-ups saying only what is true when it ships. | all above |

## Success criteria

1. Signed out, a grown-up can sign up, add a kid and see that kid's slip,
   using only the site. (Checked by hand by the owner on staging: test
   accounts can't use Google.)
2. With that slip alone, on a device that has never seen the site, the kid
   reaches the Write page.
3. A kid's profile holds a picked name, an app-made id, its family and its
   secret words, and no email, last name or grade. A parent's profile
   holds a Google account id and an email, and no name. No answer a
   parent or kid can get holds any parent's email.
4. A parent's requests reach only their own family. A parent can't open
   the Teacher page or any `/Admin` route, and can't save a sentence.
5. A parent can't add a 7th kid, even with requests sent at once. Sign-up
   refuses without the bot check or the box. Past the daily ceiling,
   sign-up is refused and the owner is told. A family past its daily
   writing budget can't save more that day.
6. An unknown Google account that didn't come through sign-up stores
   nothing. With `classCodes` off, `/auth` behaves exactly as today.
7. On a family device a grown-up's number set up, a kid gets in a week
   later, and 100 days later, by tapping their name. After "No, it's at school or a library", nothing
   about the kid or the family is left on the device.
8. Two kids of one family take turns on one device with "Let someone else
   write". Doing so, or "Forget me on this computer", never signs a kid
   out on another device.
9. A grown-up's number gets the ticked kids onto a device with no secret
   words typed. A used, expired or wrong number gets nobody in; two
   devices can't both use one; after 5 wrong tries a number is dead; and
   a right number works whatever the waits on secret words are.
10. "New secret", "Sign out on every device", removing a kid and pausing
    a family each end that kid's sign-ins on every device, tapped names
    included. Nothing a signed-in kid can send does.
11. A paused family's kids can't get in by any way, read why, and their
    waiting sentences are out of the queue.
12. After a kid is removed, nothing of theirs is left in any collection,
    except a worrying sentence the owner hasn't decided yet.
13. A moved student keeps every sentence and like; is still found by the
    teacher queue, the reviewer queue and the tagger queue; and no
    document holds their old Google id. An unmoved student signs in with
    Google exactly as today.
14. No session lasts longer than one hour, for any role. A kid whose
    session runs out while writing keeps their words and their save goes
    through after they are back in.
16. A request from another website can't change what a device knows or
    sign anyone in.
17. One Google account that signs up, deletes and signs up again can't get
    a fresh writing budget or use up the daily ceiling.
15. The existing QA Wolf flows still pass, and new flows cover: a test
    parent adds a kid and shows the secret; a kid joins with a slip; a
    kid joins with a number; two kids take turns on one device.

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
- `backend/config/session.ts`: the session and the device cookie.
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
- QA Wolf: the test login (staging only) gains a test parent, so flows can
  reach My kids and the join screens.
- Security: the low-effort Claude Security "scan changes" on every pull
  request that touches logins, sessions or workflows, with the result in
  the pull request.

## Boundaries

- **Always:** one small pull request per row, into `staging`; tests and a
  look at the page; the scan where the house rules ask for it; list every
  new or changed name QA Wolf flows use.
- **Ask first:** turning `classCodes` on in production; any new outside
  service or secret (the bot check needs a Cloudflare Turnstile key added
  to GitHub); any wording a kid reads that isn't in this spec.
- **Never:** store a child's real name, email or grade; show a parent
  another family's kids; make any session longer than an hour; change
  `backend/reviewer/` or `backend/tagger/`; promote to production; delete
  an unmoved student.

## Trades the owner should know

- **A brother or sister can tap the wrong name** on a family device and
  write as the other. There is no private mode in V1.
- **A kid can't see their own secret words.** A kid alone with no device
  that knows them and no slip has to reach a grown-up.
- **A brother or sister can press "Forget"** on another's name. That kid
  then needs a slip or a number.
- **A device where the grown-up's Google account is signed in** lets a kid
  open My kids. The page says so.
- **A copied device cookie** works until "New secret".
- **Typing wrong words can still slow a kid**: by a brother or sister on
  the same device (5 minutes at a time), or by anyone with the code on a
  new device (an hour at a time). A grown-up's number gets past both.
- **A child who ticks the parent box** with their own Google account
  stores that account's email. The box and its wording are the only
  guard.
- **Someone with about 50 Google accounts a day** could keep sign-up
  closed. The owner can raise the ceiling.
- **The owner's family shares one code** across up to 40 homes. Each home
  can see the list of picked names, and "New code" there breaks every
  slip at once.
- **Someone who knows a family's code** can kill each number as it is
  made, with 5 wrong tries. "New code" stops them.
- **A new family's first days are tight**: 12 saves a day until one
  sentence is approved.
- **Deleting a kid deletes approved sentences** from the gallery too.

## Out of scope (deferred)

- A parent seeing their kid's writing, feedback or progress: the later
  parent page. The data link is ready for it.
- A teacher page, and teachers running classes or more than one group.
- Handing a kid from one grown-up to another.
- Sign-up without Google (an emailed link).
- Screening sentences for personal details: the reviewer's own piece.
- A private mode for a kid on a shared family device.
- Holding back a family automatically when its sentences keep being sent
  back.
- A number as a picture the kids' tablet scans.
- Signing in with the device's own lock (a passkey), or a picture
  password.

## Open questions

1. **Pausing sets sentences aside by changing their state** with a mark,
   so the reviewer's code stays untouched. The other way is one filter
   line in the reviewer's and tagger's queues, which belongs to the
   sessions that own them. To settle before task 17.
2. **The device cookie** lasts up to a year on a kid's device and holds
   only app-made ids. For the lawyer.
3. **The parent-or-guardian box.** A tick can't prove age. For the lawyer.
4. **The bot check.** Turnstile's current terms and free allowance are
   not checked, and it loads an outside script on the sign-up page.
5. **What a kid types stays the largest gap**: a child can write their own
   name or school in a sentence. Nothing in V1 changes that.

Settled by the owner: a parent's email is stored and their name is not;
kids get no "My slip".
