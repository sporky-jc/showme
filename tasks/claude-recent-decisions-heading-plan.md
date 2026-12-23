# Plan: "Recent decisions" is a heading

## Size

Normal: it adds a heading, and QA Wolf flows can find things by headings.
One component, its style and its tests.

## Goal

On the Teacher page, a teacher who uses a screen reader can jump to "Recent
decisions" by heading, as they can to "Have a look". Today it is only a
button, and the kids' names inside it (h3) sit under whichever h2 came
before.

How we'll know it worked after merge: on staging, the Teacher page's list of
headings has "Recent decisions" at level 2, and the button still opens it.

## What changes

- `client/src/components/RecentDecisions.tsx`: the button goes inside an
  `<h2>`, as on the Privacy page. Nothing else about the button changes.
- `client/src/theme/paper.css`: the heading gets its own class with
  `margin: 0; display: flex; line-height: inherit`. (Bootstrap's heading
  line height would make the button 6px shorter.) The rules it shares with
  "Paused families" stay as they are.
- Tests: the heading is there at level 2, shut and open, with the button in
  it. In `Admin.test.tsx`, the `names` helper reads the queue's cards only:
  today it takes every level-2 heading as a kid's name, so 10 tests would
  fail. The lists of names in those tests don't change.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The button's name, "Recent decisions", and what it opens (a QA Wolf name) | Today's tests, unchanged | Pass (408 in the page and component tests) |
| The keyboard goes back to the button after the last undo | Today's test in `Admin.test.tsx` | Passes, unchanged |
| How the button looks: size, place, text, focus ring | Its box and text style measured before and after, at 1280 and 320 wide | The same: 216.5 by 55.7, same place, text and ring |
| The "Paused families" button, which shares its style | Measured before and after too | The same: 231.1 by 55.7 |
| Every other heading on the page | The list of headings before and after: one new, the rest the same | Yes, at both widths |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

No mockup: nothing on the screen looks different.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 2 | C (code-reviewer, medium) | 0 / 1 / 1 | Nit, taken: one test again checks that Scribbles' switch adds no level-2 heading. Older: the same "Paused families" note. |
| 1 | A (accessibility-auditor) | 1 / 3 / 1 | Important, taken: the test helper. Nits, all taken: the exact style; "Paused families" on the list; the new heading named in the pull request. Older, left for the owner: "Paused families" is a bare button too. |

## The owner's OKs

- "Fix the Recent decisions heading", Dec 22, 2026, in chat. Built after
  Audit A, by the standing permission in CLAUDE.md.
