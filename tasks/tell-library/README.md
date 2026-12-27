# The Tell library

Not in the app yet. `tells.json` has 150 Tells: the 35 in the app and 115 new
ones. The owner approved the new words and pictures in December 2026. Its
`picture` is the first idea, not always what was drawn: look at the picture
before writing any `alt` text.

- `pictures/`: one for each new Tell, named with its id. `t-long-line` waits for
  the owner's OK.
- `pictures.json`: how each was made (the seed and the words given to the tool),
  and `keep`: the part to keep in view when a box crops it, percent from the
  left, then from the top (as in `client/src/dayPictures/focus.json`). `edited`
  names a change made by hand afterward.

The tool is FLUX.2 klein 4B (Apache 2.0), or SDXL base 1.0 with SDXL-Lightning
(OpenRAIL++) where `tool` says so, run on our own machine. None of the people
are real. Separate reviewers looked at each one at full size.

When a Tell goes into the app, save its picture as a JPG, 1000 x 667, quality 62
or better, in `client/public/sentenceimages/`, then follow
`tasks/day-pictures/README.md`.
