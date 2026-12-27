# How the new day pictures were made

Made for Show ME in December 2026 with an open AI picture model, run on our
own machine: SDXL base 1.0 with SDXL-Lightning (8 steps), both under the
OpenRAIL++ license, and the `sdxl-vae-fp16-fix` decoder (MIT). No person's
photo and no character's name or picture went in.

Each was cropped and saved at 1000 x 667, no heavier than the file it
replaced. Days 18 and 21 are the exception: up to 60 KB, because rain and
lumpy food have fine detail that smudges in smaller files.

The other 27 (December 27, 2026) have their own table below. "SDXL" is the
tool above. "FLUX" is FLUX.2 klein 4B (Apache 2.0), also run on our own machine.
None of the people in them are real. Separate reviewers looked at each one at
full size for extra arms, legs and fingers. They are 1000 x 667 at JPG quality 62
or better: about 90 KB at most, or up to 125 KB for the busy ones. Day 27 is the
owner's own dog.

A box often crops a picture. If its main part isn't in the middle, say where it
is in `client/src/dayPictures/focus.json`: percent from the left, then from the
top.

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

## The other 27

| Day | Picture | How |
|---|---|---|
| 1 | A girl in a red hat and scarf | SDXL, seed 1: "photograph of a ten year old white girl in a thick red scarf and wool hat, breath making a white cloud in freezing air, snow behind, realistic, natural detail" |
| 2 | Dry, cracked ground | SDXL, seed 1: "photograph of dry cracked earth field stretching to the horizon under a huge blazing sun, heat haze, realistic, natural detail" |
| 3 | A bedroom full of mess | SDXL, seed 1: "photograph of a very messy kid's bedroom floor covered with clothes, toys and balls, sunlight, unmade bed, realistic, natural detail" |
| 4 | A tidy white bedroom | FLUX, seed 37: "A very neat child's bedroom with a made bed, a tidy white shelf with a few books and one teddy bear, a clean rug, sunny window." |
| 5 | A grand house at dusk | SDXL, seed 1: "photograph of the long front of an enormous mansion with rows and rows of glowing windows at dusk, wide view, realistic, natural detail" |
| 6 | A small house under a giant tree | SDXL, seed 1: "photograph of a tiny cottage under one enormous oak tree in a green field, realistic, natural detail" |
| 7 | A birthday cake and balloons | SDXL, seed 1: "photograph of birthday party table with a cake with lit candles, balloons and colorful confetti falling, bright, realistic, natural detail" |
| 8 | A bored boy by a classroom window | FLUX, seed 38: "A bored boy at a desk staring out of a classroom window, chin resting on one fist, an open notebook in front of him." |
| 9 | A boy asleep on a sofa | SDXL, seed 1: "photograph of a ten year old boy asleep on a living room couch still wearing his school backpack, mouth slightly open, soft evening light, realistic, natural detail" |
| 11 | A treasure chest and a crown | FLUX, seed 38: "An open wooden treasure chest full of gold coins, jewels and a gold crown on top, a stone castle room with a red carpet." |
| 13 | A man running along a platform | FLUX, seed 7: "A man in a gray suit running hard toward the camera along the middle of a wide station platform, tie flying, suitcase in one hand. Beside the platform a train pulls away, blurred with speed." |
| 14 | A life ring in a pool | SDXL, seed 1: "photograph of a red and white life ring floating on a rippling blue swimming pool, sunlight, nobody in the water, realistic, natural detail" |
| 17 | A silver car speeding | SDXL, seed 4: "photograph of a sleek futuristic plain silver sports car with no badge speeding along a desert highway, huge trail of dust behind it, side view, motion blur, realistic, natural detail" |
| 20 | A stack of pancakes | SDXL, seed 1: "photograph of a tall stack of pancakes with syrup running down and berries on top, close up, realistic, natural detail" |
| 22 | Lamps on a foggy pier | SDXL, seed 73: "photograph of a wooden pier with a railing and old street lamps disappearing into thick white fog, empty, calm lake, realistic, natural detail" |
| 23 | A field of tulips | SDXL, seed 1: "photograph of a garden bed full of flowers of every color, tulips and daisies, sunny day, realistic, natural detail" |
| 24 | A man holding his knee by his bike | FLUX, seed 200: "Full body side view of a man in long dark pants and sneakers sitting on a path covered with autumn leaves, one leg stretched out straight, the other knee bent, both hands on the bent knee, wincing. His bicycle lies on the leaves behind him." |
| 25 | Two lights in dark woods | SDXL, seed 1: "photograph of a flashlight beam shining along a park path at night, dark trees, realistic, natural detail" |
| 26 | A girl at a hard test | SDXL, seed 1: "photograph of a ten year old Latina girl at a school desk tapping a pencil on her lips, eyes looking up, thinking hard, classroom, realistic, natural detail" |
| 28 | A car in a flooded street | SDXL, seed 77: "photograph of a flooded village street, brown water up to the windows of stone houses, a car half under water, gray sky, nobody around, seen from above, realistic, natural detail" |
| 29 | Fireworks over a lake | SDXL, seed 1: "photograph of families sitting on blankets seen from behind watching colorful fireworks over a lake at night, realistic, natural detail" |
| 30 | A guitar on an armchair | FLUX, seed 37: "An acoustic guitar leaning on a cozy armchair next to a sunny window, no other objects." |
| 31 | An explorer running in a temple | FLUX, seed 37: "An explorer in a brown hat jumping over a pit in an ancient stone temple hallway, full body, side view, dust and light." |
| 32 | A pot of soup | SDXL, seed 1: "photograph of a pot of soup on a stove with thick steam curling up, warm kitchen, close up, realistic, natural detail" The bottom was cropped to lose a made-up signature. |
| 33 | Poppies in a field | SDXL, seed 16: "photograph of long stemmed red poppies all leaning sharply to the right in a strong gale, motion blur of petals, grass flattened by wind, gray sky, realistic, natural detail" |
| 34 | A boy with his head on his arms | FLUX, seed 213: "A boy sitting on the front steps of a house with his face buried in his folded arms on his knees, a crumpled paper beside him, a bike helmet on the step." |
| 35 | A woman and a tiny mouse | FLUX, seed 284: "A tiny brown mouse standing on a wooden kitchen counter in front, and right behind the counter a scared woman leaning back with wide eyes, her face level with the mouse, wide shot." |

## Welcome's four

In `client/public/images/`. Welcome and About show them in wide strips, so each
is cropped to one, with its main part in the middle. The `-phone` copy is the
same picture, 840 wide.

After the owner picked them, the big tree in the snow was lightened by a
script, so that every tree wears a white coat, as the sentence says. Then each
was cropped, enlarged to 1536 wide (messy is saved at 1400) and gone over once by SDXL at low strength
(seed 5, strength 0.26), which sharpens the detail and keeps the picture.

| File | Picture | How |
|---|---|---|
| winter | A hiker on a snowy hill | SDXL, seed 2: "photograph of a tiny lone hiker walking across a wide open white snowy hill dotted with trees covered in thick white frost, a line of footprints trailing behind, overcast sky, seen from far away, realistic, natural detail" |
| summer | Sand dunes under a bright sun | SDXL, seed 3: "photograph of large golden sand dunes under a huge cloudless deep blue sky, the sky fills half of the picture, blazing sun light, realistic, natural detail" |
| messy | An unmade bed, its blanket on the floor | FLUX, seed 75: "A messy kid's bedroom seen from the door, an unmade bed with the blanket sliding to the floor, clothes, toys and papers everywhere." |
| clean | A neatly made bed | FLUX, seed 74: "A very clean bright bedroom with a perfectly made bed, smooth blue blanket, four white pillows in a neat row, empty bedside table, big window." |
