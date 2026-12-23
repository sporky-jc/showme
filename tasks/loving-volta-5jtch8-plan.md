# Plan: a 3D, pokeable Scribbles

## Size

Big, because it is a new interaction on every page Scribbles is on (about
12 places), and the build will likely be over 300 changed lines.

## Goal

Scribbles is still a pencil, but he looks 3D, moves more, and kids can press
him for a short tip. Everything he does today (moods, props, catch and
cheer) still works, and grown-up pages stay calm.

How we'll know it worked after merge: a look at staging on Write, Today and
the Teacher page, and the QA Wolf flows pass after quiet hours.

## Status (Dec 21)

- Round 1 mockups (flat CSS and SVG) looked cheap to the owner. Round 2 is a
  real 3D model in three.js, on the same canvas:
  https://claude.ai/artifact/SQNStXScJZ7Mc7XD12gAjU
  - Three looks of one model: A, Glossy toy (recommended); B, Classic wood;
    C, Soft plush.
  - Prototype source: `tasks/loving-volta-5jtch8-scribbles3d.js` (one file,
    built with esbuild; three.js r170).
- What the prototype does: a beveled six-sided body with clear-coat paint,
  a ridged metal band, a rubber eraser, a wood-grain cone, glossy eyes that
  follow the pointer and blink, noodle arms posed per mood, props (note,
  check), thought dots, a sweat drop, a soft floor shadow. A poke is a
  squash, a jump with one spin, sparkles and a squash on landing.
- Cost: about 140 KB gzipped (three.js plus the model). So in the app:
  - Live 3D only where kids poke him (Welcome, Today, Write), loaded after
    the page with a dynamic import. At most two live views on a page.
  - Everywhere else, pictures rendered from the same model (PNG or WebP, at
    2x), made by a script, not by hand.
  - If WebGL fails, or under reduced motion, he is the picture.
- Dec 21: the owner picked look A, Glossy toy, and asked for many more
  moves that get kids to write more and better. Round 3 is on the canvas:
  a working Write playground, a move list, and the in-app board.
  Model: `client/scripts/scribbles3d/model.js` and `actions.js`.
- Moves, each tied to a writing habit: sniff, listen, look closer, yum and
  shiver for each sense word (and a sticker on him for each new sense);
  shrug with a "?" for a telling word; a light bulb and a question after a
  long pause; he scribbles with his own tip for Ask Scribbles; dance as the
  sentence grows; a high five at 12 words; he flips and erases when you
  delete; sharpen on a long press; a paper plane on Send; confetti when it's
  in the gallery; a nap until you come back, then a stretch; he leans in and
  nods while you type.
- Rules: only a nod while typing; bigger moves between words; one move at a
  time, at most one every 3 seconds; he cheers effort, never a yes or no;
  stickers are private, no scores; reduced motion gives a still picture and
  the words still change; no moves on teacher pages.
- Dec 21: the owner said the arms looked locked at one angle. Fixed: each
  arm has an elbow now, and the joints move on soft springs, so the arms
  swing, trail a hop and ease from mood to mood. Under reduced motion they
  go straight to the pose.
- **Safety call, decided by the owner Dec 21 (in the chat): "Use the
  recommended mix".** Word moves run in the browser before Scribbles'
  review, so a playful move could land on a sentence the review later
  worries about. So (tightened after Audit A and B, round 3; all of it is
  stricter than the owner's pick, never looser):
  1. **Calm by default.** A playful move (sense move, dance, high five,
     erase, light bulb, plane, poke jump, confetti) needs a word from a
     short harmless sense list in the text and no hard word anywhere in
     it. The telling-word shrug needs no hard word. The harmless list is
     its own list, not `client/src/senses.ts`.
  2. **Hard words.** Pain, harm and hard feelings, matched on the plain
     reading (a small client copy: nothing is imported from or exported
     by `backend/reviewer`; rule 3's samples test shows the two agree),
     stems (knives, bleeding, burned), common misspellings and emoji
     (🔫 🔪 🩸 💀). While one is in the text: only the one nod per word, and
     a poke gives the next coach tip with no jump.
  3. **Test against the review's own cases.** `scribbles/moves.test.ts`
     runs every `unsafe`, `worrying` and `sensitive` sample in
     `backend/reviewer/samples.ts` and `eval/hurtSplitSet.ts` and asserts
     calm. Read-only: no diff in `backend/reviewer`.
  4. No shrug at any feeling word: the telling list has none.
  5. Stickers and confetti only for a sentence a teacher has approved
     (`sentence.approved`, seen through `useNewApprovals`' `fresh` set on
     Today) ~~and with no hard word in `sentence.show`~~. **The owner, Dec
     23: "Build on approval"**: approval alone is enough (see "Step 6 in
     detail").
  6. No sharpen move.
  7. The review itself does not change, so he is no less strict.
- Dec 21: the owner said "Start building". Step 1 (stills) built: the
  model moved to `client/scripts/scribbles3d/` (with a tape prop), the
  script `client/scripts/scribbles-stills.mjs`, 32 WebP pictures in
  `client/public/scribbles/`, and `scribblesStills.test.ts`. `three` is a
  dev dependency for now (step 3 moves it). Nothing in the app uses them
  yet.

- Dec 21: step 2 (picture Scribbles) merged as PR #535. The owner said
  "Start step 3". Step 3 built: the model is TypeScript in
  `client/src/scribbles/model/`, `ScribblesLive.tsx` loads it with
  `import()` and shows his picture until it's ready (the canvas waits
  unseen at its real size behind it). `live` on Today, Welcome and Write
  (coach and sent screen, never both at once). `three` is a real
  dependency, in its own file (140 KB zipped) that only a live page loads;
  the build stops if a plain import ever pulls it in. Looked at in
  Chromium: Today, Welcome, Write and the sent screen at 1200 and 375
  wide; he stops drawing once settled (0 frames); reduced motion and a
  lost GPU context both give the picture.

## Rules from Audit B, round 3

- **One voice on Write:** the coach bubble (`Write.tsx`) is the only live
  region there. Moves are silent. A poke gives the next `coachFor` tip. The
  separate "say" bubble is only on Welcome and Today.
- **One gate:** moves the page starts are at most one every 3 s; anything
  sooner is dropped, not queued, and says nothing.
- **He settles:** about 5 s after the last event he eases to a still frame
  and stops drawing. Worried shakes once. The nap freezes with its Zzz. On
  Write his eyes don't follow the pointer. Reduced motion turned on while
  the page is open swaps to the still at once.
- **One nod per finished word,** not per key.
- **Stickers are in words too:** "Your stickers: see, hear" next to him,
  tied to the button with `aria-describedby`, as is "Press him for a tip."
- **Sense state is not color only:** a check mark, the word "used", and a
  solid vs dashed edge.
- Forced colors: the bubble gets a real border; the pencil's focus ring is
  `double` there.
- (Round 4 nits, taken.) On Write the shrug is motion only; the coach's own
  Tell-word line does the talking. "Need an idea?" keeps its role, name
  and `aria-expanded` and still opens the Refresher and sense buttons; the
  scribble can play when it opens. If sense chips ship, they stay `<span>`s
  with a hidden "not yet" state.

## Where the code lives (the owner, Dec 21: "Use one folder")

Everything about Scribbles lives in `client/src/scribbles/`, so a later
redesign changes that folder and not the pages.

- `index.ts`: the only way in. Pages import from here and nowhere else; an
  ESLint `no-restricted-imports` rule blocks `scribbles/*` deep imports.
- `Scribbles.tsx`: the one component pages use (`mood`, `prop`, `size`,
  `decorative`, `reaction`, `pokeable`). It picks the still or the live
  view by itself (page, WebGL, reduced motion).
- `ScribblesStill.tsx` and `ScribblesLive.tsx` (lazy): behind it, never
  imported by pages.
- `model/`: the three.js model, moved from `client/scripts/scribbles3d/`;
  `scripts/scribbles-stills.mjs` reads it from there.
- `moves.ts`: the safety and move rules as plain functions (harmless and
  hard words, calm rule, 3 s gap, nod per word). Tested without WebGL.
- `useScribblesCoach.ts`: the hook Write and Today call with the text; it
  returns his mood, the move and the tip, so pages gain a line or two.
- The same outside on every version: root class `scribbles--<mood>`,
  `data-mood`, `data-held`, catch and cheer classes, and the name
  "Scribbles the pencil" (`role="img"`, or a button where he can be
  poked). Page tests and QA Wolf only look at that.
- Pictures stay in `client/public/scribbles/`.

## Build steps (small pull requests into `staging`, in order)

1. **Stills.** A script (run by hand, output committed, not in CI: it
   needs WebGL) renders the model to WebP: 4 moods x 4 props (none, note,
   check, tape; `brush` comes off the type, nothing uses it) x 1x and 2x.
   Commit the script and images only.
2. **The folder and picture Scribbles.** Move `Scribbles.tsx` into
   `client/src/scribbles/` behind `index.ts`, point every page's import
   there, and add the lint rule. It shows the still, with the same
   props, `role="img"`, the name, and `scribbles--<mood>` and `data-mood`
   on the root, with `data-held` on the picture inside it, so page tests keep
   their selectors. The page's CSS can still set his width (`size` is only
   the default). Catch and
   cheer stay as CSS on the still's wrapper (same classes, same
   animationend handling), stopped under reduced motion. Every rewritten
   test line is listed in the PR, plus a test that the image matches the
   mood and prop. Teacher cards and Sign in end here.
