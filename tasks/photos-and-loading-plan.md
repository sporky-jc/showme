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
- **PR B** (merged, sporky-jc/showme#496): each photo saved again, smaller,
  same names and types, JPEG quality 50 (the old files were 50 too).
  - Only shrink, never enlarge; keep the old file if the new one isn't
    smaller.
  - Wide photos (Welcome and About): at most 1480px wide.
  - Phone copies: at most 840px wide, **in their own shape**. A first try cut
    them square; Audit C showed a zoomed-in phone can have a box taller than
    wide, where a square copy cuts off the sides.
  - Tell photos: at most 1000px wide but at least 540px high (Today's box is
    270px high on a Chromebook).
  - Welcome and About 1.77 MB to 0.62 MB; Tell photos 3.59 MB to 1.75 MB.
- **PR C** (merged, sporky-jc/showme#497): the Gallery's early start also
  asks for `/features`; `fetchFeatures` uses it once (a shared `earlyOrAsk`
  in `api/index.ts`). Gallery jump (CLS) 0.138 to 0.033 on a phone, 0.077 to
  0.042 on a laptop; what's left is the Loading cover's own shift, older.
- **PR D** (`client/src/earlyStart.ts`, `client/vite.config.ts`,
  `client/src/api/index.ts`, `client/src/actions/usersentences.ts`,
  `client/src/index.tsx`, `client/src/pages/Today.tsx`, tests):
  - index.html's early script moves to `earlyStart.ts` so it can be tested,
    and gets `studentRequests`: on `/`, `/write`, `/mysentences` and
    `/mypage`, when this browser remembers a login with an id whose role
    isn't a grown-up's, it starts `/MyPage` and notes whose login it was
    (`window.earlyRequestsFor`). Teachers get no speedup.
  - `getUserSentences` asks through `fetchOwnSentencesAtStart`, which uses
    the early answer once and only for that same student; one for anyone
    else is thrown away. The reload after a save never uses it.
  - An unused early answer is thrown away when its student signs out
    (`forgetOwnSentencesOnSignOut`).
  - If it failed (an old login), the usual request runs and signs out as
    before.
  - The script's list writes `<` as `\u003c`.
  - Today's photo gets `fetchPriority="high"`.
  - What this keeps apart: students who sign in one after the other on the
    same page. A remembered login that differs from the cookie's behaves as
    it did before (the server answers for the cookie).
  - Speed (phone, CPU 4x, slow 4G): `/MyPage` starts at 0.2s, not 1.8s.
    Today's photo shows 0.15s sooner with a 300 ms API and 0.75s sooner with
    a 1s API (4.6s to 3.9s).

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
| 3 | Audit C, PR B (medium) | 1 / 3 / 2 | **Important, fixed:** phone copies keep their own shape (square cut changed the crop when zoomed in). <br>**Nits:** quality text fixed (50); the one very wide Tell photo keeps 540 rows; a gray photo is saved gray (no change). <br>**Older (left):** `messy.jpg` and two phone copies are under 2x on some boxes, as before. |
| 4 | Audit C, PR C (medium) | 0 / 2 / 0 | **Nit taken in PR D:** tests on the index.html script. <br>**Nit left:** an old backend's non-JSON answer is asked twice (same result). |
| 5 | Audit C, PR D (high) | 0 / 6 / 3 | **Nits taken:** drop on sign-out; 401 test retitled; tests for the visitors-only photo; test cleanup of added links. <br>**Nits left:** a Today test that guards a later change rather than this one; Vite's extension warning (as for other imports). <br>**Older (left):** a remembered login that differs from the cookie; a late answer after a quick change of student; `/write/<id>` gets no early start. |
| 6 | Security, PR D (`security-auditor`) | 0 / 3 / 2 | **Nits taken:** drop on sign-out; comments claim only the same-page case; `<` escaped in the script. <br>**Older (for the owner):** signed-in API answers send no `Cache-Control: private, no-store`; no Content Security Policy yet (a later one needs a per-build hash for this script). |
| 7 | QA Wolf, PR D (42 flows) | 1 flow failed 3 times | "Today ... shows their latest sentences" makes the first load fail and expects Try again. It saw sentences instead. Two causes: (1) the drop-on-sign-out fired on every fresh page, before the remembered login was back, so the early answer was always thrown away and the page asked twice (the speed gain never reached the page); (2) a failed early answer was quietly asked again. **Fixed:** drop only on a real sign-out; the early answer goes through axios, so a failure is reported and handled as usual (Try again, sign-out on 401), and only no answer at all is asked again. Owner: "Fix the code". |
| 8 | Audit C, fix round (high) + Security | 0 / 4 / 0 and 0 / 2 / 1 | **Nits taken:** axios's own error-code rule; `getAdapter` given the config; comment; a test that an early 401 signs out through the real interceptors. **Older taken (more likely now):** a list that arrives after another student signed in on the page is dropped. **Left:** a non-JSON 200 is no longer asked again (same as asking); `Cache-Control` (already for the owner). Note: `/features` after a 5xx is now all off for the visit, as without an early request. |

## The owner's OKs

- Plan: Dec 16, 2026, in chat ("Plan OK")
