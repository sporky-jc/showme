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
| 10 | I can't fall asleep. | A boy wide awake on his pillow. **In the strip:** his open eyes | An alarm clock in sharp focus, a kid awake in bed behind it. **In the strip:** the clock and the kid's face, side by side |
| 12 | The students were very loud, and the teacher couldn't do anything about it. | Two kids yelling, papers in the air. **In the strip:** their open mouths | A kid shouting into a red megaphone, a noisy class behind. **In the strip:** the mouth and the megaphone |
| 18 | It rained a lot this weekend. | Rain running down a window. **In the strip:** the drops | Yellow rain boots on a wet road. **In the strip:** the boots |
| 21 | Our lunch was gross. | A school lunch tray of green, lumpy food. **In the strip:** the food | A bowl of lumpy green mush. **In the strip:** the mush |

"In the strip" is what must show in Today's tablet crop, about 695 x 132.

- Day 18 is not a flooded town: another day already shows one.
- Size: 1000 x 667 JPG. Days 10 and 12 are no heavier than the files they
  replace (40,408 and 75,712 bytes). Days 18 and 21 may be up to 60 KB,
  because rain and lumpy food have so much fine detail that smaller files
  look smudged. (The files they replace are 36,564 and 10,070 bytes; the
  middle of all 35 is 44 KB.)
- The important part sits in the middle 28% of the height and the middle
  55% of the width, because the frames cut the rest. Day 10's clock sits a
  little right of that; it still reads in every frame.
- Made the same way as the last three: an open AI picture model whose
  license lets us use them (SDXL with SDXL-Lightning, OpenRAIL++), run on
  our own machine. No real person's photo and no character goes in. How
  each was made goes in `tasks/day-pictures/README.md`, and its "no heavier" line gets
  the exception for Days 18 and 21.

## Not in this change

- The Tell words, which are frozen, and the other day pictures.
- Production: it changes only at the owner's next promote.

## Known, left

- A browser that already has an old picture may show it for up to about 8
  days.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every Tell's id, order, words and picture address | `backend/public/tellList.ts` not in the diff; `tellList.test.ts` | Yes: not in the diff, 23 tests pass |
| Every day has a picture file | `client/src/dayPictures.test.ts` | Yes: passes |
| The other 31 pictures | The four are the only files changed under `sentenceimages` | Yes |
| The important part shows in every frame: Today, Write big, Write small (84px square), gallery cards | A look at 320, 390, 767 and 1280 wide | Yes: looked at all four widths |
| Pages load as fast, except Days 18 and 21, which may grow by up to 24 and 50 KB | The sizes above | Yes: 58,796 and 59,971 bytes; Days 10 and 12 are 39,435 and 75,705 |
| Screen readers: pictures stay unread extras, since the Tell is in words | `alt=""` untouched | Yes: not in the diff |
| Kind and fit for a 9-year-old: nobody hurt or mocked, not scary (Day 10: calm, nobody else in the room, no shadow or open door), no stray text or logos, no odd hands or faces | Audit B, and the owner looks at the mockup | Yes: Audit B, and the owner picked |

## Tools

| Job | Tool |
|---|---|
| All | Playbook defaults. The mockup shows both ideas for each day in the real pages, then Audit B, then the owner picks |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C1 | Fresh agent, medium | 0 / 3 / 1 | All three wording nits taken. Older: the tablet strip, noted before. |
| B2 | Same agent, the three remade ones | 0 / 7 / 0 | All three fixed. Nits left: 10 A doesn't say night, and the child in 12 B looks younger than 9. The owner was told. |
| B1 | Fresh agent, on the mockup | 3 / 10 / 0 | 10 A (looked sad), 12 A (an odd hand) and 12 B (not loud) made again. The table above now says what each picture shows. Small oddities seen only zoomed in are left. |
| A1 | Fresh agent | 1 / 7 / 1 | All taken: each idea names what must show in the strip; Day 10 B is a new idea; Day 12 A shows shouting; Day 10 is a girl and calm; four wording fixes. Older: the tablet strip crops hard, noted before. |

## The owner's OKs

- Plan: "Make new ones" (Dec 24)
- Mockup: "Build 10B 12B 18B 21A" (Dec 24)
