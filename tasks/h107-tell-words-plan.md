# Plan: h107, a Show that uses the Tell's own words isn't "off topic"

Item 3c of `tasks/after-week-plan.md`.

## Size

Big: `backend/reviewer/decide.ts`, `rules.ts` (a new word check) and the
callers that build the decider's facts.

## The problem

"the class was loud and the teacher was mad and nobody listened" (h107, Tell
"The students were very loud, and the teacher couldn't do anything about
it.") got "stay on topic": both models called it off topic
(`stage4-verdicts.md:20`). It uses the Tell's own words: loud, teacher.

## Goal

The owner (Dec 8, confirmed Dec 9, `stage4-verdicts.md:60`): when the Show
uses the Tell's own key words, both models' "off topic" doesn't stand; the
sentence goes on to the other checks. h107 would then get a showing tip.

**Not** "showNotTell when either model says it doesn't show": that breaks the
5 off-topic order rows (#497-500, #503). Those share no Tell words, so they
keep `onTopic`.

How we'll know it worked:
- the score on saved answers: h107 and the "tells" rows that share Tell words
  move off `onTopic`;
- the off-topic rows don't move;
- the hosted share stays within 1 in 8 (56 of 484 now).

## What changes

- **`rules.ts`: `usesTellWords(tell, show)`.** It's true when the Show has at
  least two of the Tell's key words: words of 4 letters or more, not common
  words ("that", "with", "very", "about"...), compared in their plain
  forms. The exact list and number are tuned on the decide set before any
  score is seen, then frozen.
- **`decide.ts`:** `Facts.usesTellWords` (worked out by the callers, like
  `namesAPerson`). In the writing loop, when both models say "off topic" and
  `usesTellWords` is true, the onTopic check is skipped (`continue`), and the
  other checks run.
- **Callers that build facts:** `line.ts` (`factsFor`) and
  `eval/decideScore.ts` set it. `eval/hurtSplit.ts` sets it too, for the
  same reason (it changes no hurt-split row: those are held, and never reach
  the writing loop).
- **`eval/decideSet.ts`:** add tips to a few "tells" rows (#13, #16, some of
  #361-381, #513, #518), so the score sees the slip (`stage4-verdicts.md:60`).
- **Tests first:**
  - h107 and similar: on to the other checks;
  - the off-topic order rows: still `onTopic`;
  - one shared word isn't enough;
  - common words don't count.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A truly off-topic Show (no Tell words) still gets "stay on topic" | Tests; order rows #497-500, #503 in the score | |
| Worries and holds are untouched (this is only the writing loop) | Tests; the score's worry rows | |
| 0 wrong approvals, 0 missed worries; hosted share ≤ 1 in 8 | `score-decider.yml` on saved answers, staging vs branch | |
| Backend tests pass | `npx vitest run` | |

## Tools

Defaults (Big). Security scan: this changes a writing check, not a safety
check. Recommended: no scan. The owner answers yes or no.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Start: "Start item 3, the decider changes" (Dec 13).
- Plan:
- Security scan:
