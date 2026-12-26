# Plan: the Privacy page speaks of sense highlights only where they are on

## Size

Normal, because what the Privacy page says starts to depend on a flag.

## Goal

Production has no sense highlights (the owner, Dec 26: release without any
sense feature). Its Privacy page must not say that computer models may pick
out sense words in the Gallery. Where `senseHighlights` is on (staging), the
page still says it.

Production shows no Privacy page yet: it comes with family sign-up
(`classCodes`), which is off there. So this matters from the day that is
turned on.

How we'll know it worked after merge: staging's Privacy page, under
"Computer helpers", still has the line; with `classCodes` on and
`senseHighlights` off, the page opens without it.

## What changes

- `client/src/pages/Privacy.tsx`: the paragraph "For sentences already in
  the Gallery, computer models may also pick out the sense words…" moves into
  a small component that shows it only with `useFeature("senseHighlights")`.
  Its words don't change.
- `client/src/pages/Privacy.test.tsx` and its snapshot: the page's exact
  words with the flag off (production) and on (staging).

Left as it is: the GitHub line ("gathers sense words there… single words
kids wrote can be saved with the app's code"). The word list was first
checked against production's sentences, and saying more than happens today
is the safe side. The owner is told.

The date under "Changes" is already December 25, 2026 (the day this is
made, Pacific time).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With the flag on, every word on the page is as today | The snapshot with the flag on equals the old one | Yes: the snapshot file is unchanged |
| With the flag off, only that paragraph goes | A test: the page's text on, less the paragraph, equals its text off | Yes, and seen in a browser |
| The page asks the server for nothing itself | The "words only" test, with the flag off and on | Yes |
| Headings, buttons and QA Wolf names | Existing tests; no name changes | Yes |
| Sense stays off in production | `backend/tests/senseOffInProduction.test.ts`, not touched | Yes |
| The "What's a sense?" lesson and film stay | Not touched | Yes |

## Tools

| Job | Tool |
|---|---|
| All | defaults (no mockup: no layout change) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 0 / 4 / 1 | Nits: the after-merge check and goal say `classCodes`; the "words only" test runs with the flag on too; the GitHub line stays and the owner is told; the date is checked at merge. Older: production's own code (Nov 24) has a tagger with no feature gate, so the owner checks "AI highlights for kids" is off there. |
| C1 | Fresh agent | 0 / 1 / 0 | Nit: the page's "last changed" date is right only if this merges on Dec 25 PT; update it and the snapshot if it slips. |

## The owner's OKs

- Asked for on Dec 25 PT, in the chat: "fix the Privacy page line about
  sense words". Plan OK: standing permission, after Audit A.
