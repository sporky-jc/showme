# Plan: the 31 small items from the Scribbles 3D review

Built on `claude/happy-face-held`, one pull request for each part, in this
order. The review (Dec 24) found them; two checkers tested each one. The
first four, larger fixes are in `scribbles-review-fixes-plan.md`.

## Size

Normal, all four parts: behavior and layout in the client only. Nothing in
the backend, a workflow, student data, or what Scribbles thinks of a
sentence. No mockup: nothing new is designed; each item makes a screen do
what it was already meant to do.

## Goal

Each of the 31 is fixed, found already fixed, or dropped with a reason
the owner can read here.

How we'll know after merge: staging's commit is the merge, its automatic QA
Wolf run is green, and the review's own probe, run on the built app before
and after, shows each finding gone.

## What changes

### Part 1: how he moves (`client/src/scribbles/model/`)

- **2, 3, 4 (snaps).** One rule for all of them: when his mood, state or
  move changes, or he starts moving again, he carries the last pose drawn
  into the new one over about a quarter second (the difference in turn, lean
  and hop fades out). A turn fades the short way round, so a dance's
  spin isn't undone; not under reduced motion. The first live frame starts
  from his picture's pose.
  Happy's hop starts from the floor when the mood starts. The scribble's
  start and end ease at both ends. His feet never go under the floor.
- **5 (smell).** Each puff gets its own material (they shared one, so all
  faded together), more room between puffs, and a path that ends at his
  mouth, not his eye.
- **7, 8, 9 (cut off at the canvas edge).** The cheer (7) fits
  since the third fix (#583). A smaller, slightly lower light bulb, and no
  happy hop under it, so its rays fit; no thought dots
  during a dance.
- **11 (soft in 3D).** The last frame, once he stands still, is drawn at the
  screen's full sharpness. Moving frames keep the 1.5x cap.
- **12 (memory).** Old faces, props and stickers are let go when replaced
  (not the ink they share).
- **22 (See and Taste stickers).** A wider white rim, so the sticker stands
  off his yellow paint.
- **6 (Feel).** Tried: both arms hugged across his front. In the pictures his
  arms went into his body and the note over his side, so it read worse. Left
  as it is: it needs an idea from the owner, not a small fix.

### Part 2: his picture on the pages (`Scribbles.tsx`, `scribbles.css`, pages)

- **19, 20 (moves over before he is seen).** His CSS motion, and a cheer or
  nod the page starts, wait until half of him is in the window, above the
  room the page keeps for a bar at its foot. Once seen, he stays seen. A browser that can't say plays
  them at once, as now.
- **27, 28 (starts again).** He is always the same outer element; where he
  can be pressed, a real button lies over him. Same name, words and size. While the
  button is there, he around it has no role and isn't hidden.
  So becoming pressable no longer draws him anew.
- **14 (a press repeats the hop).** Once pressed, a picture only nods; its
  mood plays again when the mood changes.
- **17 (film jumps).** On the refresher's film step the small Scribbles
  stays out at every width (as on phones): he is in the film's picture.
- **18 ("You've got it!").** A new Scribbles on the last step, so he hops.
- **30 (empty gallery).** "Yours could be first!" when there are none
  (not while the page loads).

### Part 3: where he stands (`paper.css`)

- **15** a smaller play button and label on phones' film pictures.
- **21** a thin edge on his speech bubble and its point. The bubble keeps
  its size.
- **23, 24** he and his bubble line up at the top on About, Gallery and
  Write, so a longer bubble grows down and he stays put. The point
  stays at his face. About's bubble has its full width from the start. On a
  phone the gallery's heading has a line to itself, with him and the bubble
  on the next.
- **25** the Write bubble may be as wide as the room there is.
- **26** on Welcome, from 576px to 991px the sentence's last line ends
  before him; on a phone he gets smaller when big text widens the switch.
- **29** on a 320px phone the gallery bubble stays beside him.

### Part 4: what he says and does on Write

- **10** no high five or dance while the Tell word is still in the text
  (`pickMove`). They aren't used up: they can play at the end of
  a later sentence, once it is gone. The
  shrug and the sense moves stay, as tested.
- **31** when a sentence couldn't be sent, or waits for secret words, his
  happy face goes back to the everyday one (`coachFor`) until its words
  change. His words stay, so
  the red note is the only thing read out.

Both make him quieter, never less strict about a worry.

### Not in the 31

- His writing moves behind a phone's keyboard wait for a try on a real
  iPhone (see the other plan).

### Dropped, with the reason

- **1 (hops while scribbling):** already fixed by the third fix (#583);
  its test is `model.test.ts`, "keeps his tip on the line".
- **13 (floor shadow in picture hops):** the shadow is painted into all 32
  pictures. It would mean making them all again for a soft shadow, half a
  second at a time.
- **16 (cut off in seven films):** it is in the video files. Both checkers
  said it isn't worth making seven films again. Better framing next time a
  film is made.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every move stops within 5 s; he never stops with eyes shut | existing `model.test.ts` rules, for every move and mood | Yes |
| Confetti plays once, only when seen | existing tests; the built app on a phone size | Yes |
| No frames are drawn when he is still, off screen or in a hidden tab | `model.running` in the tests; the probe's frame count | Yes |
| Reduced motion: nothing moves, and nothing waits hidden | tests, and the built app with the setting on | Yes |
| Playful moves never land on a sentence that may tell of harm | `moves.test.ts`, its rows unchanged; `calm` and `mayTellOfHarm` not edited | Yes |
| He is a real button called "Scribbles the pencil", 44px, with a focus ring, forced colors too | tests, keyboard look on each page | Yes |
| Names QA Wolf flows use | no heading, button or label is renamed | Yes |
| No sideways scroll, nothing covered, at 320px and at 200% text | the built app, old and new, on every size in the probe | Yes |
| His bubbles still read out once per press, and don't read the first line anew | the `aria-live` parts aren't moved | Yes |

## Tools

Defaults, plus the review's probe (kept outside the repo).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Audit A, three fresh agents (model, pages and coach, layout and scope) | 2 / 16 / 0 | Important: a dance's full turn would have been undone in a quarter second (now the short way round); About's bubble needed a steady width or he would still move. The nits are in the items above |
| C1 | Audit C on all four parts: model, pages, accessibility (built app), then a checker | 0 / 2 / 0 | Both fixed, with tests: under 5 frames a second he froze mid-hop; earning a sticker made his old ones again |

## The owner's OKs

- Plan: Claude's own recommended answers, under the Dec 17 standing
  permission, once Audit A has no open important finding.
