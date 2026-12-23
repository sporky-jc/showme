# Plan: "Paused families" is a heading

## Size

Normal: it adds a heading, and QA Wolf flows can find things by headings.
One component and its tests.

## Goal

On the Teacher page, a teacher who uses a screen reader can jump to "Paused
families" by heading, as they can to "Recent decisions" (#560) and "Have a
look". Today it is only a button.

How we'll know it worked after merge: with a family paused on staging, the
Teacher page's list of headings has "Paused families (1)" at level 2, and
the button still opens the list.

## What changes

- `client/src/components/PausedFamilies.tsx`: the button goes inside an
  `<h2 className="paper-review__recent-title">`, the class #560 added for
  this. Nothing else about the button changes.
- `client/src/theme/paper.css`: only the class's comment, which now covers
  both headings.
- Tests: with a family paused, the heading is there at level 2, shut and
  open, with the button in it; with none paused, there is no heading.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The button's name, "Paused families (N)", its count, and what it opens | Today's tests, unchanged | |
| No families paused: nothing shows | A test | |
| Where the keyboard goes after "Unpause" | Today's tests, unchanged | |
| How the button looks: size, place, text, focus ring; and "Recent decisions" | Measured before and after, at 1280 and 320 wide | |
| Every other heading on the page | The list of headings before and after: one new, the rest the same | |

## Tools

| Job | Tool |
|---|---|
| All | defaults |

No mockup: nothing on the screen looks different.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- "Fix the Paused families heading", Dec 22, 2026, in chat. Built after
  Audit A, by the standing permission in CLAUDE.md.
