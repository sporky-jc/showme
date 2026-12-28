# Plan: a library of about 150 Tell sentences

It does the content half of `tasks/todo.md`, Task 9 (new paths), and follows
`tasks/own-day-pictures-plan.md` for the pictures.

## Size

Normal for now: words and pictures in `tasks/`, which no kid sees. Putting
them in the app is a later pull request with its own check.

## Goal

A library of Tells for grades 4 to 7, in three levels (beginner, intermediate,
advanced), that covers every technique and the owner's four topics, each with
its own picture. The quiz that picks a level comes later.

How we'll know it worked: the owner has read every sentence and picture and
marked each one keep, change or drop.

## What changes

- `tasks/tell-library/tells.json`: all 150, the 35 already in the app and 115
  new. Each has an id, a level, a technique, a topic, its words and what its
  picture shows. `alsoIn` names a second level that shares it.
- `tasks/tell-library/pictures/`: a picture for each new one.
- Two review pages for the owner: the sentences, and the old pictures' new
  ideas.

| | Beginner | Intermediate | Advanced | All |
|---|---|---|---|---|
| Senses | 32 | 18 | 10 | 60 |
| Simile | 9 | 6 | 4 | 19 |
| Sound words | 9 | 5 | 2 | 16 |
| Alliteration | | 7 | 4 | 11 |
| Hyperbole | | 7 | 5 | 12 |
| Personification | | 7 | 5 | 12 |
| Metaphor | | | 11 | 11 |
| Allusion | | | 9 | 9 |
| **All** | 50 | 50 | 50 | 150 |
| With shared ones | 50 | 60 | 60 | |

What makes a level:
- **Beginner** (about grade 4): one thing you can see, in a short sentence.
- **Intermediate** (about grades 5 and 6): a person, a moment or a reason.
- **Advanced** (about grade 7): a feeling under the surface, a change, or an
  idea with no one right picture.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The 35 Tells in the app: id, order, words, picture address | `backend/public/tellList.ts` not in the diff | |
| Nothing reaches students yet | Only `tasks/` in the diff | |
| New ids never name a place, and none repeats | A check in the script that writes the list | |
| Plain telling: a new Tell never already uses its technique, or sets off Scribbles' worry, unkind or name checks | Each Tell run through `rules.ts` and `techniques.ts` | Yes: none of the 150 is flagged for worry, unkind words or names, or for its own technique. (The first run missed one, because its output was cut off. The check now proves it can catch a known bad one.) |
| Kind and fit for grades 4 to 7; no real person, brand or character | A fresh auditor, then the owner | |
| American spelling, short plain words | The same | |

## Not in this change

- The quiz, the paths and showing any of this to students (Tasks 7, 8 and 10).
- `(Use a Simile)` in the stored words: added when they go in the app.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 18 / 10 / 2 | **Important, all fixed:** 6 Tells already used their technique or set off the worry check; 5 sat too close to a refresher's example; 4 could draw out a worrying answer; 2 didn't suit their technique; beginner had too few Feelings (now 6). **Nits:** all taken but one: a few crowd scenes repeat, so spread them out when the paths are made. **Older:** two topic labels fixed. Full names of characters ("a real Sherlock Holmes") can be held as a personal detail, which matters for allusions: its own task, before these go live. |
| A2 | Same agent, fixes only | 0 / 1 / 0 | All fixed, nothing broken. The nit, taken: the line above now says what was checked. |

## The owner's OKs

- Asked for, with answers on size, technique mix, topics and pictures: Dec 25,
  in chat
- "work autonomously ... have them ready for review tomorrow": Dec 25, in chat
- Words:
- Pictures:

## Where this stands (Dec 26)

- Review page for the owner: "Tell sentence library", private, <https://claude.ai/artifact/Muo9n4YDwWL2P2t53ANGm7>. Picks are saved on the page, in its `picks` collection, one per item.
- The pictures on it are in `tasks/tell-library/pictures/`. Every prompt and seed is in `tasks/tell-library/prompts.json`; the highest number of a name is the one used, except d24B, d33A, t-strong-robot and t-far-from-home (2) and t-many-questions (1).
- Some ideas were simplified while drawing, because the tool can't draw busy scenes. The page's captions say what each picture really shows.
- Next: the owner's picks. Nothing goes into the app before that.

## The owner's read (Dec 26)

- 8 sentences marked "change" got new words (`before` in `tells.json` keeps
  the old ones). All pass `rules.ts` and `techniques.ts`.
- New ask: two pictures for each sentence, with a recommendation, and a double
  check of every picture, the kept ones too.
- The tool changed: FLUX.2 klein 4B (Apache 2.0, free, run here with
  `draw.py`), because the first one drew poor hands, bikes and action. Its
  prompts are in `prompts-2.json`.

## Two pictures each (Dec 27)

- All 115 new sentences have an A and a B from the new drawing tool. Each one was looked at by eye; weak ones were redrawn.
- `prompts-2.json` has every prompt and seed (`{name: [seed, prompt]}`), `shown.json` says which one is shown as A or B, `recommended.txt` has the recommended pick and why, `looks-off.txt` lists the first pictures the owner kept that look wrong.
- The owner picks on the "Tell sentence library" page. Picks are saved as `picks/p2-<sentence id>`: `A`, `B`, `first` or `again`. A skipped sentence gets the recommended one.
- Days 13 and 24 have new ideas on "New picture ideas" (`picks/13s`, `picks/24s`; files `d13s*`, `d24s*`). Day 13 needs its crop set by hand: the tablet strip cuts off his head.

## The owner's picks and the separate review (Dec 27)

- Picks are in `owner-picks.txt`. Day 13 is `d13sA`; Day 24 is "again: check legs".
- The owner asked for a separate reviewer for every picture (extra or missing arms, legs and fingers; scenes that make no sense), and for every picture to look right on phone, tablet, laptop and wide screen, then to see them all again.
- Round 1: six fresh reviewers, 265 pictures at full size: 82 pass, 81 minor, 102 fail (`review-1.jsonl`). They failed all the pictures the owner had flagged. 32 of the owner's picks failed, and 10 day or Welcome pictures. Those are drawn again with simpler scenes (`prompts-3.txt`), then checked by new reviewers.
- Device check: Today's tablet strip (695 x 132) cuts off heads. Plan: make the strip taller on tablets, and give each picture a focus spot (`object-position`), so the main thing always shows. This goes in the first day-picture pull request.

### Results (Dec 27)

- `final.json` names the chosen picture (`a`), the second choice (`b`) and the owner's old pick (`was`) for all 146: 115 new sentences, 27 days, 4 Welcome photos. Full-size copies are in `pictures-3/`. All prompts and seeds: `prompts-all.json`.
- 99 of the owner's picks passed or have only a small flaw; 47 changed. Every new one was checked by a reviewer that had not seen the earlier results (`review-2.jsonl`, `review-3.jsonl`).
- **Not passed:** "The marching band came down our street" (more than 20 tries). The one on the page has no instruments.
- **Devices:** a separate check of the crops (`review-devices.jsonl`). `focus.txt` holds the point (x y, 0 to 100) to keep in view. Today's strip is too thin for many pictures (it shows only 40% to 57% of the height). Make it 2:1 on phones and tablets (343 x 172, 695 x 348); change `SIZES` and the CSS together. Still cut off there: the ball in "The soccer game was close."
- Changed by hand: `lost-forest-B` made brighter; `day32B` and `new-puppy-A` cropped to lose a fake signature.
- Waiting: the owner's answers on the review page (picks are saved as `p3-<id>`: `good`, `second`, `again`).

### The owner's answers (Dec 27)

All 146 are "good" (the first choice), the marching band included, except **long-line**: "again - Should be actually a line like the before picture" (`long-line-A`). It is being drawn again.

## Saved (Dec 27)

- 115 approved pictures, how each was made and where its main part is:
  `tasks/tell-library/README.md`.
- `long-line`: redrawn as one clear line. A separate reviewer found no wrong
  arms or legs. The owner approved it on Dec 27.
