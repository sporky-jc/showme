# Plan: a much simpler way in, for parents and kids

Asked by the owner on Dec 26 PT, after trying it on staging: "it is pretty
tedious, family code, username and such. Any way to simplify this and make
it very user friendly?" Then: "I like the new sign-in and sign up idea,
audit this plan then mock it up with a few designs."

Everything here is behind the `classCodes` feature: on for staging, off for
production. No real family uses it yet.

## Size

Big: sign-in (`backend/controllers`, `backend/config`), kids' safety, and
new screens.

Stops: this plan, Audit A, mockups (3 designs), Audit B, the owner's pick,
then build (tests first), Audit C at high with the accessibility auditor,
the low security scan, and a look at staging.

## Goal

A parent gets a kid writing on a new device with one press on My kids, and
the kid types one short code at most. After that the kid gets in with one
press on the home page.

| | Today | After |
|---|---|---|
| Kid, new device, with a badge | 7 presses; types a code and three words | the same, as a backup |
| Kid, new device, parent near, phone or tablet | code, then a number | scan, then 1 press |
| Kid, new device, parent near, computer | code, then a number | types 1 code |
| Kid on the parent's own computer | as a new device | the parent presses once |
| Kid, every other day | 2 presses | 1 press |

How we'll know it worked after merge: the owner sets up a made-up kid on
staging each way, on a phone and on a computer; then two QA Wolf flows
(a parent gets a kid in with a code; a parent reads the yes).

## What changes

### 1. A start code, in place of the number

- On My kids each kid has one big button, "Get Brave Otter writing". It
  makes a **start code**: 8 letters and digits, from the same easy-to-read
  set as the family code (`utils/kidWords.ts`). It works once, for 30
  minutes. It is for that kid, and can also carry brothers and sisters who
  share the device ("Add a brother or sister"): then it ends on "Who's
  writing?", as a number does today.
- The code is shown two ways: as a picture to scan (a QR code) and as
  letters to type, with "Works until 4:30" and "Get another code".
  (The family code's button becomes "New badge code".) No ticking clock. The picture's text alternative points to the letters.
- The picture holds `https://<this site>/start#<code>`. The part after `#`
  is never sent to a server by the browser. The page takes it out of the
  address bar at once, and sends it only in the body of a POST.
- The server keeps only a scrambled copy (HMAC, as the number has today).
- The device then remembers the kids for a year from the last use, as a
  number with "This is our device" does. "Is it a school or library
  device?" gives a code that remembers nothing.
- **Any change to who a code is for, or whether it remembers, makes a new
  code and ends the old one.** So a code never does more than the screen
  beside it says.
- The picture is drawn in the browser by a small library. No outside
  service sees the code.
- It replaces the 6-digit number: its route, screens, tests and fields go.

### 2. "This device"

- One press: the server swaps the parent's session for the kid's and
  remembers the kid here.
- The panel says before the press: "You will be signed out of Show ME.
  You stay signed in to Google here, so a kid could open My kids." For a
  kid's own device it points to the code.

### 3. The kid's side

- `/start` and the pop-up share one screen: "Hi, Brave Otter!" with "Start
  writing" and "That's not me". Looking doesn't use the code up; "Start
  writing" does. So a link checker can't spend it, and nobody is signed in
  as someone without seeing the name first.
- **Someone is already here.** If anyone is signed in, or the device knows
  other kids, the screen names both: "Sunny Fox is writing here now.
  Switch to Brave Otter?" with "Switch" and "Stay as Sunny Fox". A signed-in
  grown-up reads that they will be signed out. When the device
  only remembers Sunny Fox, it says "This device knows Sunny Fox" instead.
  Unsent words stay with the kid who typed them; a Google student, whose
  words would be cleared, is told before "Switch".
- In the pop-up, "I'm a kid" goes straight to one box: "Type the code from
  your grown-up or your badge." A start code goes to "Hi"; a family code
  goes on to "Tap your name" and the secret words, as today. One refusal
  covers both kinds. "I have my badge" and "I have a number" go; "I use
  Google" stays as a small link.
- Offline, the page keeps the code and says "Try again". A reload with no
  code shows the box.
- After a badge sign-in the question "Is this your family's computer or
  tablet?" stays.

### 4. Every day: names on the home page

- On a device that knows kids, the home page itself shows them: one kid,
  "Welcome back, Brave Otter!" and "Start writing"; more, "Who's writing?"
  and a button for each. A small "Someone else" opens the pop-up. A paused
  family's kids see the same words as in "Who's writing?" today.
- A kid whose notebook is kept private still types their secret words.
- The page asks the server for the names only if this browser holds a mark
  that the device remembers a kid (yes or no, nothing about the kid). It
  is set only when the device is remembered (or the server names a kid it
  knows), and cleared when the server answers that it knows no kid.
  ("Forget me" doesn't clear it: a brother or sister may still be known.
  The home page comes next, and its answer clears it if nobody is.)
- Until the names come, "Let's write" shows, as on any other device.

### 5. The parent's side

- With no kids yet, My kids is one big button: "Add your first kid". It
  adds the kid and opens the start panel at once. (A kid made at sign-up
  was dropped: two sign-ups at once could make two, and the parent said
  yes for "the kids I add".)
- A kid's card shows the name, the big button and how many devices know
  them. Secret words, badge, private notebook, "Sign out on every device"
  (now always there) and remove go under "More". The family code goes with
  the badge.
- The birth year, the six points, the tick, the person check and Google
  stay: they wait for the lawyer.

### Order of the pull requests

Each changes Privacy, the spec and its tests for what it does.

1. The server: start codes and "this device". No screen.
2. The kid's side: `/start`, the one box, and with it the badge's words and
   the server's "No account yet" line (`auth.ts`, `wayIn.ts`), together.
   "I have a number" stays until 3, as My kids still makes numbers.
3. My kids: the first kid, the big button, the panel, "More"; "I have a
   number" goes from both ends.
4. The home page's names. Also: after "Start Brave Otter here" the keyboard
   lands on the new home page's heading.
5. The number's route and fields removed from the server, with the last
   traces: `oneFamily` in the contract, the `/auth/number` case in
   `interceptors.test.ts`, and "New code" in `classes.ts` comments.
   A family that got a number before this may still hold its old scrambled
   copy: nothing reads it, it ran out long ago, and it goes only with the
   family (removing a kid leaves it). Only staging can have one
   (production never had the feature on).

Then the QA Wolf flows. Production stays off throughout.

## Three designs to mock up

Each on a phone and a computer. They differ in what the parent sees after
"Get Brave Otter writing". The kid's side is the same for all three.

- **A. Code first.** The panel shows the picture and the code at once.
  "This device" and the other choices are smaller, under it.
- **B. One question first.** "Where will Brave Otter write?": our phone or
  computer, a school one, or right here. Then only what that needs.
- **C. This device first.** The big button starts the kid here; "On another
  device" is a link. Fewest presses at one shared computer, but it leaves
  the parent's Google sign-in within reach most often.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With `classCodes` off, everything is exactly as today | the flag-off tests, unedited | PR 4: yes; the home page asks for no names. PR 5: yes, `startCode.test.ts`. |
| No account without the yes, the birth-year question and the person check | those cases in `grownUpSignUp.test.ts`, `signUpCheck.test.ts`, `Login.test.tsx`, unedited. Other cases change only where they name "I have my badge" or "I have a number" (such as `grownUpSignUp.test.ts:46`); each is listed in its pull request | |
| Opening a link never signs anyone out or in by itself, and a switch always names both people | new tests: a kid, a grown-up and nobody signed in | PR 2: yes, `LoginStart.test.tsx`: a kid, a grown-up, a Google student, nobody. |
| A code never remembers more than the screen beside it says | new tests: each change ends the old code | PR 3: yes, `MyKidsStart.test.tsx`: another place, a brother or sister and "Get another code" each take the old one off the screen; the server ends it (PR 1). |
| Brothers and sisters can be set up on one device in one go | new tests | PR 1: the server, yes. PR 3: the screen, yes. |
| A badge still gets a kid in, with the waits on wrong words | `kidLogin.test.ts` | PR 5: yes; only the lines about `oneFamily` changed. |
| A start code works once, for its kids only, for 30 minutes; never for a paused family or a kid being removed | new tests, including two uses at once | PR 1: yes, `startCode.test.ts`. |
| "New secret", "New code", "Sign out on every device", pausing and removing end a live start code | new tests | PR 1: yes. Each rule was broken on purpose and a test failed. PR 5: still yes, with the number gone from the same writes. |
| A device a parent set up lasts a year; one a kid said yes to, 30 days; "don't remember" leaves nothing | `kidLogin.test.ts` and new tests | PR 1 and 5: yes. The number's cases for a full device, "Forget me" and a pause moved to `startCode.test.ts`. |
| A private notebook still asks for the secret words | tests | PR 4: yes, from the home page too, `HomeNames.test.tsx`. |
| No answer or log holds a stored code; no page sends a code to another site | `privacy.test.ts`, a new test | PR 2: the code leaves the address at once and goes only in a request's body (`LoginStart.test.tsx`, and seen in a browser). PR 3: the picture is drawn in the page; seen in a browser, no request holds the code. |
| Only the site's own requests can start a session or change what a device knows | `kidLogin.test.ts`, new cases | PR 1 and 5: yes. |
| Nobody loses unsent words when another kid starts on the device | `Write.test.tsx`, `drafts` tests | PR 2: yes; a Google student is told first, since theirs go. |
| Google never loads on a kid's step | `Login.test.tsx` | PR 2: yes, unedited for the check itself. |
| House rules: real buttons, 44px, tokens, reduced motion, plain words, picked names only | tests, the accessibility auditor | PR 3: seen at 1100, 390 and 320px, with 200% text and in high contrast; the picture was read back by a scanner program. |
| Names QA Wolf flows use: "Let's write", "I'm a kid", "Sign in" | the pull request lists any that change | PR 2: these three are unchanged. "I have my badge" and "How do you get in?" are gone. PR 3: unchanged again; no flow opens My kids or presses "I have a number". PR 4: a browser the server never named a kid to still has "Let's write"; only a device that knows kids shows "Someone else" instead. |

## Known limits to accept or fix

- Whoever uses the picture or the code first gets in as that kid. It lasts
  30 minutes and works once; "Sign out on every device" and "New secret" undo it.
- A ninth kid on a full device pushes out the oldest, as today. The answer
  should say who (older; its own small fix).
- Some phones open a scanned page in a small viewer of the camera app, not
  the usual browser. The device is then remembered only there. To try on a
  real iPhone, iPad, Android phone and Chromebook before the last step.
- Most computers can't scan: they use the code.
- A code taken off the screen by "Back" or "Close" still works until its
  time is up, or until a new one for that kid is made.

## Tools

Defaults. Security: the low "scan changes" for each pull request that
touches `backend/controllers` or `backend/config`.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | A: the plan, security (fresh agent) | 10 important, 7 nits, 1 older: a link could switch who is signed in without asking; brothers and sisters lost the one-go setup; "don't remember" could be picked too late; "this device" leaves Google open; order of the pull requests; Privacy; a kid made at sign-up | All 10 fixed above; nits taken; the older one noted. |
| A2 | A: the fixes only (same agent) | 9 of 10 settled. 1 important: "I have a number" would go before My kids stopped making numbers. 4 nits. Ready to mock up. | All fixed above. |
| B1 | B: the mockups (accessibility, fresh agent) | 6 important, 6 nits, 1 older. Recommends B: the school choice comes before a code exists. | In the mockups: titles clear of the close button, the web address beside the code, "will remember", "Get another code", the warning step. Left for the build: below. |
| C1 | C: pull request 1, the server (high, fresh agent) | 0 important, 4 nits: a refusal could leave a dead cookie on the device; two rules with no test; a comment not quite true. | All fixed, each with a test that fails without it. The Privacy line for codes goes with the first screen that makes them (3). |
| C2 | C: pull request 2, the kid's side (high, fresh agent), and an accessibility audit of the built screens | 2 important: "Stay as Sunny Fox" and "That's not me" did nothing useful once "Switch" was pressed; after a scan the new heading might not be read out. 10 nits, 4 older. | Both fixed, each with a test that fails without it. Fixed too: the feature-off heading and sign-out line are as before, the code used is always the one looked up, a kid's own code never signs them out, an empty box takes the keyboard, dead styles gone. Left: a second scan while the first is signing in; a scanned code when the features can't be asked (the site opens on the home page and the code still works); two alerts to check by ear. |
| C2, round 2 | The fixes only (the same two agents) | All settled. 0 important, 3 nits. | Two fixed. Left: a second Enter in an empty box may be silent. |
| C2, scan | Low "scan changes" | 0 findings | |
| C3 | C: pull request 3, My kids (high, fresh agent), an accessibility audit of the built screens, and a security audit | 4 important: "Right here" got stuck after a lost answer; Escape pressed over and over while waiting broke the panel (found twice); a test about Google's script went by mistake; messages could sit below what a small screen shows. 19 nits, 6 older. | All 4 fixed, each with a test but the last (seen in a browser). 14 nits fixed. Left: a code off the screen still works (Known limits); the keyboard after "Start here" and the number's last traces go with steps 4 and 5; a few to check by ear. Older ones noted. |
| C3, round 2 | The fixes only (the code and accessibility agents) | All but one settled. 1 important, from a fix: after "Copy code" or "Get another code", a code that ran out no longer said so. 5 nits. | Fixed, with a test. 2 nits fixed. Left: two coral buttons in rare mixes; with very big text a message can push the pressed button out of sight; on a very slow connection, a request left behind can end the newer code ("Get another code" fixes it). |
| C4 | C: pull request 4, the home page (high, fresh agent), an accessibility audit of the built screen, and a security audit | 2 important: a home page left open kept old names (a family no longer paused, a notebook made private, a device told to forget); the greeting took the keyboard again on every Back and reload. 18 nits, 5 older. | Both fixed, each with a test. The names are asked for again when someone comes back or the pop-up closes; the greeting is once per sign-in. Most nits fixed. Left: nothing extra is said when the names arrive. |
| C4, round 2 | The fixes only (the same three agents) | 1 important, what was left of the first: with the mark already taken off by another tab or the pop-up, an open page kept the name. 9 nits. | Fixed, with tests. The room kept for the names on a phone made the page jump more, so it is gone. Left: "Sign in" in the top bar still opens the pop-up while a kid is getting in; a page back from the browser's cache can still meet a late sign-out. |
| C5 | C: pull request 5, the number gone from the server (high, fresh agent) | 0 important, 4 nits, 4 older: the start code's refusals still used the old screens' words; two rules checked for the number had no check for start codes; an old saved number outlives a removed kid; words left in documents. | All fixed or written down (step 5 above). Two older comments fixed. Left: three older rules about a device's list have no test. |
| C5, scan | Low "scan changes" | 0 findings | |

### For the build, from Audit B

- The panel is a native `<dialog>` that scrolls; the code may break only
  between its two groups; names stack in one column. Checked at 320px and
  with 200% text.
- The code has a "Copy code" button; the box takes a paste, lowercase and
  missing spaces.
- A wrong or old code: "That code didn't work. Ask your grown-up for a new
  one.", tied to the box, read out, and what was typed stays.
- One coral button: only the first kid with no device gets it. Each kid's
  repeated buttons have the kid's name in their accessible name.
- The web address beside the code is the site the parent is on.

## The owner's OKs

- The idea, and three designs: "I like the new sign-in and sign up idea",
  Dec 26 PT.
- Which design: "Build design B", Dec 26 PT.
