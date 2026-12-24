# Plan: new pictures for four more days

It follows `tasks/claude-day-picture-swap-plan.md` (Days 15, 16 and 19).

## Size

Normal, because pictures kids see change on Today, Write and the sentence
cards. No code, words, buttons or headings change.

## Goal

Days 10, 12, 18 and 21 show new, photo-like pictures made for Show ME, so
they match the other days.

How we'll know it worked after merge: on staging, each of the four picture
addresses gives a file whose hash (its fingerprint) matches the repo's.

## What changes

- `client/public/sentenceimages/`: the four files get new contents and
  **keep their names**, so nothing changes on the server.
- Each picture sets a scene and leaves the describing to the kid. Two ideas
  a day, the owner picks:

| Day | Tell (stays) | A | B |
|---|---|---|---|
| 10 | I can't fall asleep. | A girl awake in bed in the moonlight. **In the strip:** her open eyes | A girl's open eyes over the blanket, a round clock with no numbers glowing beside her. **In the strip:** eyes and clock, side by side |
| 12 | The students were very loud, and the teacher couldn't do anything about it. | Kids shouting with their arms up, paper airplanes, a small teacher at the front. **In the strip:** the arms and airplanes | A teacher covering their ears, noisy kids at the same height. **In the strip:** hands on ears |
| 18 | It rained a lot this weekend. | Heavy rain running down a window. **In the strip:** the drops | Rain boots splashing in a big puddle. **In the strip:** boots and splash |
| 21 | Our lunch was gross. | A school lunch tray of gray, lumpy food. **In the strip:** the food | A kid pushing the plate away. **In the strip:** the plate and the hand; the face is a bonus |

"In the strip" is what must show in Today's tablet crop, about 695 x 132.

- Day 18 is not a flooded town: another day already shows one.
- Size: 1000 x 667 JPG. Days 10, 12 and 18 are no heavier than the files
  they replace (40,408, 75,712 and
  36,564 bytes). Day 21's old file is tiny (350 x 340,
  10 KB), so its new one may be up to 45 KB, about the middle of the others.
- The important part sits in the middle 28% of the height and the middle
  55% of the width, because the frames cut the rest.
- Made the same way as the last three: an open AI picture model whose
  license lets us use them (SDXL with SDXL-Lightning, OpenRAIL++), run on
  our own machine. No real person's photo and no character goes in. How
  each was made goes in `tasks/day-pictures/README.md`, and its "no heavier" line gets
  Day 21's exception.

## Not in this change

- The Tell words, which are frozen, and the other day pictures.
- Production: it changes only at the owner's next promote.

## Known, left

- A browser that already has an old picture may show it for up to about 8
  days.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every Tell's id, order, words and picture address | `backend/public/tellList.ts` not in the diff; `tellList.test.ts` | |
| Every day has a picture file | `client/src/dayPictures.test.ts` | |
| The other 31 pictures | The four are the only files changed under `sentenceimages` | |
| The important part shows in every frame: Today, Write big, Write small (84px square), gallery cards | A look at 320, 390, 767 and 1280 wide | |
| Pages load as fast, except Day 21, which may grow by up to 35 KB | The sizes above | |
| Screen readers: pictures stay unread extras, since the Tell is in words | `alt=""` untouched | |
| Kind and fit for a 9-year-old: nobody hurt or mocked, not scary (Day 10: calm, nobody else in the room, no shadow or open door), no stray text or logos, no odd hands or faces | Audit B, and the owner looks at the mockup | |

## Tools

| Job | Tool |
|---|---|
| All | Playbook defaults. The mockup shows both ideas for each day in the real pages, then Audit B, then the owner picks |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 1 / 7 / 1 | All taken: each idea names what must show in the strip; Day 10 B is a new idea; Day 12 A shows shouting; Day 10 is a girl and calm; four wording fixes. Older: the tablet strip crops hard, noted before. |

## The owner's OKs

- Plan: "Make new ones" (Dec 24)
- Mockup:
