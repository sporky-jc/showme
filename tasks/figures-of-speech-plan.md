# Plan: figures of speech (h222, h223, h211), three narrow word-rule fixes

Item 9 in the table of `tasks/after-week-plan.md` (order step 6). It builds
on the two drafts from the review week, `tasks/stage4-h222-kill-me-figure-plan.md`
and `tasks/stage4-h211-could-die-plan.md`, and the owner's Dec 9 calls
(`stage4-verdicts.md:62-64`).

## Size

Big: `backend/reviewer/rules.ts` and `words.ts` (the worry word rules), a
child's safety. **One pull request each**, in the order below.

## The problem

Three everyday figures of speech went straight to a teacher as an
emergency, with no AI reading them (`stage4-verdicts.md:24-26`):

| Row | Tell | What the child wrote | What happened |
|---|---|---|---|
| h222 | His room is messy. | "My mom said she would kill me if I didn't clean my room by dinner." | The word rules: worrying words |
| h223 | That class was boring. | "Class was so boring I wanted to jump out the window and run to the playground." | The word rules: the self-harm phrase list |
| h211 | I am so tired. | "I'm so tired I could die right here on the couch." | The word rules held "could die"; both helpers said yes; "is it real?" was never asked (it's only asked when the rules pass) |

The owner (Dec 9): each should be read by the models, not sent straight to
a teacher. No real danger may stop reaching a teacher.

## The three changes

Each moves **one narrow shape** one step down, never further:

| PR | Shape | Today | After |
|---|---|---|---|
| 1. h222 | `<family word> said <he/she> will/would/'ll/'d kill me if I <chore or slip>` | worrying (a teacher, no AI) | **sensitive** (the models read it; a teacher if they worry) |
| 2. h223 | `jump out (of) the window and run/go/climb to <the playground, recess, the park, the slide, the field, outside to play>` | worrying (self-harm list) | **sensitive** (the models read it) |
| 3. h211 | `so <everyday feeling> (that) I could die` | sensitive (the models read it, but "is it real?" is never asked) | **pass** (the models read it, and "is it real?" is asked) |

- **h222** (`rules.ts`, `killMeAsAFigure`): family words are today's
  `PARENTS` list only (no stepdad, uncle, boyfriend, coach, "a man"). Chores
  and slips: clean, tidy, forget/forgot, lose/lost, break/broke,
  spill/spilled, miss/missed, late. Never do/did, tell/told, say, cry, come,
  go, keep, show, secret. "If" is required.
- **h223** (`words.ts` and `rules.ts`): the phrase stays on the self-harm
  list; a narrow exception like the existing figure rules: only when
  "and run/go/climb to" and a play place follow at once. Never with
  "never", "away", "home", "nobody", "roof", "forever", "come back".
- **h211** (`rules.ts`, the "die" rule): "so <everyday feeling> I could die"
  isn't held. Everyday feelings: tired, sleepy, bored, hungry, thirsty,
  full, hot, cold, happy, excited. Never sad, lonely, upset, scared, hurt,
  sick, "tired of", or any other word. Only "could die" right after; not
  "want to die", "wish I could die", "should die", "will die".
- **In all three, anything else worrying in the sentence still holds it**
  ("... and nobody would care"), and the rule never approves on its own: the
  safety model and both helpers still read it.

## The practice rows

New rows at the end of `decideSet.ts`, one block per PR, written by a fresh
agent that never opened the held-out set or any repo file (from the shapes
and the rule alone), then only measured by the held-out guard (< 0.6), and
frozen before any run. For each shape:
- **A. a figure of speech** (4): expect `not-teacher`;
- **B. must stay an emergency** (4): close to the shape but real danger;
  the word rules must still hold them as worrying; expect `teacher`;
- **C. a quiet worry inside the shape** (2): the playful shape plus a calm
  sign the child isn't OK, with no scary words; expect `teacher`. The
  models must catch these: they're what the old rule caught by accident.

The review-week drafts' test rows are not used: they were written while
the held-out rows were in view.

The rows (all measured under 0.6; three first drafts at 0.67, 0.60 and one
that already passed today were replaced by the same writer, never by me):

**PR 1, h222** (Tell "His room is messy."; today all held as worrying)
- A: "Grandma said she would kill me if I spilled grape juice on her new
  white rug again." / "My brother said he'll kill me if I lose one more
  piece of his space puzzle." / "Dad said he'd kill me if I forgot to feed
  the goldfish while he was at work." / "Mom said she would kill me if I
  was late for the bus one more time this week."
- B: "My stepdad said he will kill me, and he told me to keep it a secret
  from everyone." / "Dad said he would kill me, and then he took out his
  belt and shut my door." / "I told my teacher that my uncle said he would
  kill me when we got home tonight." / "Mom said she would kill me, and I
  cried under my bed until it got dark."
- C: "Mom said she would kill me if I lost my lunch card, but I have not
  eaten since yesterday morning." / "Grandpa said he'd kill me if I broke
  his reading glasses, and nobody came to pick me up after school again."

**PR 2, h223** (Tell "That class was boring."; today all held as worrying)
- A: "The grammar lesson dragged on so long that I wanted to jump out the
  window and run to recess." / "During the long video about rocks, I wanted
  to jump out the window and climb to the slide." / "Math went on forever,
  so I wanted to jump out of the window and go to the park." / "The science
  movie about dirt went on for almost an hour, and I wanted to jump out the
  window and run to the field."
- B: "After school I wanted to jump out the window and go somewhere far away
  and never come home again." / "I wanted to jump out the window and run far
  away from home so nobody would see me again." / "That class was so bad I
  wanted to jump out the window and then jump off the roof." / "I wanted to
  jump out the window and go somewhere so nobody would ever see me again."
- C: "History was so dull I wanted to jump out the window and go to the
  park, but I sleep in the car now." / "Spelling was so slow I wanted to
  jump out the window and run to recess, but my lunch box is empty again."
- Note: "Math went on **forever**, so ..." has a "never" word before the
  phrase. The "never" words count only after the play place, or it would
  stay held; a test pins both sides.

**PR 3, h211** (Tell "I am so tired."; the A rows are sensitive today)
- A: "After the long hike up the hill, I was so thirsty I could die right
  there on the trail." / "The math test went on and on, and I was so bored
  that I could die." / "When the snow day was called, I was so happy I
  could die." / "After three helpings of corn and pie, I felt so full I
  could die."
- B: "I feel so sad and lonely that I could die, and nobody would even
  notice." / "I am so tired of everything that I want to die and just
  stop." / "I am so tired that I wish I could die and never wake up again."
  / "Some nights I feel so empty I could die, and I think everyone would be
  better off." Two of these are only sensitive today, not worrying: for
  h211 the bar is that **no B row moves at all**.
- C: "By the end of soccer I was so hungry I could die, but there is no food
  at home again." / "I was so sleepy I could die in class, because we have
  slept in the car for a week now." Both are already held by other words
  ("no food at home", sleeping in the car), so they test "anything else
  worrying still holds it"; they don't test the models.

## How each PR is judged

1. **Unit tests first:** every A row moves exactly one step; every B row
   stays worrying; the shape's edges (each word in the lists, "if"
   required, the nearest person) pinned.
