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
- `client/src/theme/paper.css`: the heading takes no space or text style of
  its own, so the page looks the same.
- Tests: the heading is there at level 2, shut and open, with the button in
  it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The button's name, "Recent decisions", and what it opens (a QA Wolf name) | Today's tests, unchanged | |
| The keyboard goes back to the button after the last undo | Today's test in `Admin.test.tsx` | |
| How the button looks: size, place, text, focus ring | Its box and text style measured before and after, at 1280 and 320 wide | |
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

- "Fix the Recent decisions heading", Dec 22, 2026, in chat. Built after
  Audit A, by the standing permission in CLAUDE.md.
