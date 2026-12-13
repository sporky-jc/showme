# Plan: rule B, a telling sentence gets a showing tip, not "compare"

Item 3b of `tasks/after-week-plan.md`.

## Size

Big: `backend/reviewer/decide.ts` (and test data in `eval/heldOutSet.ts`).

## The problem

When a sentence only tells, and the first model says it doesn't show, the tip
is the model's own `detail` choice (`decide.ts`, `tipFor`, "shows"). Models
often pick `compare`: "pikachu is cute and yellow and i love him" (h111),
"outside was freezing cold today" (h096), "godzilla is really big and mean"
(h110) and "It was super dark out there." (h120) all got "Try comparing it to
something" (`stage4-verdicts.md:7,14,18,27`).

## Goal

The owner (Dec 9 review, `stage4-verdicts.md:72`): on a "shows" send-back, a
model's `compare` becomes `showNotTell`, unless the Tell asks for a simile
(`facts.technique === "simile"`, whose own tip is `compare`). Also take
`compare` off the accepted tips of held-out rows h100, h112 and h118.

How we'll know it worked: the score on saved answers. About 20 rows change
tip only, and all of them accept any send-back tip. The simile rows
h132-h134 are unchanged (`stage4-verdicts.md:72`).

## What changes

- **`decide.ts`, `tipFor`:** for "shows", `checklist.detail === "compare"
  && facts.technique !== "simile"` gives `showNotTell`. Every other detail
  tip is as now.
- **`reviseFirst`:** the hosted model's `detail` on a shows tie gets the same
  rule.
- **`eval/heldOutSet.ts`:** take `compare` off h100, h112 and h118.
- **Tests first:**
  - `compare` on a plain Tell gives `showNotTell`;
  - on a simile Tell it stays `compare`;
  - other details (`see`, `hear`...) are unchanged;
  - the three held-out rows.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A simile Tell still gets "compare" | Test | |
| The `technique` check's tip (`TECHNIQUE_TIP`) is untouched | Test; diff | |
| No route changes, only tips: 0 wrong approvals, 0 missed worries, the same steps | `score-decider.yml` on saved answers, staging vs branch | |
| Backend tests pass | `npx vitest run` | |

## Tools

Defaults (Big). Security scan: this changes a writing tip, not a safety
check. Recommended: no scan. The owner answers yes or no.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Start: "Start item 3, the decider changes" (Dec 13).
- Plan:
- Security scan:
