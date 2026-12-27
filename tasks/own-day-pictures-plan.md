# Plan: our own picture for every sentence

It follows `tasks/claude-day-picture-swap-plan.md` and
`tasks/claude-day-pictures-2-plan.md`, which made the first 7.

## Size

Normal, because pictures kids see change on Today, Write, the Gallery,
Pick a frame, Welcome and About. No words, buttons, headings or student data
change.

## Goal

Every picture that goes with a sentence is made for Show ME: the 27 day
pictures still to do, then Welcome's 4. New sentences get theirs the same way.

How we'll know it worked after merge: on staging, each changed address gives a
file whose hash matches the repo's, and the Gallery's small copies carry the
new fingerprints. Then a look at the changed days on Write.

## Why these first

Nothing in the repo says where they came from or what we may do with them.
A look at them sets the order:

- **Day 13** looks like a frame from a movie (its wide shape, a black edge).
- **Day 17** shows a real maker's sports car.
- **Days 8, 9, 24, 26 and 34** show real people's faces (26 only the lower
  half). Day 8's are children.
- **Day 27** is the owner's own dog. It stays.

## What changes: four pull requests

| # | Pictures | Why together |
|---|---|---|
| 1 | Days 8, 9, 13, 17, 24, 26, 34 | Faces, a likely movie frame and a real car |
| 2 | Days 1, 2, 5, 6, 11, 22, 25, 28, 29 | Places and weather |
| 3 | Days 3, 4, 7, 14, 20, 23, 30, 31, 32, 33, 35 | Rooms, food, things and animals |
| 4 | Welcome's 4, wide and phone copies | Its Show sentences describe the photos, and they are bigger |

Each one: make the pictures, a mockup in the real pages, Audit B, the owner
picks, build, check, Audit C, merge.

In 1 to 3:
- `client/public/sentenceimages/`: new contents, **same names**, so nothing
  changes on the server.
- `client/src/dayPictures/`: the copies and `sources.json`, made again with
  `scripts/day-pictures.py`.
- `client/src/dayPictures.test.ts`: the crop test uses Day 13's very wide and
  Day 32's tall shape. In pull request 1, Day 7 (also very wide) stands in for
  Day 13. In pull request 3 the last odd shapes go, so the test gives
  `dayPicture` a made-up `sources.json` (a mock) with one wide and one tall
  picture. Both cases stay checked.
- `tasks/day-pictures/README.md`: how each one was made.

### The ideas

Two for each, and the owner picks. (Welcome's are two takes on one scene,
because its words describe the photo.) Each sets a scene and leaves the describing to
the kid. "In the strip" is what must show in Today's tablet crop (695 x 132):
the important part sits in the middle 28% of the height and the middle 55% of
the width.

