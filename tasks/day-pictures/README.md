# How the new day pictures were made

Made for Show ME in December 2026 with an open AI picture model, run on our
own machine: SDXL base 1.0 with SDXL-Lightning (8 steps), both under the
OpenRAIL++ license, and the `sdxl-vae-fp16-fix` decoder (MIT). No person's
photo and no character's name or picture went in.

Each was cropped and saved at 1000 x 667, no heavier than the file it
replaced. Days 18 and 21 are the exception: up to 60 KB, because rain and
lumpy food have fine detail that smudges in smaller files.

After changing a picture, make its smaller copies again: from `client/`, run
`python3 scripts/day-pictures.py`.

| Day | Picture | How |
|---|---|---|
| 10 | An alarm clock, a kid awake in bed behind it | Straight from the model (seed 2): "photograph of a round analog alarm clock on a nightstand in sharp focus, behind it a little girl lying in bed with her head on a pillow, eyes open, looking at the clock, dark blue night bedroom, warm lamp glow, realistic". The girl is not a real person. |
| 12 | A kid shouting into a red megaphone | Straight from the model (seed 8): "photograph of a red megaphone held by a laughing child shouting into it in a classroom, blurred children with arms up behind, paper airplanes in the air, bright daylight, funny, realistic". The children are not real people. |
| 15 | A giant footprint in a city road | A street from above, made by the model (seed 1). The footprint and cracks were painted in by a script, then the model blended them (seed 31, strength 0.27): "aerial drone photograph of a city road at golden hour, one gigantic three-toed dinosaur footprint stamped deep into the asphalt, sharp broken edges, cracked road, rubble, crisp detail, realistic" |
| 16 | Lightning over a meadow | Straight from the model (seed 2): "bright sunny green meadow with yellow wildflowers under a clear golden blue sky, one single huge bright yellow lightning bolt striking the ground in the center, bright daylight, cheerful, realistic landscape photo" |
| 18 | Yellow rain boots on a wet road | Straight from the model (seed 1): "photograph of a child's yellow rain boots splashing in a big puddle, water drops flying, heavy rain falling, gray wet street, realistic, close up" |
| 19 | A boy behind his popcorn | From the model (seed 1), with the popcorn raised over his mouth by a script, then blended twice (seed 11, strength 0.35; seed 31, strength 0.4). First words: "photograph of a boy about ten years old in a dark movie theater, peeking over the top of a big red and white striped popcorn tub, wide surprised eyes, face lit by soft blue light from the screen, realistic, cinematic, friendly family film mood". The boy is not a real person. |
| 21 | A lunch tray of green, lumpy food | Straight from the model (seed 2): "close-up photograph of a gray plastic school lunch tray with a watery blob of gray lumpy porridge, wilted brown lettuce, a soggy pale sandwich with green slime dripping out, gross, dull cafeteria light, realistic". It came out greener than asked. |
