# Plan: photos and loading

Copy of `tasks/plan-template.md` (see `.claude/playbook.md`). The next session
reads it first.

## Size

Four small pull requests, one problem each, all in the client.

- PR A, B and C: Normal. No backend, no workflow, no student data, no new
  screen.
- PR D: Big, because it fetches a kid's own sentences in a new way (the
  playbook counts student data as Big). It gets Audit C at high and the
  `security-auditor` agent. Its paths aren't on CLAUDE.md's scan list, so no
  Claude Security scan.

## Goal

Pages show their first photo and their content sooner, and the Gallery stops
jumping, with nothing a kid sees looking different.

- A. On a phone, the Welcome page downloads only the phone photos.
- B. The Welcome, About and Tell photos are no bigger than their biggest box
  needs (about twice the box, for sharp screens).
- C. The Gallery's cards don't move down once they are on the screen.
- D. Today and Write ask for the kid's own sentences as soon as the page
  starts, and Today's photo is fetched first.

How we'll know it worked after merge:
- The same speed check before and after each PR: the built app with `vite
  preview`, Playwright Chromium, CPU slowed 4x, slow 4G, the API answered by
  a stand-in, and an empty cache.
- It measures bytes downloaded, when the biggest photo shows (LCP) and how
  much the page jumps (CLS), at a phone size and a Chromebook size.
- Then a look at staging on a phone and a laptop.
- PR C's jump only happens where the `senseHighlights` flag is on (staging;
  it is off in production), so C is checked on staging.

## What changes

- **PR A** (`client/src/pages/Welcome.tsx`, its test):
  - Found while building: the wipe was not the cause. When the slideshow
    turns, the page put a new photo in the same `<picture>` and took the old
    `<img>` out on its own. An `<img>` taken out of its `<picture>` downloads
    its own wide `src`, even on a phone. Seen in Chromium at 360x740: during
    the slideshow it downloaded `winter.jpg` and `summer.jpg`.
  - The fix: the key moves from the `<img>` to the `<picture>`
    (`photo-<key>`, since the wipe beside it has the bare key). The old
    photo now leaves inside its `<picture>`.
  - After the fix: a 30-second slideshow on a phone downloads only the four
    phone photos, and there is still one photo in the box.
- **PR B** (`client/public/images/*`, `client/public/sentenceimages/*`, no
  code): each photo is saved again, smaller. The same file names and types
  mean no code changes. JPEG quality about 80.
  - **Only shrink, never enlarge** (`-resize 'Wx>'`). If a new file isn't
    smaller than the old one, keep the old one. Some sources are already
    small.
  - Welcome and About wide photos: at most 1480px wide. The widest box is
    about 740px, on a tablet from 576 to 991px wide, where the page is one
    column.
  - Phone copies: the middle of the photo, cut **square** and about 840px.
    - Phone copies are only used up to 480px wide.
    - Every phone box is wider than it is tall: Welcome is 160px tall and
      About 190px. The narrowest is About at 280px wide, about 1.03 to 1.
    - So with `object-fit: cover`, a square copy shows exactly the part
      shown today.
  - Tell photos: at most 1000px wide. The Today photo is about 670px wide on
    an iPad mini. That is a bit under 2x on tablets, which is fine to the eye
    and still saves about two thirds. Elsewhere it is 340px or less.
  - Photos are kept for a day (`netlify.toml`), so some browsers will show
    the old, bigger files for up to a day. They look the same.
- **PR C** (`client/vite.config.ts`, `client/src/api/index.ts`,
  `client/src/actions/features.ts`, tests):
  - The Gallery's early start in index.html also asks for `/features`, which
    is public and the same for everyone.
  - `getFeatures` uses that answer when there is one, as the Gallery's
    sentences do now. If it failed, it asks again the usual way.
  - `FEATURES_ANSWERED` is still sent either way.
  - If the speed check shows the cards still move, the fallback is to hold
    the cards until features have answered, a one-line change in
    `Collection.tsx`.
- **PR D** (`client/vite.config.ts`, `client/src/api/index.ts` or
  `client/src/actions/usersentences.ts`, `client/src/pages/Today.tsx`,
  tests):
  - index.html starts asking for `/MyPage` on `/`, `/write` and
    `/mysentences` (and the old addresses). This needs a new
    "signed-in only" setting next to `visitorsOnly`.
  - It only does so when this browser remembers a login whose role isn't a
    grown-up's.
    - The script can't know the `classCodes` flag, so it skips every
      grown-up.
    - Teachers, who also see Today, get no speedup. That's harmless.
  - `getUserSentences` (not `api.fetchUserSentences`) uses that answer once,
    on its first load only. The reload after a save never uses it.
  - If the early answer failed (for example an old login), it asks again the
    usual way. An expired login still logs out once, through the usual
    request.
  - An unused early answer is dropped on log out and when the signed-in kid
    changes, so one kid's sentences never reach the next kid on the same
    page.
  - Today's photo gets `fetchPriority="high"`.
  - The login cookie goes with the early request just as it does now.
    Nothing new is stored or sent.
  - Frame uses the same loading (`useStudentData`), so it gets the speedup on
    those addresses too. It is checked as well.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| What the Welcome photos and the wipe look like | Screenshots before and after at 280, 320, 375 and 430 (phone), 810 (tablet) and 1280 | |
| The part of each photo shown in its box, Welcome and About | Same screenshots, side by side | |
| One photo in the box after each turn; the old one leaves in its own `<picture>` | New Welcome test (fails without the fix) | A |
| The Tell photos on Today, Write, Frame and the Gallery (with its hover zoom) look the same | Screenshots before and after, phone, 768 and 1280 | |
| The wipe and every animation stop under reduced motion | Existing tests, plus a look with reduced motion on | |
| Photo alt text (the wipe's copy stays `alt=""` and hidden) | Existing Welcome tests | |
| Visitors and grown-ups never start an early `/MyPage` | New tests on the index.html script | |
| A failed early answer never shows a wrong page or an error the usual request wouldn't; an expired login logs out once and lands where it does now | New tests | |
| An early answer is used once, never after a save | New test | |
| Kid A's early answer never shows to kid B after a log out and log in without a reload | New test | |
| `FEATURES_ANSWERED` is sent when the early `/features` fails | New test | |
| Gallery cards, filters and features behave as they do today | Existing Collection tests, plus a look on staging | |
| Names QA Wolf flows use (headings, "Start showing", sense buttons, labels) | No text changes; QA Wolf run on each PR | |
| All client tests and checks pass | `npx vitest run`, `npx tsc -b`, `npx eslint .` | |

## Tools (the playbook's table)

| Job | Default |
|---|---|
| Understand an unclear ask | `interview-me` (not needed) |
| Plan | `planning-and-task-breakdown`, written to this file |
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Mockup | Not needed: no new screen |
| Audit B, and a built screen | `accessibility-auditor` agent (not needed: no screen changes) |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review` by a fresh agent: medium for A, B and C, high for D |
| Security | PR D: the `security-auditor` agent. No CLAUDE.md scan paths. |
| Check a screen | the `run` skill and screenshots; the speed check above; QA Wolf outside quiet hours |
| Explain | an artifact page, if asked |

Photos are saved again with ImageMagick `convert`, and the commands go in
PR B. Screenshots for the owner use deviceScaleFactor 2; my own checks use 1.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A | 5 / 4 / 1 | **Important, all taken:** <br>- Phone copies are cut square, not wide. <br>- About added. <br>- Widths worked out for tablets (1480 and 1000). <br>- Only shrink, never enlarge. <br>- PR D sized Big. <br>**Nits taken:** <br>- The wipe reads `matchMedia` when it is drawn. <br>- The early answer is used only in `getUserSentences` and dropped on log out or a kid change. <br>- `FEATURES_ANSWERED` test. <br>- Cache note. <br>- The flag note for C. <br>- The playbook table. <br>- More sizes in Must-not-change. <br>**Older (left):** Welcome's photo picker and prefetch decide phone or wide once, so turning the phone can fetch the other set. That already happens today. |
| 2 | Audit C, PR A (medium) | 0 / 3 / 1 | **Nits taken:** <br>- A comment on why the test has one `<picture>`. <br>- A comment on why the key starts with `photo-`. <br>**Nit left:** jsdom can't show the download itself, so the Chromium check goes in the PR. <br>**Older:** the same as Audit A's. |

## The owner's OKs

- Plan: Dec 16, 2026, in chat ("Plan OK")