| Day | Tell (stays) | A | B | In the strip |
|---|---|---|---|---|
| 8 | That class was boring. | A kid, chin in hand, gazing out a classroom window | A paper airplane on a desk, a blurred class behind | The face / the airplane |
| 9 | I am so tired. | A kid asleep on a couch, backpack still on | A kid mid-yawn over a cereal bowl | The face |
| 13 | He is late, and his train just left. | A grown-up in a suit with a suitcase on an empty platform, the train small in the distance | A dropped suitcase on the platform, the train pulling away | The person or suitcase, and the train |
| 17 | The car is super fast. | A made-up red race car, the road a blur | A made-up silver car on a desert road, a long dust cloud behind | The car |
| 24 | My leg hurts. | A kid on a bench rubbing a knee, a scooter tipped over beside them, face calm | A leg in a clean white cast up on a pillow | The knee / the cast |
| 34 | I lost my bike, and I got an F on my math test. | A cut bike lock on an empty rack, a crumpled paper beside it | A kid on the curb by an empty rack, head down over a paper | The lock and paper / the kid |
| 1 | It is cold outside. | Icicles on a porch roof, snow behind | A kid in a thick scarf, breath making a cloud | The icicles / the breath |
| 2 | It is hot outside. | A melting ice pop on a sidewalk | A cracked dry field under a big sun | The ice pop / the cracks |
| 5 | The house is super big. | A huge made-up mansion, a small kid standing before its doors | A long mansion front with rows and rows of lit windows | The kid and doors / the rows of windows |
| 6 | The house is very small. | A tiny cottage under one big tree | A tiny house beside tall sunflowers | The house |
| 11 | The king is rich. | A gold crown on a red cushion, coins around it | A treasure room lit by candles | The crown / the gold |
| 22 | We can not see anything in this fog. | A road with one street lamp fading into fog | The front of a rowboat, fog all around | The lamp / the boat |
| 25 | It was dark outside. | One lit window in a dark street | A flashlight beam on a night path in a park | The window / the beam |
| 28 | The flood was devastating. | A mailbox standing in brown water | A teddy bear on a porch step, water at its edge | The mailbox / the bear |
| 29 | Fourth of July was great. | Fireworks over a lake, families on blankets from behind | A small-town parade with streamers and plain red, white and blue bunting | The fireworks / the bunting |
| 3 | His room is messy. | Clothes, toys and balls all over a kid's floor | A desk buried in socks and cups | The pile |
| 4 | Her room is clean. | A tidy shelf of toys, a clean rug, sun coming in | A tidy desk, pencils in a row | The shelf / the pencils |
| 7 | The party was fun. | Balloons, confetti and a cake with candles | Kids in party hats laughing under confetti | The cake / the faces |
| 14 | She almost drowned in the pool. | A red and white life ring on a rippling pool, nobody in the water | A girl safe at the pool's edge, wrapped in a towel | The ring / the girl |
| 20 | The meal was delicious. | A steaming plate of spaghetti and meatballs | A stack of pancakes, syrup running down | The food |
| 23 | The plants were colorful. | A garden bed in every color | A flower stall with rows of bright pots | The flowers |
| 26 | This test is hard. | A pencil with a chewed end on a blurry paper, eraser crumbs around | A kid tapping a pencil on their lips, eyes on the ceiling | The pencil / the face |
| 30 | Describe your favorite pastime. | A soccer ball, paints and a guitar on the grass | A half-finished jigsaw puzzle on a table | The things |
| 31 | He dodged all the traps with ease. | A mouse trotting past empty, set-aside traps with cheese in its mouth | A stone hall with swinging ropes and gaps in the floor | The mouse / the ropes |
| 32 | The hot soup burned my mouth. | A steaming bowl of tomato soup, a spoon lifted | A pot on a stove, steam curling up | The steam and bowl |
| 33 | The gale blew the flowers back and forth. | Tall poppies bent over by the wind | A sunflower field leaning one way, dark clouds | The bent flowers |
| 35 | My mom is weak in the knee whenever she sees a mouse. | A tiny mouse on a kitchen floor, a grown-up's slippers up on a chair | A mouse peeking from behind a cookie jar | The mouse |
| W1 | It is cold outside. | A small hiker on a snowy hill of frosted trees, a trail behind | The same, the hiker nearer | The hiker and the trail |
| W2 | It is hot outside. | Golden dunes up to a clear sky | The same, from low on the sand | The dunes |
| W3 | His room is messy. | A bed, its blanket halfway to the floor, pillows tossed | The same, seen from the foot of the bed | The blanket's edge and the pillows |
| W4 | Her room is clean. | Pillows in a neat row, a smooth blanket | The same, straight on | The pillows and the blanket |

### How they are made

- The same free tool as the first 7: SDXL base 1.0 with SDXL-Lightning (both
  OpenRAIL++) and `sdxl-vae-fp16-fix` (MIT), run on our own machine. No paid
  credits. No person's photo, character, maker or brand goes in the words.
- 1000 x 667 JPG, each at most 60 KB or the size of the file it replaces,
  whichever is more. So the light ones may grow: Day 22 from 14 KB and Day 1
  from 19 KB, up to 60. Pull requests 1 to 3 may not make the 35 heavier in
  all, and each Welcome file is no heavier than the one it replaces, except
  the messy room: today's is only 752 wide (44 KB, phone copy 31 KB), so its new
  ones may be up to 80 and 50 KB.
- We may use them. In the US, a picture made only by AI may not be protected
  by copyright, so we might not be able to stop others from copying one.
- Welcome's are drawn up to 1480 wide and its phone copies are a tall middle
  cut, which is more than the tool makes in one go. Pull request 4 starts by
  trying to enlarge one. If it looks soft next to today's photo, stop and tell
  the owner.

### New sentences

The Starter and Stretch sentences (`tasks/todo.md`, Task 9) have no words yet,
so there is nothing to draw. When they do, each gets a picture the same way,
in the same pull request as its words. The file is named after its id
(`t-snow-day.jpg`), and `day-pictures.py` already makes copies for every
sentence in the list. The README gets these steps in pull request 1.

## Not in this change

- Any Tell's words, id, order or picture address. They are frozen.
- The 7 already made, and Day 27.
- AI pictures of students' own sentences: its own plan.
- Production. It changes only at the owner's next promote, so it shows the
  old pictures until then.

## Known, left

- Sentences already written may describe the old picture (Day 24's bike, Day
  7's colored powder). The Tell is still true for them.
- Welcome's photos keep their names and have no fingerprint, so a browser may
  show an old one for some days.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every Tell's id, order, words and picture address | `tellList.ts` not in the diff; `tellList.test.ts` | |
| Every day has its file, and its copies match it | `dayPictures.test.ts` | |
| The pictures not in that pull request | Only that group's files are in the diff | |
| The important part shows in every frame | A look at 320, 390, 767 and 1280 wide on Today, Write, Gallery and Pick a frame. In pull request 4: Welcome's big photo and its picker, and About's arched photo, wide and phone copies | |
| Pages load as fast, except the light days named above | Each file's size, the 35 added up, and Welcome's 8 one by one | |
| Kind and fit for a 9-year-old: no wound, blood or upset face (Days 14 and 24 show only a calm scene), nobody mocked, not scary, no stray or garbled words, logos, odd hands or faces | Audit B, and the owner's pick | |
| No real person, character, maker or brand | The words used, in the README, and Audit B | |
| Kids in the pictures don't all look alike | A look at all 35 together | |
| Welcome's Show sentences and `alt` words still say what the photo shows | Audit B reads each beside its photo; `tellData.ts` not in the diff | |
| Screen readers: day pictures stay unread | `alt=""` not in the diff | |
| QA Wolf names | No text changes | |

## Tools

| Job | Tool |
|---|---|
| All | Playbook defaults. Pictures: the tool above |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 4 / 11 / 1 | **Important, all fixed:** Welcome's snow scene keeps its hiker, so its `alt` stays true; the "nobody hurt" line now fits Day 24; the crop check covers Welcome and About; Day 5 B is a new idea that works in the strip. **Nits, all taken:** new ideas where one was sad, unsafe, repeated or likely to come out with garbled words; Day 26 moves to pull request 1; the sizes that may grow are named; how the crop test changes; two takes for Welcome; what happens if Day 27 has no answer. Older: the tablet strip crops hard, noted before. |
| A2 | Same agent, fixes only | 0 / 2 / 0 | All 15 fixed. Both nits taken: the messy room gets its own size limit; Day 8 B loses its doodles, which could come out as garbled words. |
| B1 | Accessibility auditor, on both review pages | 4 / 6 / 0 | **Important, all fixed:** the bottom bar swelled on phones; it could cover the focused button; its own button showed no focus ring; the technique chart leaned on color (now a table). All nits taken too. Rechecked at 375 and 320 wide: nothing covered, no sideways scroll. |

| A3 | Fresh agent, on "Build plan (Dec 27)" only | 5 / 6 / 0 | **Important, all fixed in the plan:** a height limit for the strip; a quality floor for busy pictures; `long-line` left out until approved; Welcome's size check restated; the four places Welcome's photo shows. Nits taken: a `today` size test, a `focus.json` test, focus spots only for live pictures, the mock in its own test file, corrected numbers. |

## The owner's OKs

- Asked for: "Plan our own pictures" (Dec 25, in chat)
- Plan: "Make them all and show me the mock ups" (Dec 25, in chat), so all four
  groups' mockups come at once
- Day 27: the owner's own dog, keep it (Dec 25, in chat)
- Mockups: all "good" (Dec 27, in chat)

## Where this stands (Dec 26)

- Review page for the owner: "New picture ideas", private, <https://claude.ai/artifact/B8xMQvdAFCtmbN4aksaSZq>. Picks are saved on the page, in its `picks` collection, one per item.
- The pictures on it are in `tasks/day-pictures/ideas/`. Every prompt and seed is in `tasks/tell-library/prompts.json`; the highest number of a name is the one used, except d24B, d33A, t-strong-robot and t-far-from-home (2) and t-many-questions (1).
- Some ideas were simplified while drawing, because the tool can't draw busy scenes. The page's captions say what each picture really shows.
- Next: the owner's picks. Nothing goes into the app before that.

## The owner's picks (Dec 26)

- **A:** Days 3, 4, 6, 7, 9, 14, 23, 29, 30, 31, 33, 35, and all four Welcome photos.
- **B:** Days 1, 2, 5, 11, 17, 20, 25, 26, 32, 34.
- **Try again:** Day 8 (like the original), Day 13 (running, the train taking off), Day 22 (fix the road), Day 24 (like the original), Day 28 (like the original).


New tries for those five are at the top of the review page (`d08r` and so on in
`tasks/day-pictures/ideas/`). In `prompts.json` they are: d08A-r62, d08B-r62,
d13A-r61, d13B-r71b, d22A-r62, d22B-r62, d24A-r71a, d24B-r71a, d28A-r61, d28B:
d28A-r62. When building Day 13, crop it so the runner's head shows in the
tablet strip.

Second answers (Dec 26): Day 8 **B**, Day 22 **A**, Day 28 **A** (from the new
tries). Day 13 again: realistic, and not running into the train. Day 24 again.

## Build plan (Dec 27): three pull requests, not four

(The working folders named above, and `final.json`, were only on the branch.
`tasks/day-pictures/README.md` and `tasks/tell-library/README.md` say how each
picture that was kept was made.)

The owner approved every day and Welcome picture at once (Dec 27, in chat), so
the groups are no longer needed. The final files are named in
`tasks/tell-library/final.json`. Several came from the newer free tool,
FLUX.2 klein 4B (Apache 2.0), run on our own machine.

**1. Pictures show their main part on every screen** (this section is new)
- `paper.css`: below 768px `.paper-today__photo` is `aspect-ratio: 2 / 1`
  instead of 132px high, up to `clamp(132px, 45svh - 12.6rem, 300px)`. So it grows
  only where the screen has room. A short phone (740 high or less, or an iPhone
  with Safari's bars showing) keeps 132px: the first try, 2:1 everywhere, pushed
  Start under the menu for 4 more sentences at 375 x 667 and 22 more at
  360 x 640. The focus spots do the work there. From 768px up nothing changes
  (270px arch).
- `dayPictures/focus.json`: for a day whose main part isn't in the middle, where
  to hold it: `object-position` in percent. `dayPicture()` returns it as `style`,
  so Today, Write and the Gallery all use it. A picture the build doesn't know
  gets none, as now.
- `SIZES.today` follows the new shape.
- It also brings the finished review files. The big idea folders
  (`tasks/tell-library/pictures*`, `tasks/day-pictures/ideas`) leave the branch
  first, so staging never gets them. The 114 approved library pictures stay, in
  full size, in `tasks/tell-library/pictures/`, until their sentences are
  added (`long-line` joins them when its new picture is approved).
- `focus.json` holds spots only for pictures already live. A test checks that
  its days exist and its numbers are 0 to 100.

Size limits, changed: 60 KB smudged busy pictures. Now JPG quality 62 or
better, and at most 90 KB unless a busy picture needs more to reach 62. A
phone mostly gets the WebP copies, so those are compared before and after.

**2. The 27 day pictures**: same names, new contents, their copies, their focus
spots and the README. The wide and tall cases move to a test file of their own
with a mock `sources.json`, because no odd shape is left but Day 27.

**3. Welcome's 4**, wide and phone copies. The tool's pictures are 1008 wide and
today's are 1480, so first enlarge one and compare; if it looks soft, stop and
tell the owner. The phone copy is cut around the focus spot. The photo is drawn
in four places (main photo, gray wipe copy, picker, About): any
`object-position` must be the same on the photo and its wipe copy, or it jumps.

### Must not change, added

| Must not change | How it's checked | Done |
|---|---|---|
| Today's Tell and its Start button fit on a phone's first screen | Start's bottom edge against the menu's top, for all 35 sentences, before and after, at 320 x 568, 375 x 667, 390 x 844, 667 x 375 and 767 x 1024 | |
| No picture is drawn from a file too small for it | `sizes` against the drawn width at 390, 767 and 1280 | |
| The page doesn't jump while a picture loads | The box has its height before the file is there (`aspect-ratio`) | |
| Write and the Gallery keep their boxes | Only `.paper-today__photo` changes in the CSS | |

### Checks on pull request 1 (Dec 27)

- All 35 sentences at 360 x 640, 360 x 740, 375 x 667, 390 x 664, 390 x 844 and
  767 x 1024: Start is never further under the menu than before. 390 x 844 and
  767 x 1024 are clear on every day.
- Accessibility audit: 0 important, 1 nit (360 x 740, fixed), 2 older (sideways
  scroll at 200% text; Start under the menu on very short screens).
- Audit C (`code-review`, medium): 0 open important, 2 nits. Taken: the cap uses
  `rem`, so larger text gets a lower picture. Not taken: a fallback for browsers
  without `svh`, because the build already leaves those browsers out.

### Checks on pull request 2 (Dec 27)

- All 27 on Today at 390 and 1280 wide, and in the smallest strip (303 x 132) and
  square (84 x 84): the main part shows in each. Scribbles' tip bubble covers
  part of the picture on a wide screen, as before.
- The WebP copies together: 1,747 KB before, 1,688 KB after.
- Audit C (`code-review`, medium, plus every picture against its Tell):
  1 important, fixed: on a phone held sideways (595 x 132) only a third of a
  picture shows, and some main parts were cut off. 11 focus spots moved, checked
  in that strip and the upright one. Day 35 can't show both the woman and the
  mouse there, so it keeps the spot that works on the other screens.

### Pull request 4, Welcome, as built (Dec 27)

(Pull request 3 became the Tell library's pictures.)

- Every box but About's on a small phone is a wide strip, up to 923 wide (a
  tablet held upright). So the photos are cropped to one, 1536 wide (messy 1400), and need no
  `object-position`. The phone copies are the same strip, 840 wide.
- Audit C, round 1: 2 important, both fixed. The big tree was dark though the
  sentence says "every tree wore a thick white coat"; the first files, 1000
  wide, were too small for a tablet. Nits fixed: the hiker's legs on About, and
  the comments that said "phone-shaped".
- KB, before and after: winter 155 to 51, summer 73 to 72, messy 44 to 80 (it
  was only 752 wide, and it is full of detail), clean 107 to 74; phone copies 101
  to 19, 62 to 40, 31 to 50, 50 to 31. The first photo a visitor sees is winter.
- The sand photo has thin clouds, so its `alt` says "under a bright sun".
- Looked at all four on Welcome, and About's photo, at 390, 991 and 1280.
- With it: two small moves in `focus.json` (Days 7 and 20) from the last
  audit's nits.
- Audit C, round 2: both closed. Nits: files over the size limit (fixed), Day
  11's move (put back), three odd marks that show only at full size (left).
