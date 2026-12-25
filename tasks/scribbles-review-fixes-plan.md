# Plan: the first four fixes from the Scribbles 3D review

Built on `claude/happy-face-held`, one pull request for each part, in this
order. The review (Dec 24) rendered every move and page on phone, tablet and
computer sizes; two checkers tested each finding.

## Size

Normal, all four: behavior changes in the client only. Nothing in the
backend, a workflow, student data, or what Scribbles thinks of a sentence.
No mockup: nothing new is designed; each part makes a screen do what it was
already meant to do.

## Goal

1. **Typing is never lost to a background download.** Today any script file
   that fails to load reloads the page (`vite:preloadError` in `index.tsx`):
   his 3D file, and the other pages' files that `prefetchPages` fetches in
   the background. A Google student's typed sentence is gone.
2. **Phone kids see his confetti.** He counts as on screen with one pixel in
   the window, even behind the bottom menu, so it plays unseen.
3. **His moves look right and end on time.** Happy arms swing into his body,
   scribbling cuts him off, he can stop with his eyes shut, and moves on
   Write run past the 5 second rule.
4. **The two sign-in screens open right.** "Are you ...?" shows a stray black
   box and can cut off "I'm not ..." on a phone on its side; the class-code
   box opens scrolled to its end.

How we'll know after merge: staging's commit is the merge, its automatic QA
Wolf run is green, and the review's own probe, run on the built app, shows
each finding gone.

## What changes

1. - New `client/src/newVersion.ts`: `openPage(load)` loads a page the
     student is opening. If its file is missing it reloads once (same rules:
     not offline, not within 10 seconds, not without storage), and otherwise
     lets the error through to the "couldn't load" message.
   - `NavbarComp.tsx`: each `lazy(...)` page uses it. `prefetchPages` doesn't,
     so a failure there waits for the click, as its comment already says.
   - `index.tsx`: the listener for every failed file goes.
   - `ScribblesLive.tsx`: nothing to change; its failure path (his picture)
     is now reached.
2. - `model.ts`: the confetti and the stretch start once at least half of
     him shows, above whatever the page keeps clear at its foot; he goes on
     moving while any of him shows there, so he never freezes in sight. That room is already in the
     page as `scroll-padding-bottom` on `html` (`paper.css`, kept right by
     `usePhoneBar.ts`), so the model needs no name from the page. Looked at
     again when the window changes size and each time he wakes. Anything that
     isn't a number (`auto`, on wide screens) is 0.
3. - `actions.ts`, `model.ts`: a move that raises an arm starts from the arm
     at rest, not from the happy pose, so happy looks like the other moods.
   - His happy hop fades out while he scribbles or cheers; the scribble leans
     less, so his whole body stays in the canvas.
   - No blink starts or carries on while he comes to a stop.
   - Every move ends the way the confetti does: he eases to a stop in 1.2 s.
     A mood that came up during the move still plays in full.
4. - `paper.css`: no outline on that heading (it only holds the keyboard's
     starting point, like the sign-in box's); the "Are you ...?" card doesn't
     scroll inside itself.
   - `Login.tsx`: the box goes back to its top after the keyboard is placed.

Not in these: drafts for Google students (they'd be kept on a shared
computer: the owner's call), and the phone keyboard over his moves (needs a
real iPhone first).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Opening a page whose file is gone after a deploy still reloads, once in 10 seconds, never offline | tests; the built app with the file blocked | Yes |
| A page that still can't load shows the "couldn't load" message | test; the built app | Yes |
| Confetti plays once for each approval, and waits until he is seen | model tests; the probe | Yes |
| He still moves where no bar covers him: tablet, computer, Write, Welcome | the probe on each | Yes |
| He never freezes mid-move while part of him can be seen | the probe, scrolled to 40% of him mid-confetti | Yes |
| Drawing stops when he is still, off screen or in a hidden tab | model tests; the probe's frame count | Yes |
| His moves in the everyday face look as they did (the scribble's lean aside) | contact sheets before and after | Yes |
| Reduced motion: no moving frames, right still picture | the probe | Yes |
| Which move plays, and that none plays for a worrying sentence | `moves.ts` isn't touched; its tests | Yes |
| "Are you ...?" keeps the keyboard's start on the heading, and shows nothing of the student's | `AreYou.test.tsx`; a look | Yes |
| The sign-in box starts the keyboard on its greeting | `Login.test.tsx` | Yes |
| Names QA Wolf uses | no heading, button or label is touched | Yes |

## Tools

Defaults. Checks also use the review's probe (kept outside the repo).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | the plan | 1 / 5 / 1 | Important: "half of him shows" as the rule for drawing froze him mid-move in plain sight. Now half only starts the confetti and the stretch; any part keeps him moving. Nits, all taken: `auto` isn't a number; go by how much shows, not `isIntersecting`; look at the bar's room again when he wakes; a mood that came up during a move plays in full; nothing more shows once a reload has begun. Older, left: after a page truly can't load, its link shows the same message until Refresh. |
| C1 | the code of all four parts (three reviewers, each checked by another agent) | 0 / 3 / 0 | Fixed: a test that CI's type check would refuse; standing still with up to half of him showing if a scroll stopped exactly on his edge. Accepted: a move that starts while he still moves from typing can make one stretch over 5 s (about 6 to 8 s, was 11 s or more); a move by itself stays within 5 s, and the comment now says that. |

## The owner's OKs

- Plan: "Build first four fixes" (Dec 24, in the chat), with the standing
  permissions in `CLAUDE.md`.
- Mockup: none needed.
