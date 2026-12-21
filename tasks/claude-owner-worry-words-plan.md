# Plan: the deciding lines say what's true about worries

Item 11 of `tasks/claude-before-real-kids-plan.md`.

## Size

Normal: wording on the Teacher page's Scribbles switch and the Owner
settings, which a QA Wolf flow might read. No behavior changes.

## Goal

Two lines say "worries always wait" when Scribbles is deciding. Since "have
a look" (#523, #524), that's not quite true: a worry that the big helper
said is OK may be decided by Scribbles, and it then shows in Have a look.
After this, both lines say so.

How we'll know it worked: on staging, with deciding on, the two lines read
as below.

## What changes

- `client/src/components/OwnerSettings.tsx` (Owner settings, "Scribbles
  decides: on"):
  - Before: "He approves and sends back the easy ones. Worries always wait
    for a teacher."
  - After: "He approves and sends back the easy ones. A worry waits for a
    teacher, unless the big helper says it's OK. Then Scribbles may decide
    it, and it shows in "Have a look." A trick to fool him may just be sent back."
- `client/src/components/ReviewerSwitch.tsx` ("Scribbles: on, and
  deciding."):
  - Before: "He approves and sends back the easy ones. Worries and the rest
    wait for you below."
  - After: "He approves and sends back the easy ones. Worries and the rest
    wait for you below. If the big helper says a worry is OK, Scribbles may
    decide it, and it shows in "Have a look." A trick to fool him may just be sent
    back."
- "A trick to fool him" is the certain-trick send-back in
  `backend/reviewer/decide.ts` (h202): the big helper isn't asked and no
  note is left. A comment next to each line points there.
- Their two tests, written first: `OwnerAutoDecide.test.tsx:69` and
  `ReviewerSwitchDecide.test.tsx:37`, the only places the old text is
  checked.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The bold state lines ("Scribbles decides: on…", "Scribbles: on, and deciding.") and every button name | Existing tests; grep the diff | |
| Every other mode's lines | Existing tests pass unchanged | |
| No behavior change | Diff is wording and tests only | |
| American spelling | `wording.test.ts` | |
| Plain words | A read | |
| The "Have a look" heading and note, the "Scribbles decides" group label, the decisions-per-hour line, the pause note | Unchanged in the diff; existing tests | |
| No file outside `client/src/components`, its tests and this plan changes | `git diff --stat` | |
| A look at the page | Not taken: the Teacher page needs a signed-in owner and its whole API; the change is words inside an existing paragraph, checked by the tests | yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C1 | Fresh code reviewer (medium) | 0 / 3 / 0 | All three nits taken: the two comments made exact; "Have a look" in quotes. 72 files, 1184 tests pass; tsc and eslint clean. |
| A2 | Same agent, fix only | 0 / 1 / 0 | Fixed. Nit taken: "may just be sent back" (a trick a helper worried about can still reach a teacher). |
| A1 | Fresh agent | 1 / 4 / 2 | Important: the certain-trick send-back isn't asked of the big helper and leaves no note; the lines now say "A trick to fool him may just be sent back." Nits taken: "Scribbles may decide" (not "he"), the checks table, the tests named, a page look. Older (for the owner): Have a look lists only decided sentences, newest 50, so a look being rewritten or past 50 drops off; the old line was also untrue for tricks. |

## The owner's OKs

- Plan: under the standing permissions (wording only; it doesn't make
  Scribbles less strict), part of "Build the no-email items", Dec 20 PT.
