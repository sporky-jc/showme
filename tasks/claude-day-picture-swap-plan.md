# Plan: new pictures for three days

## Size

Normal, because a picture kids see changes on Today, Write and the
sentence cards. No code, words, buttons or headings change.

## Goal

Day 15, Day 16 and Day 19 show new pictures, made for Show ME. The
owner asked for realistic ones, so they look like photos, not drawings.

How we'll know it worked after merge: on staging, each of the three picture
addresses gives a file whose hash (its fingerprint) matches the repo's. An
address that isn't there answers with the home page and "200", so "it loads"
proves nothing. Then a look at the three days on Write.

## What changes

- `client/public/sentenceimages/`: the three files get new contents and
  **keep their names**. The names are in `backend/public/tellList.ts`, so
  keeping them means no backend change and no minutes where the page and the
  server disagree.
- Each picture sets a scene and leaves the describing to the kid. Each is an
  original scene. Two ideas a day, the owner picks:

| Day | Tell (stays) | A: a scene | B: a closer look |
|---|---|---|---|
| 15 | Describe Godzilla. | A city road from above with one giant footprint smashed into it, tiny cars beside it | The shadow of a giant clawed hand on a brick building |
| 16 | Describe Pikachu. | Yellow sparks jumping between tall blades of grass | One big lightning bolt over a green meadow |
| 19 | The movie scared the little boy. | A boy in a dark movie theater, seen from behind. The screen only glows | A boy with wide eyes peeking over a popcorn tub |

- Size: 1000 x 667 JPG, no heavier than the file it replaces (37, 57 and
  31 KB).
- The important part of each picture sits in the middle 28% of the height
  and the middle 55% of the width, because the frames cut the rest.
- The pictures are made with an open AI picture model whose license lets us
  use them (SDXL with SDXL-Lightning, OpenRAIL++), run on our own machine.
  No real person's photo and no character goes in. A short note in
  `tasks/day-pictures/` says how each chosen one was made. Nothing extra
  goes in `client/public`, which is served.

## Not in this change

- The Tell words. They are frozen: students have written for them, and the
  reviewer's tests use them.
- The other day pictures.
- Production: the public site changes only at the owner's next promote.

## Known, left

- A browser that already has an old picture may show it for up to about 8
  days (`netlify.toml`: kept 1 day, then up to 7 more while it checks). New
  names would avoid that, but need a backend change.
- Day 16: a kid who doesn't know the character gets less help from a scene.
  The owner weighed this with the mockup.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every Tell's id, order, words and picture address | `backend/public/tellList.ts` not in the diff; `tellList.test.ts` | Yes |
| Every day has a picture file | A new client test: each address in the list is in the folder's own list of names (`readdirSync`), same capitals | Yes: `client/src/dayPictures.test.ts` |
| The other 32 pictures | Only three picture files in the diff | Yes |
| The important part shows in every frame: Today, Write big, Write small (84px square), gallery and phone cards | A look at 320, 767 and 1280 wide. 767 is the hardest: Today's photo is about 695 x 132 there | Yes, with these same files, on Today, Write and gallery cards. At 767 the heel is cut a little; it still reads as a footprint |
| Pages load as fast | No new file is heavier than the one it replaces | Yes: 36,583, 55,671 and 30,669 bytes |
| Screen readers: pictures stay unread extras, since the Tell is in words | `alt=""` untouched | Yes |
| Not too scary for a 9-year-old | The owner looks at the mockup | Yes, picked Dec 24 |

## Tools

| Job | Tool |
|---|---|
| All | Playbook defaults. The mockup shows both ideas for each day inside the real page frames, then Audit B, then the owner picks |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C1 | Fresh code reviewer, medium | 0 / 4 / 0 | All four were words in this plan; all fixed. |
| B1 | Fresh accessibility agent, on the mockup | 3 / 7 / 1 | Day 15 A remade: hard edges, cracked road, all three toes and most of the foot in the tablet crop. Day 19 B: the smudge under the chin is gone. Day 19 A (important: "scared" doesn't show) and Day 15 B (important: unclear in the tablet crop) left as they are and told to the owner; if either is picked, it is remade first. Older: the tablet strip on Today crops any picture hard. |
| A2 | Same agent, fixes only | 0 / 2 / 0 | Both nits taken: two lines reworded, the OK line filled in when the owner answers. |
| A1 | Fresh agent | 2 / 5 / 1 | Both important fixed: the crop check covers 767px and the 84px square, with a safe middle; two ideas a day, Audit B and the owner's pick. Nits taken: browser copies, hash check, note kept out of the served folder, file sizes, Day 16's trade. Older: told to the owner. |

## The owner's OKs

- Plan: "do the mock up, make it realistic and show me the design" (Dec 24)
- Mockup: "Build 15A 16B 19B" (Dec 24)