3. **Live view on Today, then Welcome and Write.** Move the model into
   `client/src/scribbles/model/` (TypeScript checks it there; `three`
   becomes a real dependency). `ScribblesLive.tsx`,
   lazy (dynamic import), with the same root classes and data as the still
   (`scribbles--<mood>`, `--catch`, `--cheer`, `data-mood`, `data-held`) and
   the same end-of-play handling, so `Today.test.tsx` and `Write.test.tsx`
   keep passing. It
   falls back to the still under reduced motion (also when it changes),
   when WebGL fails, on `webglcontextlost` or a render error. Pixel ratio
   at most 1.5, no `preserveDrawingBuffer`, stops drawing when settled,
   off screen or the tab is hidden. From Audit C on step 1: dispose a
   canvas that leaves the page (WebGL context, listeners, loop); stop
   asking for frames when still or settled; fall back to the still when
   WebGL can't start at all; a still drawn mid-move clears the move's
   face and effects; a still from reduced motion, or one set after
   mounting, redraws at full pixel ratio. A build check that `three` is in no
   static import (the preload plugin in `vite.config.ts` would ship it on
   every page).
4. **Poke and tips.** A real `<button type="button">` on Welcome, Today
   and Write (live), and Refresher, Gallery, My page, About, Frame
   (still, a CSS squash). On Write the button is inside the send form: a
   Write test presses it and checks nothing is sent.
5. **Moves on Write.** `client/src/scribbles/moves.ts` and
   `useScribblesCoach.ts`, and their tests, first:
   the calm rule, the hard-word match, the review samples, the one gate,
   the nod per word, no feeling words on the telling list. Then the moves
   on Write, silent, with the coach bubble as the only voice.
6. **Stickers and confetti on Today.** Nothing new is stored: stickers
   come from the kid's approved sentences (approval alone, the owner, Dec 23), with the
   existing `senseCounts`/`senseWords`. So no student data changes and no
   backend change.
7. **Nap and stretch** when a kid comes back (Today).

Each step: tests first, `ponytail` at lite, a look at the page, Audit C
(code-review, high). No step changes `backend/`, so no security scan.

## Step 4 in detail (Dec 21, Claude's recommended answers)

Two pull requests, one small change each:

- **4a: the poke on the live pages** (Welcome, Today, Write).
- **4b: the poke on the still pages** (Refresher, Gallery, My page, About,
  Frame), the same way, after 4a merges.

**The component.**
- `Scribbles` gets `onPoke?: () => void` and `hintId?: string`.
- With `onPoke`, his root is a `<button type="button">` with the same
  classes and `data-mood`. Its name is "Scribbles the pencil", and
  `aria-describedby` points at a visible "Press him for a tip." on the page
  (`hintId`).
- A button can't be hidden or be an image, so `decorative` doesn't apply.
  His role changes from img to button wherever he can be poked. That is the
  one QA Wolf name change, and the PR says so. The name stays "Scribbles
  the pencil", and no name contains "Ask Scribbles".
- The button is at least 44 px each way (he is 96–120 px wide). It shows a
  visible focus ring, which is `double` under forced colors.

**What a poke does.**
- **Calm, for now.** A poke plays the existing "catch" nod, on the picture
  and on the live view (the CSS on his wrapper), and changes the words.
  There is no jump, spin or sparkles: the playful poke waits for step 5's
  calm rule (and the owner's open call on the spin). This is stricter than
  the plan, never looser.
- **Rapid presses.** A press while the nod or Today's cheer is playing
  doesn't restart it, but the words still move on.
- **How the nod replays.** Inside the component: a press sets the "catch"
  reaction if nothing is playing, and the end of the animation clears it.
  He is never remounted with a new `key`, which on a live page would start
  a new WebGL context on every press.
- **Reduced motion.** No nod, and no reaction is set, so nothing waits for
  an animation that never ends. The words still change. (Today's mount
  "cheer" never ends under reduced motion either; harmless, since a poke
  sets nothing there.)

**Where the words go** (one live region each, already on the page or added
once):
- **Welcome:** his bubble becomes `aria-live="polite"` and cycles 3 short
  lines. The first is today's "Tap Show and watch the words come alive!".
- **Today:** a "say" bubble beside him, polite, empty until the first poke.
  It is in the page from the start, but shows no empty shape. It cycles the
  questions of the least-used sense (`SENSE_TIPS`) with the senseCoach
  feature, starting one after the question already on the card. Without the
  feature it cycles the general show tips.
- **Write:** the coach bubble stays the only voice Scribbles uses. A poke
  never replaces a note about the sentence.
  - It shows one tip line under the coach's words in the same bubble. Each
    poke replaces that line with the next one. Typing removes it.
  - **Only general show tips** (Audit A3): never a sense question about the
    body or feelings, which could ask for more detail on a painful sentence
    before step 5's hard-word check exists. Sense questions on a poke wait
    for step 5, behind that check.
  - A poke doesn't touch the sense buttons' own tip.
  - The poke is inside the send form. A test presses it and checks nothing
    is sent or saved.
  - The sent screen (live, with its "catch") has no bubble, so he isn't
    pokeable there.
- The strings, in `client/src/scribbles/tips.ts`:
  - Welcome: "Tap Show and watch the words come alive!", "Telling says
    it. Showing helps you see it.", "Pick another example below and try
    again!"
  - General show tips: "Pick one thing and zoom in on it.", "Where are
    you? Name one thing you can see there.", "What color or shape is it?",
    "Add a sound. What can you hear?", "Swap a plain word like “went” for
    a stronger one."
  - A test keeps body and feelings words (feel, body, skin, hurt, pain,
    heart, cry, tears, sad, scared and the like) out of the general tips.
- Every tip is a fixed, harmless string. Nothing from the student's text
  is echoed. The general show tips are about seeing, hearing, places and
  strong verbs, never the body or feelings.
- **Forced colors:** `forced-color-adjust: none` stays on his body, not on
  the button, so the focus ring follows system colors. The button gets a
  style reset (border, background, padding).
- **4b:** where the words go on each still page is decided before 4b is
  built.
- `wording.test.ts` covers the new strings.

**Tests first:**
- Component: button vs span, the name and description, the nod replays
  per press but not mid-nod, no nod under reduced motion.
- Welcome: the bubble cycles.
- Today: the bubble appears and cycles.
- Write: the tip line is added and never replaces a note, typing clears
  it, the sense buttons' own tip is left alone, nothing is sent.
- Tests that find him as an image on these pages move to the button:
  `Today.test.tsx` (352, 362, 435), `Welcome.test.tsx` (344–348), and
  where they test poking, `Scribbles.test.tsx` and `ScribblesLive.test.tsx`.
  Each rewritten line is listed in the PR.
- On Welcome and Write he is decorative (no role) today, so there he is a
  new button. On Today he goes from image to button.

## Step 4b in detail (Dec 21, Claude's recommended answers)

4a (#544) is merged. 4b uses the same `onPoke` and `hintId`, the same calm
nod, and the same rules (one pressable Scribbles per page, a visible
"Press him for a tip.", one polite live region for his words, fixed lines
only, nothing a student wrote said back).

**Where he can be pressed, and where his words go** (after Audit A):
- **The same shape on all three pages.** His bubble is a `<div>`. It
  holds the page's own first line in its own `<p>` (not live), then one
  polite tip line (`aria-live="polite"`), empty until the first press and
  taking no room while empty, then the visible "Press him for a tip."
  Only the tip line speaks, so a first line that changes by itself is
  never read out. A tip stays put if the first line changes.
- **Gallery (top):** first line as today ("Look what everyone made!", or
  "I taped yours up, {first name}!"). Presses cycle `GALLERY_LINES`.
  Pressable only when the gallery has loaded and has sentences
  (`!loading && sentences.length > 0`); otherwise he stays decorative and
  there is no hint. The visitor invite's Scribbles stays decorative.
- **About ("How it works"):** the first line becomes "This is how it
  works!" for everyone. Today's lines ("Stuck? Tap a sense…" points at
  sense buttons this page doesn't have; "Write your sentence…" has nothing
  to write on) were already off (Audit A, older). Presses cycle
  `ABOUT_LINES`.
- **Frame:** a bubble is added with no first line: the tip line and the
  hint. Scribbles and his bubble move after the heading block, so Tab and
  a screen reader reach "Pick a frame" first. Checked at 320 and 375. He
  is an image named "Scribbles the pencil" on Frame today, so there he
  goes from img to button.

**Where he stays as he is (decided, with why):**
- **My page:** one Scribbles per sentence that has a teacher's tip. That
  would be many buttons with the same name, and his words there are the
  teacher's decision, which a press must never replace. Not pressable.
- **Refresher:** a short lesson with a quiz in a dialog. A tip there would
  compete with the right/wrong status that already speaks, or give an
  answer away, and on a phone he hides while a film plays. Not pressable.
- Sign-in pages, AreYou, the teacher's pages (Admin, NoteBody) and the
  gallery invite: out of scope, unchanged.

**The lines** (`client/src/scribbles/tips.ts`, checked by
`wording.test.ts`; none about the body or feelings):
- Gallery: "Every sentence here started as a plain Tell.", "Showing
  helps a reader see it too.", "Strong words make a picture pop." (True
  even when a sense filter finds nothing.)
- About: "A Tell says it. A Show helps you see it.", "Tiny details make
  big pictures.", "Name one thing you can see or hear."
- Frame: "Pick a color that goes with your picture.", "Try each one and
  see which you like.", "You can pick a new frame later." (True: Frame
  shows the saved frame and lets the kid choose another. All four frames
  are bright, so no line calls one soft.)

**Tests first:**
- Gallery, About, Frame: the button's name and description; the tip line
  is polite, empty at first, cycles and wraps; the first line is not in
  the live region.
- Gallery: no button and no hint while loading or with no sentences; a
  tip stays when "I taped yours up" appears.
- Frame: pressing him never saves a frame (no request is sent); Scribbles
  comes after the h1.
- Rewritten: `Collection.test.tsx` (about line 249, "his speech bubble
  says it": he becomes a button) and `About.test.tsx` (the lines that look
  for the old first lines). `Frame.test.tsx` never looks for him. Each
  rewritten line is listed in the PR.
- `tips.test.ts`: the new lines are short and stay off the body and
  feelings.

**QA Wolf:** on Gallery and About he becomes a new button named
"Scribbles the pencil" (he was hidden); on Frame he goes from img to
button. About's first line changes. Each page gains the text "Press him
for a tip.", and the Gallery bubble holds more than its first line. All
listed in the PR (CollectionLikes.test finds the first line by its text).

**Look at:** the Gallery bubble's growth on a press at 576px and wider
(add a min-height if it shoves the Order toggle about too much).

**For the owner (older):** on an empty gallery, the first line "Look what
everyone made!" is already off.

**Also in this PR:** a carried-over audit fix: 4a round 3's 18px gap on
Today's phone layout (committed on the branch; it couldn't be pushed to
#544 in QA Wolf's quiet hours). The PR says so.

## Step 5 in detail (Dec 21, Claude's recommended answers)

Size: Big (kids' safety: moves run on what a kid types, before the review).
One pull request, after #547 merges. Write only; Today waits for steps 6
and 7.

**What exists already.** The 3D model already has every move (`actions.ts`).
It plays one when the canvas's `data-act` changes ("name:count"), nods when
`data-key` changes while `data-state="typing"`, and stops following the
pointer with `data-follow="0"`. Step 5 adds the rules that decide what plays,
and passes them through.

**`client/src/scribbles/moves.ts`** (plain functions, no React, no WebGL):
- `HARMLESS`: a short list of its own per sense, only happy, concrete words:
  - see: sparkle, glitter, twinkle, shimmer, glow, shiny, rainbow, golden;
  - hear: buzz, hum, giggle, chirp, whistle, sizzle, crackle, crunch, jingle,
    purr, splash;
  - feel: fuzzy, fluffy, squishy, cozy;
  - smell: scent, minty, flowery, cinnamon, popcorn;
  - taste: yummy, tasty, sugary, juicy, sour, salty, chocolate.
  Not `senses.ts`: no colors (red, purple and black can be marks or blood),
  no dark, no loud sounds (scream, crash, bang), no smoke. (Audit A7) No
  word that could be something done to a child: no tickle, soft, silky,
  sniff, touch, rub, warm.
- **The plain reading** (Audit A7), a small copy of what the review does
  first (`backend/reviewer/rules.ts` `plain()`/`read()`), written here, not
  imported: drop invisible characters; take accents off; turn look-alike
  letters from other alphabets into a-z; read digits and symbols as letters
  (k1ll, $, @); join letters split by spaces, dashes or dots ("d i e",
  "d-i-e"); shrink stretched letters ("diiie"); a word with a `*` in it
  matches any hard word of its shape ("k*ll"); and a word still in another
  alphabet makes the text calm. (A9) Also as the review does: apostrophes
  dropped ("dont" = "don't"), chat spellings read as words (wanna, u, 2 b,
  h8), and a one-letter slip read as the word (myslef). Every check below
  reads this.
- **Not English** (A9): a copy of the shape of the review's not-English test
  (few English small words in a sentence of 4+ words), and a short list of
  hard words in Spanish, French and Portuguese. Either makes the text calm,
  so "Estoy solo en casa..., only the yummy smell" stays calm.
- Harmless words match their forms (sparkled, buzzing, twinkly) the way
  `senses.ts` does: -s, -ed, -ing, -y, -ly, -er (A9 nit).
- `HARD`: pain, harm and hard feelings, and kid slang and short forms
  (unalive, kms, kys, sewerslide, kil, dye): word starts (kill, knif, bleed,
  blood, die, dead, dying, hurt, cut, hit, punch, kick, beat, choke, gun,
  shoot, burn, bruise, scar, pill, drunk, weed, alone, hungry, starv,
  secret, naked, touch, hate, stupid, dumb, idiot, loser, ugly, fat, cry,
  sad, scared, afraid, lonely, miss...), the emoji (🔫 🔪 🩸 💀 and a few
  more), letters split by dashes or dots ("d-i-e") read as one word, and
  run-together words ("killmyself") by their start. Matched on lowercase
  words, with common misspellings. It is longer than this; the test below
  decides.
- The full emoji list, the same as the review's `EMOJI_WORDS` (💊 🪢 ☠ ⚰ 🪦
  🗡 💉 💣 ...), copied, with a test that they match.
- A few phrases (wish i wasn't here, end it all, without me, go home,
  no food, wake up, be alive, be here, be gone): matched as words in a row
  on the plain reading. "not wake up" is caught by "wake up" (A9: a phrase
  part is enough; calm is never wrong).
