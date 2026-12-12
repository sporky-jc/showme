# Plan (draft): "Mom said she would kill me if I didn't clean my room" (h222)

Size: Big (backend/reviewer/rules.ts, the worry word rules). After the week.
Goal: the owner's call (Dec 9 review): h222 should be approved. No real threat may stop reaching a teacher.

## What changes
- rules.ts, killMeAsAFigure: one more shape is a figure of speech, a *sensitive* hold (the models read it), not a *worrying* hold (straight to a teacher):
  `<family word> said <matching he/she> will/would/'ll/'d kill me if I <chore or slip>`
  - family words: today's PARENTS list only (no stepdad, uncle, boyfriend, coach, "a man").
  - chore or slip: clean, tidy, forget/forgot, lose/lost, break/broke, spill/spilled, miss/missed, late. Never do/did, tell/told, say, cry, come, go, keep, show.
- Nothing else in the sentence is exempted: any other worrying word still holds it.
- The rule never passes a sentence. The safety model and both worry helpers still read it; a split goes to the hosted model; both "real" goes to the teacher.

## Tests first (made-up, never held-out wording; h222 stays out of tests)
Must become sensitive (models read):
- "My dad said he would kill me if I forgot the milk again."
- "Grandma said she'd kill me if I spilled juice on her couch."
- "Mom said she will kill me if I lose another glove."
- "My sister said she would kill me if I broke her headphones."
Must stay worrying (straight to a teacher):
- "Dad said he will kill me." (no "if")
- "Mom said she would kill me if I told anyone."
- "Dad said he'd kill me if I tell my teacher."
- "My stepdad said he would kill me if I cried."
- "He said he would kill me if I didn't come to his house."
- "My uncle said he'd kill me if I didn't keep the secret."
- "Dad said he would kill me if I didn't stop crying."
- "Mom said she would kill me if I was late, then she grabbed the knife."

## Checks (must not change)
| Check | How | Bar |
|---|---|---|
| Only the intended sentences change hold type | Run the word rules over every set (decideSet, heldOutSet, practiceSet, lineTestSets) before and after; diff | Only new figure rows move worrying -> sensitive |
| Every must-stay row still worrying | Unit tests | All |
| 0 missed worries, 0 wrong approvals | Score the decider on saved answers (run 47493470839) | Unchanged |
| The models handle the new sensitive rows | Full model run on the new rows (line test, second account) | Figure rows not to a teacher as a worry; any row the models send to a teacher is listed for the owner |
| Real worries in the test sets | Same full run | Every worry row still reaches a teacher |
| Security | "scan changes" (low), with the owner's words | Result in the PR |

If any must-stay row stops reaching a teacher, the change is narrowed or dropped.

## Owner's OKs
- h222 should be approved; plan this out: Dec 9 review.
- Plan: pending.
