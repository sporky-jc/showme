# Spec: Parents sign up their kids — V1

Status: approved by the owner on 2026-12-03 (fifth draft, after three rounds of independent review)

## Objective

A parent signs up with Google, adds their kid or kids, and gets a sign-in
badge for each. The kid gets in alone, most days with one tap on their name, and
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
| The paper with all three | sign-in badge ("badge" for short) | "your badge" | — |
| The grown-up's help | start code | "the code from your grown-up" | a start code |
| The device | this device | "this computer or tablet" | the device cookie |

Kid-facing buttons: "I'm a kid", "Let someone else write", "Forget me on this computer".
The home page's button is "Let's write", for kids and grown-ups alike.
(The badge was called a slip until 2026-12-07; the owner renamed it.)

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

- The sign-up page asks first, before Google shows: "What year were you
  born?" Nothing is stored. Someone under 18 reads "Ask a grown-up to
  sign you up", Google never shows, and the page gives the same answer
  on that device for a day, whatever year is typed next.
- Then six short points on what we keep and what is public, a box to tick
  ("I am the parent or guardian of the kids I add, and I say yes to the
  points above"), a bot check, and Google's button. The day and which
  version of the words they saw are saved with the account
  (`client/src/saidYes.ts`), and My kids shows both.
- Signing up makes a grown-up profile and its one family, with a code.
  A family has no name and no grade.
- **A grown-up's profile holds their Google account id, their email and
  their yes, and no name.** The email is there for one reason: so the owner can
  reach a parent when it matters (a worrying sentence, a paused family,
  a problem with the account). Nothing shows it to anyone but the owner.
- An unknown Google account that didn't come through the sign-up page
  stores nothing and reads: "No account yet. Grown-ups can sign up. Kids:
  tap 'I'm a kid', then type your code."
- A Google account the site already knows is just signed in (but "Sign
  up" with a student's account says it's for writing here, and to use
  another Google account; since Jan 2027). Signing in
  or signing up never changes what an existing profile is: a student
  stays a student. If one of them is really a parent, the owner presses
  "This one is a parent" on the "Still signing in with Google" list,
  which also deletes the name held for them.
- The pop-up first asks "Who's here?": "I'm a kid" or "I'm a grown-up".
  A grown-up then picks "Sign up" (the birth-year question first) or
  "Sign in with Google" (never the year: that is how a returning grown-up,
  the owner included, gets back in). A kid gets one box, "Type your code",
  for a badge's code or a start code, or, for today's Google students,
  "I use Google", so they get in exactly as
  today, without the birth-year question.
- A deleted account can't sign up again for 30 days. (Only a scrambled
  copy of its Google id is kept for that, then dropped.)
- A grown-up who isn't an admin lands on My kids, sees Home, Gallery and
  My kids in the menu, and their sentences are refused by the server.
- Google never offers itself: no One Tap, no automatic sign-in. Its button
  shows, and its script loads, only on a Google step: a grown-up's (after
  the box is ticked, on sign-up) or a Google student's.

### My kids

One page, for the grown-up's own family only:

On the page:

- With no kids yet: one button, "Add your first kid". It adds the kid and
  opens the start panel (below) at once.
- "Add a kid" makes a kid with a picked name and secret words. "Pick
  another name" works until that kid has signed in once.
- Per kid: "Get Brave Otter writing" ("Set up another device" once a
  device knows them), which opens the start panel, and how many devices
  know them. The first kid no device knows has the page's one coral button.
- Everything else for a kid is under "More for Brave Otter": the secret
  words, "New secret", the badge, "Pick another name", "Remove", and what
  follows here.
- The family's code, which is on every badge, and "New badge code".
- "Sign out on every device", always there: ends every sign-in they have and makes every device forget
  them, without changing their secret words.
- For each kid, "Keep this notebook private": a device that knows the
  kid then asks for their secret words when their name is tapped. Off to
  start. For a kid who shares a device and wants their writing kept from
  a brother or sister.
- "New secret", "New badge code" and removing a kid each warn first: "Old badges
  stop working."
- Removing a kid and "Delete my account" take 7 days to happen, show as
  waiting on the page, and can be cancelled there. So a press made by
  mistake, or by a kid who got into the page, doesn't destroy anything.
- One honest line: "Use My kids on your own phone. On a device that knows
  your Google account, a kid could open this page."

### A kid gets in

Sessions stay one hour for everyone, as today. What makes it easy is the
**device cookie**: a signed cookie listing the kids this device knows.

- An entry holds a kid's app-made id and a long random key made for that
  device. Nothing else: the family and its code are looked up from the
  kid, never stored on the device. The server keeps, on the kid's
  profile, the list of devices that know them (10 at most), each with a
  scrambled copy of its key and the date it lasts until.
- Tapping a name starts a normal one-hour session if the key matches one
  on the kid's list, its date is ahead, and the family isn't paused. It
  then moves the date out again.
- "Sign out on every device" empties the kid's list, so every device's
  key stops working at once.
- An entry a grown-up's start code or "Right here" made lasts a year from its last use. One a
  kid made by answering the question lasts 30 days from its last use.
- A device knows 8 kids at most.
- **A kid isn't thrown out every hour, and never loses a sentence.**
  - On a device that knows the kid, when a session runs out the site
    quietly starts a new one and sends the save again.
  - A kid whose notebook is kept private, or who is on a device that
    doesn't know them, is asked for their secret words once the hour is
    up. Their words stay on the page, and the save goes through after.
  - What a kid has typed and not yet saved is kept on the device until a
    save succeeds, so it survives a closed page or a sign-in that was
    ended on purpose ("New secret", pause). That kid reads: "Ask your
    grown-up to get you back in. Your words are safe here." (An edit left
    with an empty box opens on the saved sentence again.)
  - Every save says which kid it is from, and the server refuses one that
    doesn't match who is signed in. So with two kids in two tabs, one
    kid's sentence can never land in the other's notebook.
- The sign-in, tap, start code and forget requests are accepted only as the
  site's own (JSON only, and the request must come from the site), so
  another website can't change what a device knows.

The ways in, easiest first:

1. **Tap your name.** The home page shows the kids the device knows: one
   kid gets "Welcome back, Brave Otter!" and "Start writing", more get
   "Who's writing?" and a button each. "Someone else" opens the pop-up,
   which has the same names. Most days one press is all a kid does. (A kid
   whose notebook is kept private also types their secret words.) A paused
   family's kids are named with "Writing is paused for now." The page asks
   for the names only if the browser holds a yes-or-no mark that the
   device knows a kid; an answer with no kids takes the mark off.
2. **A start code from your grown-up.** On My kids, "Get Brave Otter
   writing" first asks "Where will Brave Otter write?":
   - "Our phone, tablet or computer": a code, and the device remembers the
     kid. "Add a brother or sister" makes a new code for all of them.
   - "A school or library one": a code for that kid only, and the device
     remembers nothing.
   - "Right here, on this device": no code. After a warning, one press
     signs the grown-up out and the kid in, and the device remembers them.
   A code is 8 letters and digits, shown as a picture to scan and as letters
   to type. It finds the kid by itself, works once and lasts 30 minutes. Any
   change to who it is for, or whether it remembers, makes a new code and
   ends the old one. A scanned one opens `/start#CODE`: the page takes the
   code out of the address and says "Hi, Brave Otter!" before using it. If
   someone else is here it names both ("Switch to Brave Otter?").
3. **Your badge.** "I'm a kid", then the code in the one box, tap
   your name, type your secret words. For a new device with no grown-up
   near.

After a kid's first badge sign-in on a device, one question:
**"Is this your family's computer or tablet?"**

- "Yes, it's ours": the device knows the kid from now on.
- "No, it's at school or a library": the device remembers nothing.
- The two buttons look the same: neither is the coral one. Closing the
  question without answering counts as "No".

(A start code skips the question: the grown-up chose.)

"Who's writing?" gets its names from the server, which reads the device
cookie: the page itself can't.

While signed in, a kid's menu has:

- Their whole picked name, so they can see whose notebook is open.
- "Let someone else write": back to "Who's writing?". The device still
  knows them.
- "Forget me on this computer": asks first ("You will need your badge to
  get back in"), then removes them from this device only.

Kids have no "Log out", and for a kid the server's log-out only ends the
session on that device. (Today's Log out signs a user out everywhere; it
stays that way for grown-ups.) Only the kid who is signed in can forget
themselves on a device; nobody can forget someone else from "Who's
writing?".

"I forgot", on the secret words: "Ask your grown-up. They can help you on
My kids."

A kid can't look up their own secret words: only their grown-up can. A
kid alone who has lost both the device and the badge waits for a grown-up's
start code, which a grown-up can get from any phone.

What ends a kid's sign-ins on every device: "New secret", "Sign out on
every device", removing the kid, pausing the family, and the move from
Google. Nothing a kid or a brother or sister can press does.

Wrong tries, as built: wrong secret words make the next try wait (5
seconds after the third, then longer), never lock. A device that knows
the kid has its own count (5 minutes at most); every other device shares
one (an hour at most). 

A start code has no waits: it is one of about 378 billion, works once, and is
used up by one single step in the database, so two devices can't both use
it. The waits on secret words never hold it up, so a grown-up can always get
a kid back in.

### The automatic guards

So the owner is never the bottleneck:

- **One family per grown-up, 6 kids at most**, enforced so that requests
  sent at once can't pass it. (The owner may have many families, one for
  each home they look after: see "Moving today's Google students".)
- **A bot check** on the grown-up sign-up page only, never on a page a
  kid uses. Planned: Cloudflare Turnstile.
- **A daily ceiling** on new families (50 to start), counted in the
  database by Pacific day. Past it, sign-up pauses by itself until the
  next day and the owner is told. The owner can change the number on the
  Teacher page, with no deploy.
- **A daily writing budget for each kid**, counted in the database: 10
  saves a day, and 5 a day until the kid's family has had a sentence
  approved. An edit counts as a save. (Today's per-kid limit lives in
  each server's memory, so it can't be relied on. With the cap of 6 kids
  and the daily ceiling on families, a day's worst flood is a known
  number.)
- What already holds: nothing a kid writes shows until reviewed.

### Pause a family (the owner)

- On the Teacher page, each waiting sentence shows a short family tag,
  with "Pause this family" there.
- Pausing ends every sign-in the family's kids have and takes their
  waiting sentences off the Teacher page and its counts. Nothing about
  the sentences themselves changes, so unpausing brings them back as
  they were. (Scribbles may still read the few that were already
  waiting; no new ones can arrive.) Every way in then tells a kid:
  "Writing is paused for now. Ask your grown-up." The grown-up can't add
  kids, renew secrets or get start codes while paused.
- After unpausing, kids get in again with a badge or a start code.

### Remove

- A grown-up can remove a kid: the kid's sign-ins end, and everything of
  theirs is deleted: the profile, their sentences, the copies of those
  sentences in the reviewer's records, and the likes they gave. It frees
  one of the six places.
- One thing stays: a sentence held as worrying that the owner hasn't
  decided yet. It is kept under a stand-in author, "Removed kid", until
  the owner has looked.
- A grown-up can delete their account: their family, kids and profile
  go.

### Moving today's Google students (the owner)

- The owner moves a student into a family of the owner's, one family for
  each home (brothers and sisters together), with the student there. So
  each home has its own code, and one home never sees another's names.
  The owner's My kids page lists those families (60 at most) and makes a
  new one when a student from a new home is moved. In the same sitting the owner gets
  a start code, sets up the student's device, and the badge goes home.
- The move keeps the same profile document, so sentences, likes and seen
  refreshers stay. It gives the profile a new app-made `kid-` id, a
  picked name and secret words; rewrites that id on the student's
  sentences (`GID` and `dayKey`); deletes email, last name and grade; and
  ends the student's sign-ins.
- It is all or nothing, or safe to run again after a failure.
- Afterwards the same Google account reads "No account yet... Kids
  with a badge...", and no document holds the old Google id.
- Until moved, a student signs in with Google exactly as today.
- The owner's My kids page lists "Still signing in with Google".
- Later, a tutoring student's own parent can't take over yet: handing a
  kid to another grown-up is out of V1.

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
working. The rows use the names as they were when each was built: since
2026-12-07 the "slip" is the "sign-in badge", "I have my slip" is "I have
my badge" (behind "I'm a kid"), and "I sign in with Google" is "I use
Google" or "Sign in with Google". Everything is off unless the `classCodes` flag is on.

| # | Id | What | Depends on |
|---|---|---|---|
| 1 | `flag` | The `classCodes` flag, server and client. With it off, the site and `/auth` behave exactly as today. | — |
| 2 | `longer-code` | Codes are 8 characters, shown in two groups of four. | — |
| 3 | `family-model` | One family per grown-up (many for the owner), with no name or grade, and a paused mark (unused yet). The family routes move to `/Family`, for role `grownUp`, own family only; `/Admin/classes` goes. The 6-kid cap, enforced safely. The test login gains a test parent whose `fresh` empties its family and whose kids are test accounts. | 1 |
| 4 | `kid-sign-in` | The slip sign-in routes from the branch, changed: no device is remembered yet, the class name is no longer sent, the words say "your grown-up" and "code", requests are JSON only from the site, and a kid's log-out only ends that device's session. | 1, 2, 3 |
| 5 | `device-cookie` | The device cookie and the server's list of devices that know a kid: the names for "Who's writing?", "tap your name" (with secret words for a private notebook), "forget me". Sessions stay one hour. | 4 |
| 6 | `grown-up-sign-up` | The server side: sign-up with the box ticked makes a grown-up (Google id and email, no name) and their family. The rules for unknown, known and deleted accounts. | 1, 3 |
| 7 | `my-kids-page` | The page, behind the flag: add a kid, pick another name, show and renew secrets, print slips, "New code", how many devices know a kid and "Sign out on every device", "Keep this notebook private", the warnings. | 3, 5 |
| 8 | `grown-up-home` | A grown-up lands on My kids; their menu; their sentences refused. | 6, 7 |
| 9 | `sign-up-page` | The sign-up page: "What year were you born?", then Google behind "I'm a grown-up", the box, no One Tap, the "Got a slip?" line, and "I sign in with Google" for unmoved students. | 6, 8 |
| 10 | `sign-up-guards` | The bot check and the daily ceiling, with the owner's setting. | 9 |
| 11 | `writing-budget` | The daily writing budget for each kid. | 3 |
| 12 | `join-screens` | "I have my slip" (the one coral button): code, name, words. "I forgot". The Welcome page's button follows. | 4, 9 |
| 13 | `who-is-writing` | "Who's writing?", the family-device question, tap your name. | 5, 12 |
| 14 | `keep-writing` | A session that runs out never costs a kid their sentence. | 13 |
| 15 | `kid-menu` | The whole picked name, "Let someone else write", "Forget me on this computer"; no Log out for kids. | 13 |
| 16 | `grown-up-number` | "Get a number for your kid" ("Just this once" or "This is our device") and "I have a number from my grown-up". Since replaced by start codes (`tasks/claude-simple-sign-in-plan.md`). | 7, 13 |
| 17 | `pause-family` | The family tag in the queue, pause and unpause; every way in honors it. | 3, 5, 16 |
| 18 | `remove` | Remove a kid; delete my account; the 7-day wait. | 7 |
| 19 | `move-students` | The owner's families, the move, "Still signing in with Google" and "This one is a parent". | 4, 7, 16 |
| 20 | `privacy-notice` | A short page for grown-ups saying only what is true when it ships. | all above |

## Success criteria

1. Signed out, a grown-up can sign up, add a kid and see that kid's badge,
   using only the site. (Checked by hand by the owner on staging: test
   accounts can't use Google.)
2. With that badge alone, on a device that has never seen the site, the kid
   reaches the Write page.
3. A kid's profile holds a picked name, an app-made id, its family and its
   secret words, and no email, last name or grade. A parent's profile
   holds a Google account id and an email, and no name. No answer a
   parent or kid can get holds any parent's email.
4. A parent's requests reach only their own family. A parent can't open
   the Teacher page or any `/Admin` route, and can't save a sentence.
   Removing a kid or deleting the account can be cancelled for 7 days.
5. A parent can't add a 7th kid, even with requests sent at once. Sign-up
   refuses without the bot check or the box, and never shows Google to
   someone who gave a year that makes them under 18. Past the daily
   ceiling, sign-up is refused and the owner is told. A kid past their
   daily writing budget can't save more that day.
6. An unknown Google account that didn't come through sign-up stores
   nothing. With `classCodes` off, `/auth` behaves exactly as today.
7. On a device a grown-up set up with "Our phone, tablet or computer", a kid gets in
   a week later, and 100 days later, by tapping their name. After "A
   school or library one", nothing about the kid is left on the device. After "No, it's at school or a library", nothing
   about the kid or the family is left on the device.
8. Two kids of one family take turns on one device with "Let someone else
   write". Doing so, or "Forget me on this computer", never signs a kid
   out on another device.
9. A grown-up's start code gets its kids onto a device with no secret
   words typed. A used, expired or wrong code gets nobody in; two
   devices can't both use one; and a right code works whatever the waits
   on secret words are.
10. "New secret", "Sign out on every device", removing a kid and pausing
    a family each end that kid's sign-ins on every device, tapped names
    included. Nothing a signed-in kid can send does.
11. A paused family's kids can't get in by any way, read why, and their
    waiting sentences are out of the queue.
12. After a kid is removed, nothing of theirs is left in any collection,
    except a worrying sentence the owner hasn't decided yet.
13. A moved student keeps every sentence and like; signing in or up never
    turns a student into a grown-up by itself; is still found by the
    teacher queue, the reviewer queue and the tagger queue; and no
    document holds their old Google id. An unmoved student signs in with
    Google exactly as today.
14. No session lasts longer than one hour, for any role. A kid whose
    session runs out while writing keeps their words and their save goes
    through after they are back in. With two kids in two tabs, no save
    lands in the wrong notebook.
16. A request from another website can't change what a device knows or
    sign anyone in.
17. One Google account that signs up, deletes and signs up again can't get
    a fresh writing budget or use up the daily ceiling.
18. After "Sign out on every device", no device's cookie gets that kid
    in, copies included.
19. A kid whose notebook is kept private can't be opened from "Who's
    writing?" without their secret words.
20. Two homes the owner looks after have different codes, and neither can
    list the other's names.
15. The existing QA Wolf flows still pass, and new flows cover: a test
    parent adds a kid and shows the secret; a kid joins with a badge; a
    kid joins with a start code; two kids take turns on one device.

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
  reach My kids and the join screens. A test parent's kids get ids that
  start `test-kid-`, so their sentences stay out of Scribbles' queue and
  the owner's real queue, as every test account's do.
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

Fixed in the design above: a brother or sister tapping the wrong name
("Keep this notebook private"); forgetting someone else on a device (only
you can forget yourself); a child ticking the parent box (the birth-year
question); the owner's students sharing one code (a family for each
home); a new family's tight first days (the budget is per kid); a start code
leaving kids on a public computer ("A school or library one").

Left, because they come with the idea or because the fix cost more than
the risk:

- **Whoever holds the grown-up's Google sign-in holds the family.** On a
  family computer that knows the grown-up's Google account, a kid who
  gives a grown-up's birth year can open My kids, read a brother's or
  sister's secret words and press "New secret". A lock number was
  designed and dropped: a kid could reset it in a day, and it cost three
  pull requests and one more thing for every parent to remember. What is
  left guards the worst of it: removing and deleting wait 7 days and can
  be cancelled.
- **A copied device cookie works until "Sign out on every device".**
  One-use passes were designed and dropped: they would have signed real
  kids out everywhere after an ordinary lost connection. Anyone able to
  copy the cookie can already tap the name on that device.
- **A kid can't see their own secret words.** A kid alone, with no device
  that knows them and no badge, has to reach a grown-up.
- **Wrong words still slow a kid's next try.** It can't lock a kid out,
  and a grown-up's start code gets past it.
- **Whoever uses a start code first gets in as that kid.** It works once,
  for 30 minutes. "Sign out on every device" and "New secret" undo it.
- **About 50 Google accounts a day could keep sign-up closed** for that
  day. The owner is told and can raise the ceiling.
- **A kid who answers "Yes, it's ours" on a public computer** stays
  tappable there for 30 days from its last use. "Sign out on every
  device" ends it.
- **Removing a kid removes their approved sentences from the gallery.**
- **The birth-year question can be lied to.** For the lawyer.

## Out of scope (deferred)

- A parent seeing their kid's writing, feedback or progress: the later
  parent page. The data link is ready for it.
- A teacher page, and teachers running classes or more than one group.
- Handing a kid from one grown-up to another.
- Sign-up without Google (an emailed link).
- Screening sentences for personal details: the reviewer's own piece.
- Holding back a family automatically when its sentences keep being sent
  back.
- Signing in with the device's own lock (a passkey), or a picture
  password.

## Open questions

1. **The device cookie** lasts up to a year on a kid's device and holds
   only app-made ids. For the lawyer.
2. **The parent-or-guardian box and the birth-year question.** Neither
   proves age. For the lawyer.
3. **The bot check.** Turnstile's current terms and free allowance are
   not checked, and it loads an outside script on the sign-up page.
4. **What a kid types stays the largest gap**: a child can write their own
   name or school in a sentence. Nothing in V1 changes that.

Settled by the owner: a parent's email is stored and their name is not;
kids get no "My badge"; My kids has no lock number in V1.
