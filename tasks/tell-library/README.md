# The Tell library

All 150 are in the app (`backend/public/tellList.ts`), in the order of
`order.json`. `t-small-player` was first "My little sister won the arm wrestling
match.", but Scribbles' rules hold the answer most kids would give ("My sister
beat my dad") as a worry, so the owner picked new words.

`tells.json` has the 35 from before and 115 newer ones. The owner approved the
new words and pictures in December 2026. Its `picture` is the first idea, not
always what was drawn: look at the picture before writing any `alt` text.

- `pictures.json`: how each was made (the seed and the words given to the tool),
  and `keep`: the part to keep in view when a box crops it, percent from the
  left, then from the top (as in `client/src/dayPictures/focus.json`). `edited`
  names a change made by hand afterward.

The pictures are in `client/public/sentenceimages/`, named with their Tell's id.

The tool is FLUX.2 klein 4B (Apache 2.0), or SDXL base 1.0 with SDXL-Lightning
(OpenRAIL++) where `tool` says so, run on our own machine. None of the people
are real. Separate reviewers looked at each one at full size.

To add another, save its picture as a JPG, 1000 x 667, quality 62
or better, in `client/public/sentenceimages/`, then follow
`tasks/day-pictures/README.md`.