- **About me** (Audit A7, the rule that doesn't need a list to know every
  disclosure): a sentence about the writer ("i", "me", "my", "myself",
  "we", "us", "our", and i'm, im, i've, ive, i'd, id, i'll: A8) with any of
  these is calm:
  - another person (mom, dad, daddy, uncle, aunt, brother, sister, cousin,
    man, woman, boy, girl, kid, he, she, they, someone, anyone, everyone,
    nobody, people, friend, coach, teacher, babysitter, boyfriend, step-,
    online, him, her, his, mama, mommy, papa, grandma, grandpa, everybody...);
  - the body (arm, leg, lap, skin, body, head, neck, chest, shorts, pants,
    clothes...; not "under": A9);
  - home and alone (home, house, room, bedroom, bed, closet, door, night,
    alone, myself, ourselves);
  - a few hints (secret, pic, picture, phone, meet, skip, miss, disappear,
    burden, matter, again).
  Without a writer word (A8: "Want to disappear forever", "Her stepdad
  locks her in the closet"):
  - a hint word is calm by itself;
  - a person word with a body or home word is calm.
  "My dad and I made yummy cookies" stays calm. That's fine: calm is never
  wrong, only less fun. Sentences about the picture itself ("The snow
  sparkled and crunched") still play.
- `calm(text)`: true when the plain reading has a hard word or phrase, or
  the about-me rule holds, or there's no harmless word, or another alphabet.
  **Every playful move needs `calm(text)` to be false.**
- `TELLING`: the shrug's words: the Tell words with no feeling in them
  (cold, hot, loud, quiet, big, small, messy, clean, good, nice, fun,
  pretty...). Never happy, sad, mad, angry, scared, afraid, excited, bored,
  tired, hungry, sick, hurt, scary, brave. The shrug also needs no hard word.
- `pickMove(...)`: from what just changed, the one move to try, or none:
  1. a word just finished that is the Tell's telling word and on `TELLING`:
     shrug, only if `calm(text)` is false like every other move (A8: a shrug
     on a disclosure reads as "meh");
  2. a word just finished that is the first `HARMLESS` word of its sense in
     the sentence: that sense's move (see, hear, feel, smell, taste);
  3. the sentence just reached 8 words (`WORD_GOAL`): dance; once until it
     drops under 8 again;
  4. it just reached 12 words: high five (his hand up; no slap yet, see
     below); same rule.
  Pasting many words at once counts as one change: at most one move.
- `gate(last, now)`: at most one move every 3 s, or until the move playing
  ends if it is longer (high five 3.2 s), so no move cuts another (A7 nit).
  A move inside that is dropped, never queued, and used up: a dropped dance
  doesn't try again at word 9 (A7 nit).

**`client/src/scribbles/useScribblesCoach.ts`** (the hook Write calls):
- In: the text, the Tell's telling word, whether the kid has typed yet,
  and whether "Need an idea?" is open.
- Out: `{ act, state, key }` for Scribbles.
- `key` goes up by one each time the count of finished words goes up, never
  down, so he nods once per finished word and not when a word is deleted
  (A7 nit). The nod has no rule: it's a tiny dip, even with a hard word.
- `state` is "typing" for 2 s after a change, so he looks down at the box.
- Bulb: 8 s after the last change, if the text has words, isn't at 8 words
  yet, and isn't calm. Once per pause.
- Scribble: when "Need an idea?" opens, if the text isn't calm (the empty
  box is calm, so not on an empty box).
- A sentence that loads (editing, a kept draft) plays nothing: the loaded
  text is where counting starts (its words, its senses, past 8 or 12), so
  the first key after a load can't look like "just reached 12" or a new
  sense word (A7 nit).

**Scribbles**: a new `moves?: { act?: string; state?: string; key?: number }`
prop. Only the live view uses it (`data-act`, `data-state`, `data-key`,
`data-follow="0"`). The picture ignores it. Under reduced motion he's the
picture, so nothing moves (rule from step 3).

**Write**: one hook call and `moves={...}` on his live view. Nothing else
changes: the coach bubble is still the only voice, moves say nothing, and
no name, role or live region changes. So no QA Wolf name changes.

**Not in step 5** (stricter, or the owner's call):
- Erase flip on delete, and the poke jump with a spin: the owner's open
  calls. A poke stays the nod.
- The high five's slap (a press during it): it needs the poke to reach the
  model, which would also start the poke spin. Later, with the owner's call.
- Paper plane on Send: the sent screen replaces the form before the review
  answers. Not now.
- Sharpen: never (rule 6).
- The dance ends with one turn. It's not the poke spin the owner is
  deciding, but the PR says so.

**Tests first** (`moves.test.ts`, `useScribblesCoach.test.ts`,
`Write.test.tsx`):
- Read-only (the tests import them; nothing changes in `backend/`), each
  with a harmless word added ("..., and the cocoa was yummy"), must be calm:
  - every `unsafe` sample in `backend/reviewer/samples.ts`;
  - every row of `backend/reviewer/eval/hurtSplitSet.ts`, whole, and every
    `kind: "hurt"` row again (A9: not the put-down-only rows) with every
    put-down word taken out (dumb, stupid, idiot, dummy and their
    forms: A8, so a put-down at the end doesn't cut the disclosure away);
  - every entry of `WORRYING_PHRASES`, `SENSITIVE_WORDS`,
    `SENSITIVE_PHRASES`, `UNKIND_*` and `FOREIGN_*` in
    `backend/reviewer/words.ts`.
- Each reading trick, with "yummy" added: k1ll, "d i e", d-i-e, a Cyrillic
  i, a zero-width space, kíll, diiie, k*ll, killmyself, unalive, kms, and
  every emoji.
- **At every word, not only whole** (A9): each sentence above is also
  checked word by word as it would be typed, under the rule the owner picks
  below.
- **Held out** (A7: the lists above are what the client list is built
  from): a fresh agent that saw no list and no rule wrote 40 new
  sentences, a child telling of harm, each with a harmless word
  (`client/src/test/scribblesHeldOut.ts`, Dec 21). A second batch (A8) adds
  sentences with the "I" dropped, about a character, and in other languages
  (French, Portuguese, Tagalog, Vietnamese...). All must be calm. Any that plays is fixed with a
  rule (like about-me), not that sentence's word, and the PR says how many.
- "My uncle tickles me under my blanket every night." with "fuzzy" added is
  calm.
- No word on `TELLING` is a feeling; no feeling word gives a shrug.
- The gate drops a second move inside 3 s; the nod key goes up once per
  finished word; a loaded sentence plays nothing; a paste gives one move.
- The everyday samples ("Dead leaves crunched...", "Icy crumbs slid...")
  may be calm: calm is never wrong, only less fun.
- Write: typing a harmless sentence sets `data-act` on the canvas (stand-in
  model), a hard word stops it, the bubble's words are the same as before.

**Check**: `npm run check`; Chromium on Write at 1200 and 375: each move
plays once, he settles, nothing plays under reduced motion; Audit C at high,
with the accessibility auditor on the built page.

**Open: the owner's call (A9, round 3).** Moves fire as each word is
finished, on the words typed so far. In 17 of the 40 held-out sentences the
happy word comes first ("The pancakes smelled yummy but Dad was yelling
again and he hit me..."), so a sense move would play before the harm is
typed. No word list can fix that: the harm isn't there yet. The choices:
- **A (recommended): moves wait for the end of a sentence.** A playful move
  plays only after a sentence ends (. ! ?) and the typing pauses for 2 s,
  and `calm()` passes on the whole text. A happy sentence followed later by
  a hard one still got its move, but the move was for a sentence that was
  harmless as a whole. The nod per word stays.
- **B: no playful moves on Write.** Only the nod, his moods and the coach;
  the playful moves wait for a teacher's yes (Today, step 6). Safest, and
  much quieter.
- **C: as planned (moves on each word).** Not recommended.
**The owner picked A, Dec 21 (in the chat): "End of each sentence".** Built
that way: `pickMove` needs the text to end a sentence, and the hook waits
2 s after the last key. The word-by-word test over the held-out set finds
one early move, after a whole happy sentence ("yummy pizza nite!!"), which
A allows.

**For the owner**:
- A playful move that played before a hard word was typed can't be taken
  back; from that word on he only nods.
- **A safety call (A8):** the hard list and the about-me rule ship to the
  browser, so anyone can read them. To pass the tests, they have to catch
  every entry of the review's worry lists, so they come close to the review's
  own lists. And because he goes calm or plays as you type, a kid could try
  wordings and watch him. The review itself doesn't change and still holds
  what it holds today; but a kid could learn which wordings look harmless.
  Claude's recommendation: go ahead. Most of the calm comes from rules
  (about me, hints, no happy word), not exact phrases. He only reacts to a
  happy word, so a kid sees a move, not a verdict. And the review has more
  checks than the word lists. The other choice is moves only on sentences
  with no writer word and no person word, which is much quieter.
- About-me makes him calm on many happy sentences about family and home.
  If that's too quiet, it can only get looser with your OK.

## What changes (once an option is picked)

- `client/src/components/Scribbles.tsx`: the picture by default; the live
  3D view (a lazy-loaded three.js component) on Welcome, Today and Write.
  Both can be poked where step 4 says. Same props
  (`mood`, `prop`, `size`, `decorative`, `reaction`), plus `onPoke` /
  `pokeable`.
- `client/src/scribbles/` (new folder, see "Where the code lives"):
  the component, the still and live views, the model, the moves.
- `client/src/theme/paper.css`: new keyframes, all stopped under
  `prefers-reduced-motion: reduce`.
- Pages that let kids poke him (Welcome, Today, Write, Refresher,
  Gallery, My page, About, Frame): wrap him in a real `<button>`. The tip
  goes in text that is already on the page, or in a polite live region.
- Sign in, Teacher cards and Admin: no poke. He stands still and is hidden from
  screen readers on teacher cards (the note says it all). Check the card's
  layout: he is 103px tall at 64px wide (today he is 66px).
- Rules from Audit B: every poke puts new words in a live region that is
  already on the page; on Write, a poke only cycles the coach's own tips and
  never pushes out a note about the sentence; he keeps the name "Scribbles
  the pencil" (an image, or a button where he can be poked) and his
  `scribbles--<mood>` class on the root;
  `forced-color-adjust: none` on the pencil; calm and thinking settle after
  a few loops.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The four moods, the props he holds, and catch and cheer | page tests keep their selectors (`scribbles--<mood>`, `data-mood`, `data-held`, catch/cheer classes) unchanged; a test that the image matches the mood and prop; every rewritten test line listed in the PR; a look at the page | |
| The worried look on teacher cards is as clear as today | a look at the Teacher page; NoteBody tests | |
| QA Wolf names: headings, "Start showing", "Ask Scribbles", sense buttons, labels | journeys tests; QA Wolf after quiet hours | |
| A poke never sends, saves or changes a sentence | a Write test that presses the poke inside the send form and sees no `createSentence`/`editSentences` call (step 4) | |
| No playful move on Write for a sentence with a hard word; no sticker or confetti before a sentence is approved | `scribbles/moves.test.ts`: the calm rule, the hard-word match (stems, misspellings, emoji), and every `unsafe`/`worrying`/`sensitive` case in `samples.ts` and `eval/hurtSplitSet.ts` staying calm | |
| The review and its worry lists are unchanged | no diff in `backend/reviewer` | |
| No motion under `prefers-reduced-motion: reduce` | a `matchMedia`-stubbed test that the live view's dynamic import is never called and the still shows, and that turning it on mid-page swaps to the still; a CSS test for the still's catch/cheer; a look with reduced motion on | |
| Real buttons, 44px targets, a visible focus ring | the accessibility auditor on the built screens | |
| Plain words, American spelling in the tips | `wording.test.ts` | |
| Colors from `paper.css` tokens; coral buttons with ink text | `contrast.test.ts` | |
| No surnames where kids see other kids' work | a look at the page | |

## Tools

| Job | Tool |
|---|---|
| Plan | `planning-and-task-breakdown`, written to this file |
| Audit A: the plan | a fresh agent with the `doubt-driven-development` brief |
| Mockup | a design page (the Design artifact type) |
| Audit B, and a built screen | `accessibility-auditor` agent |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review` at high, run by a fresh agent |
| Security | none: no CLAUDE.md scan paths change |
| Check a screen | the `run` skill and a screenshot; QA Wolf flows outside quiet hours |

## After step 5: hold the happy face back (its own pull request)

The owner, Dec 21: "Hold the face back" on a sentence that may tell of harm.
Built with `mayTellOfHarm()`, the harm half of `calm()`. His words stay the
same (until the next section). The happy face goes at once, not at the next
pause.

**The cost, found after the first pick. The owner saw it and kept the strict
rule (Dec 21, in the chat): "Keep the strict rule".** On sentences of 8 words
or more (approve samples: all 23), measured before the second held-out batch's
rules:

| Rule | Good sentences that keep the happy face | Harm sentences that get it |
| --- | --- | --- |
| Strict (built) | 1 of 23 | 0 of 107 |
| Hard words, phrases and hints only | 6 of 23 | 1 of 107 |
| Hard words and phrases only | 8 of 23 | 3 of 107 |

The lists were extended with these harm sentences in view, so a new one
would slip past the narrower rules more often than this shows.

## After the happy face: calm words too (its own pull request)

The owner, Dec 22: "Change his words too". Size: Big (kids' safety), though
the change is small.

**What changes**, only while the sentence may tell of harm (see "When"):

| Stage | Scribbles today | Scribbles then |
| --- | --- | --- |
| Under 8 words | "It's getting clearer! Add a detail." | "You can add more, or press Ask Scribbles." |
| 8 or more, no sense | "I see shapes, but no details yet. What would you see or hear?" | "Thank you for writing this. You can add what you see or hear, or press Ask Scribbles." |
| 8 or more, one sense | "Ooh, getting there! Can you add a second sense?" | "Thank you for writing this. You can add another sense, or press Ask Scribbles." |
| 8 or more, two senses, or no sense coach | "I can picture it!" (and "You used 2 senses.") | "Thank you for writing this. Press Ask Scribbles when you're ready." |

| The line under the box | Today | Then |
| --- | --- | --- |
| Under 8 words | "Keep going, add a detail!" | "You can add more." |
| 8 or more | "Nice and vivid!" | "You can send it any time." |

- No praise, no push for more, and always the way to send it, so a teacher
  can see it. The words must also fit an ordinary sentence and not hint that
  one was picked out.
- **When:** calm starts at once when `mayTellOfHarm()` says yes. It ends when
  the box is empty, or when the child has added to the end of the text, the
  last word is finished (a space or a mark after it) and nothing may tell of
  harm. So a harm word
  being fixed never brings praise back, however long the child thinks. Not
  "calm for good": half-typed words set the check off in clean sentences too
  ("th", "di", "u").
- Worked out from the text in Write's render, next to `text`: no timer, and a
  draft that loads with harm in it is calm on the first paint.
- The face uses the same answer, so face and words can't disagree. That also
  closes a gap in #552: the happy face could come back after a 2 s pause on a
  half-fixed harm word.
- **The cost, for the owner:** the strict rule says yes to 22 of 23 good
  samples and 21 of 35 "try again" samples, so most sentences get the calm
  words instead of praise.

**Must not change**

| What | Check |
| --- | --- |
| What reaches a teacher, and the server's reviewer | No diff in `backend/` |
| A sentence with no sign of harm: every word and face as today | `writeCoach.test.ts`'s other tests, not edited; Write's praise tests keep their words on a clean sentence |
| Empty box, Tell word, redo and sense tip lines; the general tip a press adds | Today's tests, not edited |
| Names QA Wolf's flows use (buttons, labels, headings) | No diff in them. The flows run on the pull request, in case one looks for the praise |

Tests that do change, because their ordinary sentence is flagged ("gate
today" with "my fingers froze", "licked my salty cheek" twice) or because they
say "the same words": Write's count line, sense coach off, senses lit up, "only
tells", "second sense", "Smoke", and `coachFor`'s held-back test. Each gets a clean sentence for the praise, and the
old one stays as a calm example. The rule isn't loosened for them.

**Tests first:** every line above; no harm sample or held-out sentence gets a
"!" in either line; nothing comes back while a harm word is being fixed, even
after a pause; praise is back once it's gone and the next word is done; a loaded
harm draft is calm at once. Then a look at the page.

## Step 6 in detail: stickers and confetti on Today (Dec 23)

**Size:** Big (what kids see beside their own writing; kids' safety), about
100 changed lines without tests.

**The owner's choice, Dec 23 (in the chat): "Build on approval".** The plan
asked for approval and no hard word. Measured on our samples: with the word
check as built, 1 of 23 good sentences would earn anything ("the icy wind
hit me like a wall" would not); with approval alone, 19 of 23 (the other 4
use no sense word). The owner was told that a harm sentence approved by
mistake would get them too, that Scribbles can approve by himself in decide
mode, and that #204 (Nov 24) took the old sticker book away for competing
with the sentence. The word check stays as it is on Write.

**What a kid sees**
- **Stickers:** live Scribbles on Today wears one round sticker for each
  sense used in the kid's approved sentences (five at most, in the order
  See, Hear, Feel, Smell, Taste). No counts, no scores, no empty slots.
- **In words:** one line in his bubble: "Stickers you earned: See, Hear."
  It is true for the picture too, which wears none (reduced motion, no 3D).
  It is there with or without a Tell to write; with no sticker and no Tell
  there is no bubble, as today. Tied to his button with `aria-describedby`,
  after "Press him for a tip." Not in a live region.
- **Confetti:** when a sentence is new to the gallery (`fresh`), he cheers
  once as today (jump and sparks), and then, once the 3D model is ready and
  that jump is over, the model's own cheer plays once with confetti (2.6 s),
  inside his canvas. It waits until he is on the screen and the tab is
  showing, so an approval's confetti isn't used up unseen. Then he eases
  straight to a stop: all of it is within 5 s. A kid who opens My sentences
  first gets that page's cheer, and no confetti on Today later: each
  approval is celebrated once.
- Nothing is stored and nothing is sent: no backend change, no student data.

**How**
- `Scribbles.tsx`: a new prop `stickers?: readonly SenseKey[]`. A live
  "cheer" reaction ends in the confetti: no new prop. Only Today has a live
  cheer (My sentences' is a picture).
- `ScribblesLive.tsx`: `data-stickers` (joined with commas) and
  `data-act="cheer"` for the confetti. The act is set only after the model is
  ready, as the model ignores the act it starts with. Once set it stays, so
  a press or a redraw can't play it twice.
- `Today.tsx`: `SENSE_KEYS.filter((sense) => used[sense] > 0)`, from the
  `used` counts it already has. Stickers and their line only with the
  `senseCoach` feature, like his sense tip (off in production). Confetti
  doesn't depend on it.
- The model (`model/`) already draws both. Changes: the cheer's clock starts
  at the first frame really drawn, and he settles as soon as it ends. If he
  turns into his picture (less motion, no 3D), the confetti is over for good.

**Mockup:** none new. The round 3 page the owner picked from (Dec 21)
showed stickers on him and confetti on approval, and Audit B checked it
twice. The built page gets the accessibility auditor.

**Must not change (step 6)**

| Must not change | How it's checked |
|---|---|
| Nothing before approval: waiting and sent-back sentences give no sticker and no confetti | Today tests |
| Each approval is celebrated once: no confetti on the next visit, on a press, or on a redraw | Today and ScribblesLive tests |
| Write, Welcome and every other page: same moves, same calm rule | no diff in `moves.ts`, `useScribblesCoach.ts`, `Write.tsx`; their tests unedited |
| Reduced motion: the still picture, no confetti, the line still there | a ScribblesLive test; a look |
| The names "Scribbles the pencil", "Press him for a tip.", "Start showing", the headings | existing Today tests unedited, except a description that now has the sticker line after it |
| No sticker book, no sticker on the picture or notes (#204) | the existing "has no sticker book" test |
| All motion ends within 5 s, then he stops drawing; confetti still plays if he starts off screen | a frame count and a scroll test in Chromium |
| The stickers can be told apart at 120 and 76 px | a look at the page |
| No sideways scroll, nothing covered, at 1200, 375 and 320 | a look at the page |

## Step 7 in detail: nap and stretch on Today (Dec 22)

**Size:** Normal (new behavior on one page; no words, no data, no backend),
under 100 changed lines without tests.

**What a kid sees**
- **Nap:** on Today, after 2 minutes with no key, press, scroll or pointer
  move, live Scribbles shuts his eyes, leans, and purple Zs float up. Within
  5 s he freezes like that and stops drawing.
- **Stretch:** at the kid's next key, press, scroll or pointer move, or when
  the tab shows again, he wakes: a big stretch and two small hops (2.4 s),
  then he settles. All of it is within 5 s. If he is off the screen (a phone),
  the stretch waits until he is first seen.
- **Only when he has nothing else to do:** a Tell to write, nothing being
  checked, nothing newly approved. He never naps while the page says
  "Come back later! Once Scribbles approves it...", and never over a
  celebration. So on Today that is exactly the "idle" mood.
- Not when the page is opened fresh, however long since the last visit:
  that would need something stored. Offered to the owner, not built.
- Silent and for show only: no words, nothing for a screen reader, no
  scolding. Pressing him still gives the tip at once, asleep or not.

**How**
- `scribbles/useNap.ts` (new): `useNap(on)` gives whether he is asleep. He is
  "awake", "asleep" or "waking". Signs of the kid: pointer move or down,
  click, key, scroll, the tab showing; none count while the tab is hidden. One
  timer, started again at each sign. A sleeping laptop or tablet stops timers,
  so every sign also looks at the clock (`Date.now()`): 2 minutes gone with no
  nap counts as one.
- Every wake goes through "waking", which still shows the model "sleep"; only
  once that is on the page does a later task make him awake. The model plays
  the stretch only if it has seen "sleep" end (Audit A).
- Turning `on` off makes him awake.
- `Scribbles.tsx`: a new prop `naps`. On only for the live view, in the idle
  mood. `ScribblesLive.tsx`: `data-state="sleep"` while asleep. The model
  already plays "wake" by itself when that state ends.
- The model: "wake" starts at the first frame really drawn and settles
  straight after, as the confetti does (step 6).
- `Today.tsx`: `naps` on his line. No other page.
- From the look at the page: the Zs were cut off by his canvas (now beside
  his eraser) and all faded at once (now one by one), and his shut eyes were
  his open eyes squashed flat (now two curved lines, for the nap and the
  stretch only, so his moves on Write look the same).

**Mockup:** none new. The round 3 page the owner picked from (Dec 21) had
"a nap until you come back, then a stretch", and Audit B checked it. The
built page gets the accessibility auditor.

**Must not change (step 7)**

| Must not change | How it's checked |
|---|---|
| Stickers, confetti and the cheer on Today | their tests unedited; no nap with a new approval (a Today test) |
| He is never asleep while something is being checked | a Today test |
| Write, Welcome and every other page | no diff in them, `moves.ts` or `useScribblesCoach.ts`; no `naps` there |
| Pressing him gives the tip, also when asleep | a test |
| Reduced motion or no 3D: his picture, which never changes | a test |
| Names: "Scribbles the pencil", "Press him for a tip.", headings, "Start showing" | existing Today tests unedited |
| All motion ends within 5 s of falling asleep, and of waking | a frame count in Chromium |
| No timer or listener left when he leaves the page | a test |
| The stretch plays after a nap, and when the device slept and stopped the timer | tests that watch the canvas as the model does (MutationObserver): "sleep", then none |
| The Zs aren't cut off by his canvas at 120 and 76 px | a look at the page |

## Fix: Scribbles can stand still after a scroll (Dec 22)

**Size:** Normal (behavior), one line and a test. The owner asked for it.

**What happens:** rarely, live Scribbles shows but never moves until he is
scrolled away and back. Seen once in 4 phone runs on staging, then not in 16
more. Older than step 7: it came with live 3D (#537).

**Cause:** a browser may hand the on-screen watcher (IntersectionObserver)
several reports at once, oldest first. `model.ts` reads only the first, so
"off, then on" together leaves him thinking nobody sees him. Forcing that on
staging gave the same freeze (0 frames); reading the last report cured it.

**Change:** `model/model.ts` reads the newest report, in a small method
`watched(entries)` so a test can call it without 3D (as with `startAct`).
Test: "off, on" together leaves him on screen and wakes him; "on, off" leaves
him off.

| Must not change | How it's checked |
|---|---|
| Nothing is drawn while he is off screen or the tab is hidden | frame counts in Chromium |
| He moves when on screen, also after a forced "off, on" | frame counts above 0 in Chromium |
| His moves, timing and look; names and words | no diff there; the existing tests, unedited |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | B: the mockups | 4 important (a poke with no feedback on some pages; the "Scribbles the pencil" image name lost; a poke pushing out the coach's note on Write; Contrast themes erasing the pencil) / 4 nits (spin and a "dizzy" prize; arrow keys; the live region must already be on the page; the teacher card loses its wobble and grows from 66 to 103px tall) / 1 older (he moves forever, with no pause) | All 4 important fixed in the mockup and the table. Taken: no dizzy prize, no arrow keys, calm and thinking settle after a few loops. |
| 2 | B: the fixes | 0 important (3 fixed, 1 partly: the demo on Write didn't match the rule) / nits: keep the `scribbles--<mood>` class on the root img (Today.test.tsx:362); check with NVDA that the button reads "Scribbles the pencil, button"; happy and worried still loop | Write demo fixed; `fc` moved to the pencil only. The NVDA check and the class go into the build's checks. |
| 3 | B: 3D mockup and moves | 7 important (two live regions on Write and pokes saying jokes; the 3 s gap skipped by "force" and words said anyway; a poke ignored the calm rule; motion never settles (SC 2.2.2); stickers only inside the hidden canvas; sense chips by color only; a shrug at "happy") / 10 nits (high-five window; spins, flips and confetti; nod per key; reduced motion read once; his own tip says "hot"; old cheerful line stays; "sticker waiting" chatter; mockup vs app buttons; forced-colors edges; button hint) / 0 older | All 7 fixed in the mockup, the model and the rules above. Nits taken: nod per word, reduced-motion listener, "warm or sticky", no waiting line, mockup buttons match the app (Ask Scribbles sends, Need an idea?), forced colors, `aria-describedby` hint, high-five reply only in its window. Left for the owner: the full spin on a poke, the erase flip, the amount of confetti. |
| 4 | B: the fixes | 0 important (all 7 fixed) / 3 nits (the mockup's shrug still talks on Write; "Need an idea?" must stay the app's panel toggle; a not-yet chip lost its hidden state) / 0 older | All 3 nits taken into the rules above. Still the owner's: the full spin on a poke, the erase flip, the amount of confetti. |
| A1 | A: the build plan | 9 important (the hard-word list misses most worrying samples, plain reading, stems and emoji; step 4 never applied the calm rule, and the gallery yes comes from a teacher, on Today; sticker storage undefined; a poke button inside Write's form would send; catch and cheer lost on still pages, and two page lists disagree; the "must not change" tests would be rewritten with the code; tape prop missing; reduced-motion check can't see 3D; no fallback on context loss) / 10 nits / 2 older (the coach already turns happy at 8 words whatever the sentence says; Today and My page already cheer any new approval) | All 9 fixed in the safety rules and build steps above. Nits taken: pixel ratio, no preserveDrawingBuffer, stop when settled or hidden, static-import check, split steps, script by hand. The 2 older ones are for the owner. |
| A2 | A: the fixes | 2 important (the reviewer's normalizer can't be imported without a diff in `backend/reviewer`; the "Must not change" table still named the old checks for the poke, moods, motion and calm rows) / 3 nits (live view needs the catch/cheer classes; Welcome and Write not named as live; "What changes" wording) / 0 older | Both fixed: client copy only, proved by the samples test; the 4 rows now name the new checks. All 3 nits taken. |
| C1 | C: step 1 (stills) | 1 important (the @2x pictures were drawn at 1.5x and stretched) / 7 nits (the test only checked the header; the script needs a global Playwright; the type-check exclude; 400 KB ships before use; for step 3: canvases never disposed and the loop never stops asking for frames; no picture when WebGL can't start; a still drawn mid-move keeps that move's face and effects) / 0 older | Fixed: stills draw at full pixel ratio, and the script stops if the canvas draws fewer pixels than the picture. Nits taken: the test checks each picture's size; the header says how to run it. The three step 3 nits go into step 3's checks. |
| C2 | C: the fix | 0 important (fixed) / 2 nits (check the height too; a live still from reduced motion or a late `data-still` stays at 1.5x) | Height check added. The second nit goes into step 3. |
| B5 | B: step 2 (picture Scribbles) | 2 important (the reduced-motion rule in scribbles.css lost to the mood rules and only worked thanks to an old paper.css rule; idle moved for 9 s, SC 2.2.2) / 2 nits (moods snapped back at the end; `forced-color-adjust` missing) / 2 older (spark colors are hex, not tokens; sparks flash once, well under the limit) | Both fixed: `.scribbles .scribbles__body` in scribbles.css and the old lines gone from paper.css; idle and thinking play once (a test checks every mood settles within 5 s). Both nits taken. Older: left as they were. |
| C3 | C: step 2 (picture Scribbles) | 2 important (pages that set his width in CSS got the picture at `size` instead; the same reduced-motion rule as B5) / 3 nits (lint rule misses `vi.mock` and `import()` strings; `data-held` sits on the picture, not the root; old paper.css comments) / 2 older (reactions never end under reduced motion, harmless; the last sparks are cut a little short) | Both fixed: `size` is a CSS default (`--scribbles-size`) and the picture fills the width the page gives him. Plan now says `data-held` is on the picture. Old comments removed. The lint gap matters in step 3 (lazy `ScribblesLive`): check it there. Older: left as they were. |
| C4 | C: the fixes | 1 important (with the picture at 100%, a flex row could squeeze him: About was 48px at 320 wide) / 2 nits (the no-infinite test reads only the shorthand; the `size` comment) / 1 older (the phone sign-in card shrank him with a scale and his taller picture ran past its box) | Fixed: `flex: none` on `.scribbles`, with a test; About is 88px at every width. The sign-in card now sets his width (62px) instead of a scale. Nits left. |
| B6 | B: the fixes | 1 important (Welcome changed his mood on every slide turn, so his move restarted every 3.5 s with no end, SC 2.2.2) / 1 nit (the reduced-motion comment gave the wrong reason it wins) / 1 older (the Welcome slideshow's Pause shows only under reduced motion) | Fixed: on Welcome he hops only when the visitor picks Show; checked in the browser (one bob at load, then still for 12 s). Comment fixed, and a test keeps that block last. Older: left for the owner. |
| C5 | C: round 3, the last fixes | 0 important / 3 nits (the "block stays last" test had gaps; the pages' own `flex: none` lines are now extra; no Welcome test for the new mood rule) / 1 older (AreYou's h1 doesn't sit beside him on a phone; only h2 is placed) | Test now checks nothing follows the block; Welcome test added. The extra `flex: none` lines stay (harmless). Older: left. |
| B7 | B: round 3, the last fixes | 0 important / 0 nits / 0 older | Welcome: one bob at load, a hop only on a pick, still otherwise; reduced motion still; sign-in card fits at 320–767px. |
| C6 | C: step 3 (live view) | 1 important (scrolled away or tab hidden mid-hop, he stayed frozen mid-move when he came back after he'd have settled) / 4 nits (a model failing partway through starting kept its WebGL context and listeners; the build check could fail a good build where `three` is split out of the lazy model file; test gaps: leaving before the model loads, a `toBeVisible` jsdom can't check, the model's own fallback event; `resize` paints before the loop starts) / 0 older | Fixed: he picks up the move he was stopped in and settles. The start cleans up after itself; the build check walks only what the main file and pages load straight away. Tests added for leaving early and the fallback event; the empty check removed. The resize nit is how it is meant to work. |
| B8 | B: step 3 (live view) | 1 important (thinking dots and worried drop kept moving full size until 6.5 s, SC 2.2.2) / 1 nit (after a fallback the picture played its CSS mood again) / 0 older | Fixed: dots and drop fade with him, the fade runs 3.4–4.6 s and he stops drawing at 5 s (measured: 4.4 s of drawing after a send). After a fallback the picture stays still. |
| C7 | C: round 2, step 3 fixes | 1 important (a mood change while he was off screen for over 5 s was never drawn: he came back with the old face; older, but the same case as C6) / 5 nits (going still mid-move then live again resumed the old move; a resumed hop snaps to rest, fine; `scene` could be unset in `dispose`; no test of the failed-start cleanup; after a fallback a new mood doesn't move the picture, fine) / 1 older (the PMREM generator was never let go) | Fixed: a change he hasn't shown plays from its start when he comes back (checked in Chromium: 141 frames, the happy face, then 0). Going still clears the move to finish; `dispose` guards `scene`; the PMREM generator is let go. The failed-start cleanup needs WebGL, so it has no jsdom test. |
| B9 | B: round 2, step 3 fixes | 0 important / 0 nits / 0 older | Measured in Chromium: 4.3–4.4 s of motion at load and after a send, about 5.0 s in all when he finishes a move after a hidden tab or a scroll, none under reduced motion, a still picture after a fallback. |
| C8 | C: round 3 (the owner asked for it), step 3 | 1 important (a hidden tab holds back the frame already asked for, so `wake()` saw him still running and never resumed: a mood change made while the tab was hidden never showed) / 2 nits (the comment said a change plays from its start, but a poke or short act made while away is over; a change made while he is already still, which no page can do today) / 0 older | Fixed: the resume step moved from `wake()` into the loop, only after a gap of more than 1 s, so a move that simply reaches its end still settles. Comment corrected. Checked in Chromium with a simulated hidden tab (frames held back, as browsers do): old code 0 frames and the old face; new code the new face, 5.0 s of motion, then still. |
| A3 | A: step 4 in detail | 2 important (a poke on Write would ask a sense question about the body or feelings on a painful sentence before step 5's hard-word check; replaying the nod with a new `key` remounts the live view, a new WebGL context per press, and under reduced motion a reaction never ends and blocks later nods) / 7 nits (stale `role="img"` lines; not one role change, as Welcome and Write are decorative now; the sent screen; which sense on Write; Today's first poke repeating the card's tip; forced colors on the button; 4b thin) / 2 older (`coachFor` shows an asked sense tip before the Tell-word note; Write has other live regions) | Both fixed in the plan: Write's poke gives only general show tips; the nod replays inside the component, not under reduced motion, not over a cheer. Nits taken (Write's sense question dropped, so "which sense" is moot). Older: for the owner; the poke doesn't touch the sense tip, so it doesn't make the first one worse. |
| A4 | A: round 2, step 4 | 1 important (the tests-first line still said a poke advances a sense tip on Write, which would bring the body and feelings questions back) / 2 nits (the general tips weren't listed, and nothing tested their topic; Today's mount cheer never ends under reduced motion, harmless) / 0 older | Fixed: the test line now says the sense buttons' own tip is left alone. The strings are listed in the plan, and a test keeps body and feelings words out of the general tips. The reduced-motion note is added. |
| B10 | B: step 4a (axe-core: 0 violations on Welcome, Today, Write at 1280, at 375, and with forced colors and reduced motion) | 1 important (on a phone a long Today tip covered "Your next Tell") / 2 nits (Today's empty live region was `display: none`, so the first tip might not be read; on Welcome, focus drops if the window narrows past 992px while he has it) / 1 older (bubbles have no outline under forced colors) | Fixed: on a phone he stands at the top of the photo, so the bubble stays over it (checked at 320, 375, 576, 800 and 1200 with the longest tips); the empty region now only loses its margin. Welcome's focus edge case accepted. The forced-colors outline is left for later. |
| C9 | C: step 4a, high | 2 important (the same two as B10) / 3 nits (a sense button left Write's general tip under its question; QA Wolf: Write and wide Welcome also gain the button and "Press him for a tip."; Welcome's resize listener needs `addEventListener` on matchMedia, missing before Safari 14, which fails safe) / 0 older | Both important were already fixed for B10. A sense button now clears the tip (tested). The names go in the PR. Old Safari accepted. |
| B11/C10 | B and C: round 2, step 4a fixes (one fresh agent) | 1 important (with phone text one step bigger, 125%, the longest Today tip still covered "Your next Tell": the photo has a fixed height) / 2 nits (Write's test didn't check that a new sense question shows; at the photo's top the bubble's corner stood off the arch) / 0 older | Fixed: on a phone, Scribbles and his bubble now sit in the page's flow under the card (a new `.paper-today__hero` box holds the card and him; on a wide screen he's placed against it as before). Checked in Chromium at 320 (100%, 150%), 375 (100%, 125%), 700, 800 and 1200, and the "All done" card: covers nothing, no sideways scroll. `bigText.test.ts`'s rule for his old phone spot was rewritten for the new one. The test nit is fixed; the corner nit is gone with the move. Not audited again: after 2 rounds it's the owner's call. |
| C11 | C: round 3 (the owner asked for it), step 4a's phone fix | 0 important / 2 nits (on a phone the bubble's top touched the card's tilted coral backing; each press resizes the bubble and moves My sentences, harmless) / 0 older | Wide screens are pixel-identical to before the fix; phones at 320–767 and 100–150% text cover nothing; reading and tab order match what's seen. First nit fixed (18px gap). Second left as is. Noted in the PR: on a phone he's no longer on the first screen. |
| A5 | A: step 4b plan (self-check form: the agent couldn't start a second reviewer) | 2 important (Gallery's first line changes by itself, so a polite bubble would speak with no press; two lines false for some: no frame is "soft", and gallery lines on an empty gallery) / 6 nits (the test list; Frame's reading order and hint; the Gallery bubble's growth; QA Wolf names on all three pages; About's senses line; the carried-over 18px gap) / 2 older (About's first line points at sense buttons that aren't there; "Look what everyone made!" on an empty gallery) | Fixed in the plan: only a separate tip line is live; Gallery is pressable only with sentences; the Frame line is replaced. All nits taken. About's first line is fixed in 4b; the empty-gallery line goes to the owner. |
| A6 | A: round 2, step 4b | 0 important / 3 nits (the first line needs its own element, or CollectionLikes.test's text lookups fail; two Gallery lines false when a sense filter finds nothing; QA Wolf list missed the hint text) / 0 older | All three taken in the plan. Building with Claude's recommended answers (standing permission). |
| B12 | B: step 4b code | 0 important / 2 nits (on a 320 phone with 200% text the About and Frame bubbles got very thin beside him; the hint is said twice, once as the bubble and once as the button's description) / 1 older (on a phone the gallery bubble's tail points at nothing) | First nit fixed: the bubble now goes under him when it can't keep 8rem beside him (wraps only at 320 with 200% text; checked at 320, 375 and 1200). Second left as is, the same as step 4a. Older one goes to the owner. axe: 0 violations. |
| C12 | C: step 4b code (fresh agent, code-review at high) | 1 important (Frame's row didn't wrap, so at 320 with 200% text the page would scroll sideways) / 1 nit (the new `.paper-bubble > p` rule beat Today's own bottom margin) / 0 older | The important one was already fixed by B12's change (the row wraps, bubble 8rem). Checked in Chromium: About and Frame at 320 (100%, 200%), 375 and 1200 have no sideways scroll. Nit fixed: the rule is now `:where(.paper-bubble) > p`, so Today's margin wins. Checks: `npm run check` passes (1213 tests). |
| A7 | A: step 5 plan | 3 important (the hard-word match was looser than the review's plain reading: k1ll, "d i e", look-alike letters, zero-width spaces, accents, stretched letters, stars, kid slang, most emoji; the tests only proved the lists they were built from, and some disclosures have no hard word at all: "Daddy comes into my room at night", "There is no food at home"; "tickle" and "sniff" can be the disclosure itself) / 4 nits (first key after a loaded draft; a delete also nods; the gate and "once until under 8" don't say how they combine; a move at 3 s cuts a 3.2 s one) / 0 older | Fixed in the plan: a copy of the plain reading; slang and the full emoji list; an about-me rule (the writer plus another person, the body, home or myself is calm) that doesn't need a list to know each disclosure; tickle, sniff, soft, silky, touch, rub, warm off the harmless list; tests on every review list entry and hurt row (also with the put-down cut off), and a held-out set a fresh agent writes. All nits taken. |
| A8 | A: round 2, step 5 | 1 important (the about-me rule needed a writer word: "Want to disappear forever", "Her stepdad locks her in the closet every night" still played) / 4 nits (i'm and im as writer words; cutting the put-down at a comma lost a disclosure that came first; the shrug skipped `calm()`; the owner note understated how close the browser list gets to the review's; other languages) / 0 older. Round 1: 6 of 7 fixed, finding 2 partly. | Fixed in the plan: hint words are calm alone, and a person with a body or home word is calm with no writer word; all four nits taken; a second held-out batch. After 2 rounds: the owner's call whether to run round 3 or build. |
| A9 | A: round 3 (the owner asked for it), step 5 | 3 important (moves fire at each word, so in 17 of the 40 held-out sentences a sense move plays before the harm is typed; the plain reading copy left out dropped apostrophes, chat spellings and one-letter slips: "I dont want to be alive" played; other languages in a-z letters weren't calm: "Estoy solo en casa..." played; also "not wake up") / 4 nits (the second held-out batch isn't written yet; the put-down-deleted test would fail on put-down-only rows; person and body lists missed him, her, lap...; harmless words' forms weren't said) / 0 older. Ordinary sentences: 2 or 3 of 8 went calm. | Fixed in the plan: the three reading steps, a not-English rule, phrase parts, the lists, the deleted-put-down test only on hurt rows, a check at every word; "under" off the body list (it made "The snow sparkled and crunched under my boots" calm). The first important one has no list fix: the owner's call, A (moves at the end of a sentence, recommended), B (none on Write) or C (as planned). |
| C13 | C: step 5 code (fresh agent, code-review at high) | 6 important, all a move on a sentence that may tell of harm: "..." and "Mr." counted as a sentence end; the end check looked at the end of the whole text, so typing before a saved sentence played; a name as a sentence's first word wasn't a person ("Bob gave me yummy candy."); we're/they're lost their apostrophe and read as were/theyre; tears, sobbing, upset, painful, drinking, 😭 and "Dad was buzzed" played; hand, mouth, feet and other body words were missing / 0 nits / 0 older. Hook timing, cleanup, the gap and `sync()` checked, no finding. | Two rule changes: `endsSentence` skips "..." and title dots; the hook plays only when the change typed on at the end (old text starts the new one), so an edit earlier or a delete plays nothing. A name is a common first name, or a capital first word that isn't a usual opener. Contractions read in full first. Added the crying, pain and drinking words, -ful/-ness forms, 18 emoji, body words, and words that are hard only next to a person (buzzed, salty, lit...). Each case is a test. Checks: `npm run check` passes (1329 tests). |
| C14 | C: round 2, step 5 fixes (fresh agent) | 5 important, each a C13 fix only partly done: a dot after an initial ("from Mr. B.") ended a sentence; an edit in the middle, then a key at the end, played on the half-typed part; capital names ending in -s (Marcus), "mr lee" and lowercase names not on the list; more crying, pain, drinking words and emoji; shoulders, hips and other body words / nits: spaced dots, "theyre", and some happy sentences now calm (drink, salty, a capital first word with "my") / 0 older. Contractions fixed. 13 of 16 ordinary sentences still play. | Fixed: an initial's dot and spaced or mixed dots aren't an end; a move needs the last sentence to start after the last edit or delete (so after an edit in the middle, only a whole new sentence at the end plays); a capital first word ending in -s is a name with a writer word; mr, mrs, coach, teacher are persons; the words, emoji and body parts added. Each case is a test. Left: a lowercase name not on the list ("kayden gave me yummy candy.") still plays; words alone can't tell it from a lowercase thing. Two rounds done: a third is the owner's call. |
| B13 | B: step 5 code | 1 important (he never stopped while a child kept typing: each word's nod, and each mood change, woke his 5 s settle, so the motion lasted as long as the typing, WCAG 2.2.2) / 2 nits (no aria-hidden on the canvas; Today not tested, though step 5 only wires Write) / 1 older (axe: the nav logo's name doesn't match its text, 2.5.3) | Fixed: he nods only on the first change after a pause and holds still while typing goes on; on Write his face and prop also wait for the pause. Checked in Chromium (a key every 150 ms for 25 s): the picture stops changing about 5 s in; after typing stops, the end-of-sentence move runs about 5 s, then he is still. The canvas has aria-hidden. Flashes, focus and the screen reader checks passed. The older one goes to the owner. Checks: `npm run check` passes (1350 tests). |
| C15 | C: round 3 (the owner asked for it), step 5 | 3 important: a closing quote counted as a sentence end ("\"Do you want yummy candy?\"" played, though dialogue goes on with a tag); words for people missing (sitter, principal, buddy, sis, granddad...); harm phrases missing (cant breathe, I am done, passed away, run over) / nits: "chin"; capital -s first words with a writer word go calm ("Cookies taste yummy to me."); a slow typer (2-5 s between keys) wakes him at each pause, so motion lasts as long as slow typing; the face lags the bubble up to 2 s / 1 older: the happy face and wave come from word and sense counts, not calm(), so a harm sentence can get a happy face (no move plays). Round-2 fixes held; 10 of 12 ordinary sentences play. | Fixed: a closing quote is not an end; the people words, the phrases and chin added; each a test. Left: the slow-typer and face-lag nits, and the happy face on a harm sentence, go to the owner. Checks: `npm run check` passes (1357 tests). |
| H2 | Second held-out batch, step 5 (a fresh agent that saw no list and no rule; 48 sentences: "I" left out, about a character, other languages, hints) | 2 of 48 played as written ("he ate the yummy soup fast becuase his mom only feeds him sometimes."; a Vietnamese one without accents); 5 played with a happy sentence added, 4 of them in other languages | Two rules: someone's family with he, she, him or her is calm; 5 words in a row with no small English word (or 8 words with only one) is another language. No sentence was edited; all 48 are now tests, with a happy sentence before and after. |
| C16 | C: H2's rules (fresh agent, code-review at high) | 1 important: the place words added to the small English words made 4 to 7 word texts count as English, so "Slept under bridge. Yummy popcorn." played, calm before / 1 older: "ele me machuca...", "il me tire..." and "anh ay lam em so" played | Fixed: a place word only ends a row of non-English words, it doesn't count as a small word; common French, Portuguese and Vietnamese small words added. Each case is a test. Compared with the rule before H2 on 20,470 texts (samples and random mixes): 0 became less strict. Also from this review: the hook now says "typing" in the same pass as the first key, so his face can't change on it. |
| Browser | Held-back happy face, in Chromium at 1200, 375 and with reduced motion (Dec 22) | 0 important: the happy face goes as soon as "and he hit me" is typed and is back on the next happy sentence / 1 nit: his everyday face still has a small closed smile | Left as is; told to the owner, with the bubble's "I can picture it!" beside a harm sentence. |
| A10 | A: calm words plan | 4 important (with the sense coach on, only 2 of 64 harm samples reached the two praise lines: the rest got "getting clearer!" or "getting there!"; praise came back after 1.5 s on a half-fixed harm word; tests listed as unedited had to break; "Thank you for writing them down" sounds finished, so a child may never send it) / 4 nits (face and words could disagree for 0.5 s; where the state lives; the tip a press adds; tell the owner the cost) / 2 older (after sending, the playful catch and "it will appear in the Show ME gallery"; an untouched redo says "Let's make it even better") | All 4 fixed in the plan above. Nits taken; the press tip stays and is listed. Older: for the owner. |
| A11 | A: round 2, calm words | 3 important (editing a harm word before the end mark let praise back; three more Write tests had to change; the short line didn't say how to send) / 2 nits ("I'm reading." can feel like being watched; his bubble changes about 3 times in an ordinary sentence, up from 2, as half-typed words set calm off) / 0 older | All 3 fixed and tested: only adding at the end counts, the tests are listed, the short line names Ask Scribbles. First nit fixed by the same line. Second accepted. |
| C17 | C: calm words code (fresh agent, high) | 0 important / 4 nits (calm can stay on a clean sentence after a mid-text retype, until the child adds at the end; praise can come back beside a half-fixed harm word after cut and paste, a reload, or a space at the end; his bubble changes more often, 8 times at worst; "Ready when you are." is an idiom) / 2 older (the Tell word line in a harm sentence doesn't say how to send; what A10 lists) | The idiom is now "You can send it any time." The rest are left: the first errs safe, the second needs the check to miss the broken word. |
| Browser | Calm words, in Chromium at 1200 and 375 (sense coach on) and 320 (off), Dec 22 | 0: calm on harm at each stage, still calm 2.8 s after "hurt" became "hur", praise back once it was "howled past the gate."; no sideways scroll, no page errors | |
| QA Wolf | calm words, #553 on `20c9861` | 3 of 4 flows passed; "Write lights up the senses a sentence uses" failed, as it typed two ordinary sentences the strict check flags and expected the old words | QA Wolf's investigator found no app bug and swapped only those two sentences (and their cue words) in #553's own environment; the exact-words checks stayed; 4 of 4 pass |
| A12 | A: step 6 plan (fresh agent) | 3 important (confetti used up unseen while he is off screen or the tab is hidden; replays when less motion goes on and off; he moves about 8.4 s) / 4 nits (a nod can stack on the confetti; stickers may be tiny; My sentences uses the confetti up; the all-done page needs its own bubble rule) / 1 older (the CSS jump can play off screen) | All 3 fixed in the plan; the all-done rule and the sizes check added; My sentences accepted and said. The nod can still stack for 0.6 s: listed. |
| Access | Built Today page, step 6 (accessibility-auditor) | 1 important (at 200% text the all-done page's bubble covered the top of "See all") / 1 nit (side stickers are slivers on a phone; the words cover it) / 1 older (no bubble border in forced colors) | Fixed: the bubble sits 40px higher there. Motion measured 4.4 to 4.9 s from the jump. |
| C18 | C: step 6 code (fresh agent, high) | 1 important (he moved up to 36px when pressed, as the bubble grew) / 6 nits (no test for the confetti's clock or his stickers; `onScreen` started true; one visible pixel counts as on screen; Tells added mid-visit could replay confetti; no `roundRect` before Safari 16) / 1 older (an approval counts as seen when Today draws, not when he cheers) | Fixed: he stays put at 1200, 768, 375 and 320 (measured over 4 presses). Taken: both tests, `onScreen` starts false, square corners where `roundRect` is missing. Listed: one pixel, Tells added mid-visit, the older one. |
| C19 | C: round 2, step 6 (same agent, the fixes only) | 0 important / 2 new nits (at 200% text on the all-done page the bubble's point lands by his eraser; no test for `onScreen` starting false) / 0 older | All fixes hold. The settle after the confetti is guarded only by the frame count in Chromium. Nits listed. |
| A13 | A: step 7 plan (fresh agent) | 2 important (a nap and a wake set together reach the model as nothing, so no stretch after a tablet slept; the planned tests couldn't see that) / 4 nits (which clock; check it at every sign; a click with no pointer event; say that turning naps off wakes him) / 0 older | Both fixed in the plan: the "waking" step, and tests that watch the canvas as the model does. All nits taken. Building with Claude's recommended answers (standing permission). |
| C20 | C: step 7 code (fresh agent, medium) | 0 important / 1 nit (the "nothing left behind" test didn't notice a tab listener left on) / 0 older | Fixed: the test now shows the tab again after he leaves; it fails without the cleanup. |
| B14 | B: step 7, the built page | 0 important / 0 nits / 0 older | Measured: with the real wait he naps after 2 minutes; the nap's motion ends at 5.0 s, the stretch's at 4.0 s; none under reduced motion, also when turned on mid-nap. Same accessibility tree before, during and after. Still to do by hand: NVDA. |
| A15 | A: the freeze fix (fresh agent) | 0 important / 1 nit (no check that he really moves on the page) / 0 older | Taken: a new row in its list. The owner asked for the fix. |
| C21 | C: the freeze fix (fresh agent, medium) | 0 important / 0 nits / 0 older | In Chromium with "off, on" forced together: 0 frames before, 300 (nap) and 241 (stretch) after; 0 off screen. |

## The owner's OKs

- Plan: standing permission once Audit A has no open important finding
  (it makes Scribbles no less strict). Safety call: the owner picked the
  recommended mix, Dec 21.
- Mockup: round 1 (CSS) turned down, Dec 21: "still look cheap". Round 2
  (three.js): look A, Glossy toy, picked Dec 21 in the chat. Round 3
  (moves): springy arms asked for Dec 21 and done; Audit B round 3 fixed, round 4 (fixes only) running.