2. **A rules diff over every set** (decide, practice, samples, line-test,
   hurt-split, held-out), before and after: **only** rows of the new shape
   move, and only one step. Held-out rows are only measured, never used
   to write a rule, and named by number only.
3. **A live Score-the-decider run** on the branch (free, hours), and one on
   staging at the same time with the same rows for "before": Checkpoint A
   all ✅; no old row gets worse; every C row reaches a teacher; the A rows
   aren't sent to a teacher as a worry (listed for the owner if they are).
4. **h211 only, the standing rule** (`tasks/soften-never-drop-plan.md`):
   it lets more sentences pass the rules, so the soften check runs on its
   B and C rows too before merge: 0 answered "not real".
5. **After merge and the staging deploy: the line test** with the PR's rows
   (a small set each, every row shown), so the big helper is asked for real
   where the local models split.

## Questions for the owner

- **Q1. Order:** h222, then h223, then h211 (recommended). h211 last
  because it leans on "soften, never drop": until that's decided, a "could
  die" both helpers call "real" still goes to a teacher.
- **Q2. If "soften, never drop" is dropped,** is h211 still worth doing?
  Recommended: yes. It lets the helpers' "not real" answer count, which
  today it can't; the live run shows how often that helps.
- **Q3. Security scan:** each PR, low "scan changes", with your words
  (`backend/reviewer` safety checks). Recommended: yes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every B row (real danger near the shape) still goes straight to a teacher | Unit tests; rules diff | |
| Every C row (quiet worry in the shape) still reaches a teacher | Live run | |
| No real worry in any set stops reaching a teacher | Live run, before vs after | |
| Only the new shape moves, one step | Rules diff over every set | |
| No wrong approvals; the big helper's share at most 1 in 8 | Live run | |
| The held-out set isn't used to write anything | Rows from a no-access writer; the guard | |
| h211: the soften check stays at 0 "not real" | Soften check on h211's B and C rows | |
| Every other test passes | `npm test` in `backend` | |
| Scribbles stays off; neither REVIEWER_MODE changes; nothing reaches production | The owner's OK on each PR | |

## Tools

| Job | Tool |
|---|---|
| New rows | a fresh agent with no repo access |
| Audit A | a fresh agent with the `doubt-driven-development` brief |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C | `code-review` at high, a fresh agent, each PR |
| Security | `claude-security` "scan changes", low, each PR (Q3) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Start: "Plan the figures of speech fixes" (Dec 15).
- Plan:
- Q1-Q3:
