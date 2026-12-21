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

- Mockups are on a design canvas, ready for the owner to pick:
  https://claude.ai/artifact/SQNStXScJZ7Mc7XD12gAjU
  - A, Soft clay: today's SVG with light and shade. Squash and stretch on a poke.
  - B, Real turn (recommended): a six-sided pencil in CSS 3D that sways and
    spins. Arrow keys turn him.
  - C, Pop-up layers: flat layers that slide apart with the mouse.
- No option adds a library. WebGL (three.js / react-three-fiber) was ruled
  out: a big download, weak on school Chromebooks, and a page can hold only
  a few WebGL views at once, while some pages show Scribbles more than once.
- Audit B: done, 2 rounds, no important finding open.
- Waiting on: the owner's pick. Then Audit A on the full build plan.

## What changes (once an option is picked)

- `client/src/components/Scribbles.tsx`: the new drawing. Same props
  (`mood`, `prop`, `size`, `decorative`, `reaction`), plus `onPoke` /
  `pokeable`.
- `client/src/theme/paper.css`: new keyframes, all stopped under
  `prefers-reduced-motion: reduce`.
- Pages that let kids poke him (Welcome, Login, Today, Write, Refresher,
  Gallery, My page, About, Frame): wrap him in a real `<button>`. The tip
  goes in text that is already on the page, or in a polite live region.
- Teacher cards and Admin: no poke. He stands still and is hidden from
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
- Mockup: waiting (A, B or C)
