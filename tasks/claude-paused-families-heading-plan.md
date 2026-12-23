# Plan: "Paused families" is a heading

## Size

Normal: it adds a heading, and QA Wolf flows can find things by headings.
One component and its tests.

## Goal

On the Teacher page, a teacher who uses a screen reader can jump to "Paused
families" by heading, as they can to "Recent decisions" (#560) and "Have a
look". Today it is only a button.

How we'll know it worked after merge: with a test family paused on staging, the
Teacher page's list of headings has "Paused families (1)" at level 2, and
the button still opens the list.

## What changes

- `client/src/components/PausedFamilies.tsx`: the button goes inside an
  `<h2 className="paper-review__recent-title">`, the class #560 added for
  this. Nothing else about the button changes.
- `client/src/theme/paper.css`: only the class's comment, which now covers
  both headings.
- Tests: with a family paused, the heading is there at level 2, shut and
  open, with the button in it; after the last family is unpaused, the
  heading goes too.
- The pull request names the new heading for QA Wolf, "Paused families (N)".

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The button's name, "Paused families (N)", its count, and what it opens | Today's checks, unchanged (new ones added beside them) | Pass |
| No families paused: nothing shows | A test | Passes |
| Where the keyboard goes after "Unpause" | Today's checks, unchanged | Pass |
| How the button looks: size, place, text, focus ring; and "Recent decisions" | Measured before and after with a made-up paused family that has a "Check in", shut and open, at 1280 and 320 wide | The same, both buttons, in every state |
| Every other heading on the page | The list of headings before and after: one new, the rest the same | Yes, at both widths |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

No mockup: nothing on the screen looks different.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 2 | C (code-reviewer, medium) | 0 / 0 / 0 | Approved. |
| 1 | A (accessibility-auditor) | 0 / 3 / 0 | All taken: the "no heading" check comes after one was there, so it proves something; the new heading is named in the pull request; the look is measured in both states, and staging's check uses a test family. |

## The owner's OKs

- "Fix the Paused families heading", Dec 22, 2026, in chat. Built after
  Audit A, by the standing permission in CLAUDE.md.
