# Plan: day pictures load faster

Done and merged (#615). The work now on this branch is in
`tasks/own-day-pictures-plan.md`.

It follows `tasks/photos-and-loading-plan.md`, which made the photos smaller
once. This one gives each screen a copy of the right size.

## Size

Normal, because it changes which picture file kids' browsers download on
Today, Write, the Gallery and Pick a frame. No backend, workflow, student
data, words, buttons or headings change.

## Goal

Each screen downloads a day picture about as big as the box it shows in, and
a changed picture shows right after a deploy. Nothing looks different.

Today every screen gets the same file, about 1000px wide (51 KB on average).
A phone's Gallery card shows it in an 84px square.

| Gallery, 12 different days | Today | After (worked out; measured below) |
|---|---|---|
| Phone (2x), and a laptop with an ordinary screen | 595 KB | about 181 KB |
| Phone (3x) | 595 KB | about 205 KB |
| Laptop with a sharp screen | 595 KB | about 446 KB |

How we'll know it worked after merge: on staging, the Gallery at 390 (3x) and
1280 (1x) downloads the 480px copies (at 3x, Days 7 and 13 take the 840px one,
because they are very wide), each answering `image/webp` with a
one-year `Cache-Control`. (An address that isn't there answers with the home
page and "200", so "it loads" proves nothing.) Then a look at the four pages.

## What changes

- **`client/src/dayPictures/`** (new): for each day, a 480px and an
  840px copy (WebP, quality 75), named with the original's fingerprint. Never enlarged, and a copy that isn't
  smaller than its original is left out (Day 27's 840). They are imported, so
  the build puts a fingerprint in each name and they land in `/assets/`, which
  browsers already keep for a year (`netlify.toml`).
- **The biggest choice stays the original**, at its own address with
  `?v=<fingerprint>` on the end. A new picture gets a new address, so nobody
  sees the old one, and no exact copy is added. Browsers keep it for a day,
  as now. Its address holds spaces, so it is encoded (`encodeURI`): a space
  would end the address in a `srcSet`.
- **`client/src/dayPictures/sources.json`** (new): for each day, the
  original's address, fingerprint, width and height. Written by the script.
- **`client/scripts/day-pictures.py`** (new): makes all of the above from the
  originals. Run by hand when a picture changes, like `scribbles-stills.mjs`.
  It needs Python with Pillow, so nothing is added to `package.json`.
- **`client/src/dayPictures.ts`** (new): `dayPicture(tell, place)` gives the
  `src`, `srcSet` and `sizes` for a Tell. It looks up by the Tell's **id and
  its image address**. A Tell it doesn't know (a new one from the server, an
  old saved list with no ids) gets the server's address alone, as now.
- **`Cards.tsx`, `Today.tsx`, `Write.tsx`**: use it. The `<img>` elements,
  classes, `alt=""`, `loading` and `fetchPriority` stay.

### The sizes to tell the browser

Boxes measured in the built app at 320 to 1920 wide. The frames crop
(`object-fit: cover`), so a wide picture is drawn wider than its box: the
width needed is the bigger of the box's width and its height times the
picture's shape `a` (width / height).

| Place | Screen | Box | `sizes` |
|---|---|---|---|
| Gallery, Pick a frame | up to 575.98px | 84 x 84 | max(84, 84a) px |
| | up to 899.98px | Gallery up to 385 x 160, Pick a frame 348 x 160 | max(43vw, 348px, 160a px) |
| | wider | Gallery up to 337 x 160, Pick a frame 348 x 160 | max(348, 160a) px |
| Today | up to 767.98px | 91% wide x 132 | max(91vw, 132a px) |
| | wider | 340 x 270 (Write's is 360 wide) | max(360, 270a) px |
| Write (both pictures) | all | 84 x 84, or 360 x 225 from 900px | the same as Today |

- Today leads to Write. With the same `srcSet` and `sizes`, both pages pick
  the same file, so Write's picture is already there, as it is now. It also
  keeps Write's two `<img>`s (one hidden at each width, and browsers download
  hidden ones too) at one download.
- 480 covers an 84px square on a 3x phone (378px for a 3:2 picture) and
  Today on a Chromebook (405px). 840 covers Today on a sharp laptop (810px).

### Other ways looked at

- **Netlify's Image CDN** makes the sizes itself, with no script or copies.
  Not chosen: it doesn't run under `npm start`, and what it costs on our plan
  isn't known.
- **Redis**: these files come from Netlify's CDN and never touch our server,
  so it would add a stop.

## Not in this change

- The originals and their addresses in `backend/public/tellList.ts`. They
  stay: open pages, saved Tell lists and unknown Tells still use them.
- Welcome and About photos: they already have phone copies.
- New pictures, and AI pictures of students' sentences: later plans.
- Production, which changes only at the owner's next promote. It still has
  the older day pictures, 3.5 MB in all against 1.8 MB on staging.

## Known, left

- A picture seen on Today may download once more in the Gallery, as the small
  copy (about 16 KB). The Gallery as a whole still saves far more.
- Today and Write on a 3x phone still take the original, the same bytes as
  now: the box needs over 1000px there.
- The repo grows by about 1.7 MB, for the copies.
- A page left open across a deploy that changed a picture may ask for the old
  name and show the sky color until a reload. The page's code files already
  work this way.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| How every picture looks and is cropped, in every frame | Screenshots before and after at 320, 390, 600, 767, 768, 900 and 1280, at 1x to 3x; all 35 in the Gallery side by side | Yes: same boxes at 9 screen sizes; all 69 copies compared with their originals by script, and the most changed ones by eye |
| No picture is blurry: the file is at least as wide as the box needs, up to 1000px | A browser check of each `currentSrc` against the table, with Days 13 (very wide) and 32 (tall), and Pick a frame at 600 wide, 1.5x | Yes, at 9 screen sizes (the first run found Pick a frame 7px short at 1.4x: its wide row is now 348) |
| One download per picture on Today and Write, and none on Write for a picture Today just showed | The same browser check counts requests, on each page alone and on Today, then Write, in one browser | Yes |
| No page downloads more picture bytes than today | The same check, before and after, each page with an empty cache, and Today then Write in one browser | Yes: Gallery 595 KB to 182 (laptop), 206 (3x phone), 446 (sharp laptop) |
| A Tell with no copies, or whose server address changed, still shows the server's picture | New tests | Yes: `dayPictures.test.ts` |
| Copies always match their original | New test: each original's fingerprint and address match `sources.json` and `tellList.ts`, and the files it lists are there. It fails if a picture is swapped and the script isn't run | Yes: `dayPictures.test.ts` |
| No picture is packed inside the code (Vite does that to files under 4 KB) | Imported with `no-inline`; the build has every picture file, and the main code file grows by under 5 KB zipped | Yes: 69 files, main code file 2.6 KB bigger zipped |
| Every day has its original | `dayPictures.test.ts` as it is | Yes |
| Tells' ids, order, words and addresses | `tellList.ts` not in the diff | Yes |
| Screen readers: pictures stay unread | `alt=""` untouched; existing tests | Yes |
| Today's picture is still fetched first, and Gallery ones only when near | `fetchPriority` and `loading` untouched; existing tests | Yes |
| QA Wolf names | No text changes | Yes |

## Tools

Playbook defaults. No mockup or Audit B: no screen changes.

## Steps

1. The script, the copies and `sources.json`, with their test.
2. `dayPictures.ts`, tests first.
3. The three pages.
4. The browser check, before and after, then Audit C (medium).
5. A pull request into `staging`. `qa-wolf` label only outside quiet hours.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 2 / 4 / 0 | **Important, both fixed:** Write uses Today's sizes, so going from Today to Write downloads nothing new; Pick a frame's 348px box is counted, with a 600px check. **Nits, all taken:** 840 instead of 800, and the 3x phone limit is written down; Days 7 and 13 named in the after-merge check; the address goes in `sources.json`; the exact copies are gone (`?v=` instead), and the other ways are listed. |
| A2 | Same agent, fixes only | 0 / 2 / 0 | All six fixed. Both nits taken: the wide row is 360px, for Write's box; the byte check says which visits it measures. |
| C1 | Fresh code reviewer, medium | 0 / 1 / 0 | Taken: the copies' names hold their original's fingerprint, so a commit that leaves out the new copies fails the test. |

## The owner's OKs

- Asked for: "Plan faster loading" (Dec 25, in chat)
- Plan: "Build it" (Dec 25, in chat)
