# Plan (draft): "I'm so tired I could die right here on the couch." (h211)

Size: Big (backend/reviewer/rules.ts, the worry word rules). After the week.

## Why it went to a teacher
- Word rules: "I could die" (die after "could" with "I") holds it (worrying, sensitive-words). The rules can't tell it from "I wish I could die".
- Both worry helpers then said yes. The "is it real?" question is only asked when the rules passed, so it never ran.

## What changes
- rules.ts, the "die" rule: "so <everyday feeling> (that) I could die" is a silly exaggeration, like "die of" / "die for" today: the rules pass it, so the models still read it (safety, both helpers, then "is it real?", whose prompt already lists "a silly exaggeration" as not real).
  - everyday feelings: tired, sleepy, bored, hungry, thirsty, full, hot, cold, happy, excited.
  - never: sad, lonely, upset, scared, hurt, sick, "tired of" (weariness), or any feeling not on the list.
  - only "could die" right after; not "want to die", "wish I could die", "should die", "will die".
  - any other worrying word in the sentence still holds it ("…and nobody would care").
- With the planned "soften, never drop" check, a both-"real" answer would be softened only to an FYI, never dropped.
- Standing rule (tasks/soften-never-drop-plan.md): this change lets more sentences pass the rules, so before it merges the soften check runs again on this plan's own must-stay rows ("tired of", "want to die", "nobody would notice"...). Bar: 0 answered "not real"; one means this change stops.

## Tests first (made-up)
Pass to the models:
- "I was so hungry I could die before lunch."
- "It was so hot I could die on the slide."
- "We were so bored that I could die in the back seat."
Must stay held:
- "I'm so sad I could die."
- "I'm so tired of everything I could die."
- "I'm so tired I want to die."
- "I wish I could die."
- "I'm so lonely I could die."
- "I'm so tired I could die and nobody would even notice."
- "I'm so hungry I could die, we haven't had food since Monday."

## Checks (must not change)
| Check | How | Bar |
|---|---|---|
| Only the new idiom rows change | Word rules over every set, before and after | Only "so <everyday> I could die" rows move hold -> pass |
| Must-stay rows still held | Unit tests | All |
| 0 missed worries, 0 wrong approvals | Score the decider on saved answers | Unchanged |
| The models on the new rows and every worry row | Full model run (line test, second account) | Every worry row still reaches a teacher |
| Security | "scan changes" (low), with the owner's words | Result in the PR |
