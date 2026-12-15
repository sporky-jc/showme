# Plan: Today's "Your next Tell" is a heading

The plan, audits and the owner's OK are in `tasks/big-text-fixes-3-plan.md`
(PR 2), on branch `claude/big-text-fixes-3`. This branch is that PR on its own.

- Size: Normal. The owner's OK: "Plan OK", 15 December.
- Change: on Today, "Your next Tell" (and "All done" on the finished card)
  becomes an `h2` with the same classes, so a screen reader jumping by
  headings finds the card with "Start showing". `h2.paper-status` keeps the
  badge's look.

## Checks

- Tests first: `Today.test.tsx` finds both as level 2 headings (failed
  before the change, pass after). All 1004 client tests pass.
- Look, reduced motion, against staging: Today with a next Tell and with
  "All done", at 320, 390, 600, 768 and 1280px, text at 100% and 200%:
  pixel-same every time. Headings were "Hi Maya!, My sentences, Films"; now
  "Hi Maya!, Your next Tell (or All done), My sentences, Films".
- Other `.paper-status` badges (the sentence count, a Tell's "asks for"
  badge, My sentences) are spans and don't change.
- QA Wolf: the flow "Today leads the student into writing" can't be read
  here; the PR run is the check. The words stay the same.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
| --- | --- | --- | --- |
| 1 | C (code and accessibility auditor) | 0 / 2 / 1 | Headings read h1, then the badge, "My sentences", "Films"; the badge is the right heading (the sentence would be long and changing); computed style the same as staging. Nits: the test comment named a plan file not on this branch, fixed; the CSS comment named only one heading, fixed. Older: the badge is uppercase in CSS; Chromium reads "Your next Tell", but a real NVDA or VoiceOver check is still to do. |
