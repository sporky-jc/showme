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
  Prototype: `tasks/loving-volta-5jtch8-scribbles3d.js` and
  `tasks/loving-volta-5jtch8-scribbles3d-actions.js`.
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
- **Safety call for the owner (recommended answer first):** sense-word
  reactions run in the browser before Scribbles' review, so a playful
  reaction could land on a sentence that later worries the reviewer (for
  example "the knife was sharp" makes him shiver). Recommend: react only to
  a short list of harmless sense words, never to words on the reviewer's
  worry lists, and never play confetti before the real approval. This makes
  him no less strict: the review is unchanged.
- Waiting on: Audit B on the 3D mockup and the moves, then Audit A on the
  full build plan.

## What changes (once an option is picked)

- `client/src/components/Scribbles.tsx`: the picture by default; the live
  3D view (a lazy-loaded three.js component) where he can be poked. Same props
  (`mood`, `prop`, `size`, `decorative`, `reaction`), plus `onPoke` /
  `pokeable`.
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
  never pushes out a note about the sentence; he keeps `role="img"`, the
  name "Scribbles the pencil" and his `scribbles--<mood>` class on the root;
  `forced-color-adjust: none` on the pencil; calm and thinking settle after
  a few loops.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The four moods, the props he holds, and catch and cheer | `Scribbles.test.tsx`, plus a look at the page | |
| The worried look on teacher cards is as clear as today | a look at the Teacher page; NoteBody tests | |
| QA Wolf names: headings, "Start showing", "Ask Scribbles", sense buttons, labels | journeys tests; QA Wolf after quiet hours | |
| A poke never sends, saves or changes a sentence | unit test on each poke handler | |
| No motion under `prefers-reduced-motion: reduce` | a CSS test like the existing ones, plus a look with reduced motion on | |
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

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | B: the mockups | 4 important (a poke with no feedback on some pages; the "Scribbles the pencil" image name lost; a poke pushing out the coach's note on Write; Contrast themes erasing the pencil) / 4 nits (spin and a "dizzy" prize; arrow keys; the live region must already be on the page; the teacher card loses its wobble and grows from 66 to 103px tall) / 1 older (he moves forever, with no pause) | All 4 important fixed in the mockup and the table. Taken: no dizzy prize, no arrow keys, calm and thinking settle after a few loops. |
| 2 | B: the fixes | 0 important (3 fixed, 1 partly: the demo on Write didn't match the rule) / nits: keep the `scribbles--<mood>` class on the root img (Today.test.tsx:362); check with NVDA that the button reads "Scribbles the pencil, button"; happy and worried still loop | Write demo fixed; `fc` moved to the pencil only. The NVDA check and the class go into the build's checks. |

## The owner's OKs

- Plan: waiting
- Mockup: round 1 (CSS) turned down, Dec 21: "still look cheap". Round 2
  (three.js): look A, Glossy toy, picked Dec 21 in the chat. Round 3
  (moves): waiting.
