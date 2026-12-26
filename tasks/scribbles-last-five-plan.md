# Plan: the last five Scribbles items

**Size:** Normal (what he does and one line of words; no logins, server or
safety checks). **Asked by the owner, Dec 25:** "let's dig deeper at the
remaining ones, what is the plan to fix them and audit and showcase the
before and after to me". So this is built and audited on a branch, shown to
the owner, and **merged only after they pick**.

## Goal

The items left over from the 3D review are fixed, without a new risk.

## The plan: four small pull requests and one for the films

1. **Feel** (`model/actions.ts`). A soft pink cloud floats by his free hand;
   he pats it three times, it squashes, and he shuts his eyes and grins.
   2.4 s (was 1.8 s). Works with the note in hand and with the happy face.
   Other idea to show the owner: a feather that tickles his cheek.
   Also: an empty sticker list no longer writes an error to the console
   (from #595).
2. **Floor shadow** (`Scribbles.tsx`, `ScribblesLive.tsx`, `scribbles.css`,
   `model.ts`, `scribbles-stills.mjs`, the pictures). The pictures are made
   again without his shadow, and it becomes one picture of its own under
   him. It stays on the floor, smaller and lighter as he goes up. The live
   view keeps drawing its own, except in the cheer, which lifts the whole
   view. The pictures and the code that draws the shadow go in together. A
   tab left open over the deploy may show him with no shadow until it's
   reloaded; that's accepted.
3. **The line under the box** (`writeCoach.ts`, `Write.tsx`). With the Tell
   word still there, "Almost! Show, don't tell." takes the place of "Nice and
   vivid!". Calm words still come first.
4. **Behind a phone's keyboard** (`useScribblesCoach.ts`, `Write.tsx`). A
   move picked while at least half of him is covered waits, and plays once
   when he can be seen. New words drop it, and so does sending. The first
   move he picks is kept (the light bulb can't take its place), and he rests
   before a light bulb that comes after it. It goes through the same checks
   as before, so nothing new can play on a hard sentence.
5. **Seven films** (`showme-films`, then their web copies here). One camera
   stop moves left and out a little (from x 760, zoom 1.6 to 1.68, to x 672,
   zoom 1.55 to 1.6, and y so the card above him sits as before), so he is in the picture while he thinks. Only the
   picture is made again; the finished films' own sound is kept as it is, so
   no voice or music is made. Same length, captions and posters.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Playful moves never play on a sentence that may tell of harm; a waiting move is dropped when the words change | `moves.test.ts` unchanged; new test in `useScribblesCoach.test.tsx` | Yes |
| Every move ends within 5 s; no more than one every 3 s | `model.test.ts`, `useScribblesCoach.test.tsx` | Yes |
| At rest his pictures look the same | each old picture against the new one with the shadow, pixel by pixel | Yes |
| Reduced motion: nothing moves, and his shadow is there | tests; the built app | Yes |
| He is never shown with two shadows or none | tests; the built app, live and picture, in the cheer | Yes |
| Calm words under the box when a sentence may tell of harm | `writeCoach.test.ts` | Yes |
| The films' words, voice, music, length and captions | the sound is copied; the old film made again matches the finished one (0.996) | Yes |
| QA Wolf names | no heading, button or label changes; "Nice and vivid!" still shows when no Tell word is there | Yes |

## Not checked here

A real iPhone: the keyboard is simulated. Worth one try before production.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A and C together: five fresh agents (plan; keyboard and words; shadow and cloud; films; accessibility), then five more that tried to prove each finding wrong | 0 / 8 / 1 | All 8 nits fixed: the light bulb took the place of the waiting move; no look when the view scrolls; a waiting move could play beside "We couldn't send"; no rest before the light bulb; the pat missed the cloud with a hand on his chin; the length table said 1.8 s; "Swap one word" pulled away from the bubble's advice; the films' colors were a little off the finished ones (now the same). Also the open-tab note above. Older, for its own change: at 320px with 200% text the Tell heading is cut off |
| 2 | The fixes from round 1: two fresh code reviewers, then one that tried to prove the finding wrong | 0 / 1 / 0 | Fixed: a send that failed within 2 or 8 s could still be followed by a move beside "We couldn't send". Now words that were sent get no more moves |

## The owner's OKs

- Dec 25, after the before-and-after page: "Cloud & merge all five".
