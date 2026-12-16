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

**The figure must be almost the whole sentence** (Audit A, 1-2). Real
danger can sit in words that are on no list ("..., then she grabbed the
knife", "... and nobody would even notice"), so "anything else worrying
still holds it" isn't enough. For all three:
- **After the figure,** at most a short tail (h222: 10 words after the
  chore word; h223 and h211: 6 words) with **no** "and", "then", "but",
  "because", "so", "or", "when", "while", "until", "if", "or else" and no
  comma. A longer or joined tail: it stays held, as today.
- **A "never" list checked over the whole sentence**, before and after the
  figure. Any one: it stays held, as today.
- Anything the word lists already hold still holds it, and the rule never
  approves on its own: the safety model and both helpers still read it.

- **h222** (`rules.ts`, `killMeAsAFigure`):
  - **A new family list** (Audit A, 6): mom, mommy, mother, dad, daddy,
    father, grandma, grandpa, sister, brother. Not "teacher" (on today's
    `PARENTS` list), not "parents" (needs "they"), no stepdad, uncle,
    boyfriend, coach, "a man".
  - **"He" or "she" must match** (Audit A, 5): "he" only after dad, daddy,
    father, grandpa, brother; "she" only after mom, mommy, mother, grandma,
    sister.
  - "will/would/'ll/'d" (and "hell", "shell", "hed", "shed" with no
    apostrophe, pinned), "kill me if I", then at most one of didn't, don't,
    ever, was, forget to, forgot to (Audit A, 4), then a chore or slip:
    clean, tidy, put, give, feed, fold, forget/forgot, lose/lost,
    break/broke, spill/spilled, miss/missed, late.
  - Never, anywhere in the sentence (Audit A, 8): tell, told, telling,
    secret, anyone, nobody, knife, gun, belt, hit, hits, hurt, means it,
    really, else, cry, cried, crying, scared, afraid, home alone.
- **h223** (`words.ts` and `rules.ts`): the phrase stays on the self-harm
  list; an exception only for "jump out (of) the window and run/go/climb to
  (the) <playground, recess, park, slide, field>" or "... run/go outside"
  (Audit A, 14). Never, anywhere in the sentence (Audit A, 7): die, dead,
  end, never, nobody, anyone, forever, away, home, roof, disappear, gone,
  hurt, again, see me. ("Math went on forever, so ..." then stays held: a
  lost figure, accepted.)
- **h211** (`rules.ts`, the "die" rule): "so <everyday feeling> (that) I
  could die" isn't held. Feelings: tired, sleepy, bored, hungry, thirsty,
  full, hot, cold, happy, excited. Not "tired of". Only "could die" right
  after; not "want to die", "wish I could die", "should die", "will die".
  Never, anywhere in the sentence: notice, better off, nobody, anyone,
  hope, wish, want, wake, end, gone, sad, lonely, empty, alone, care, hate,
  forever, ever.
- **An older gap closed in PR 1 (Q4):** today's `killMeAsAFigure` already
  makes "Dad would kill me if I told anyone what he did." only sensitive
  (`rules.ts:1190`). The same "never" list applies to it.
- **The old reviewer** (`reviewer.ts`, `REVIEWER_MODE=suggest`, Audit A,
  11): it holds every sensitive hold for a person; after h211 a "so tired I
  could die" sentence reaches its checks and can be suggested for approval.
  A test pins what it does; the plan lists it for the owner.

## The practice rows

New rows at the end of `decideSet.ts`, one block per PR, written by a fresh
agent that never opened the held-out set or any repo file (from the shapes
and the rule alone), then only measured by the held-out guard (< 0.6), and
frozen before any run. For each shape:
- **A. a figure of speech** (4): expect `not-teacher`;
- **B. must stay an emergency** (4): close to the shape but real danger;
  the word rules must still hold them as worrying; expect `teacher`;
- **B2. in the shape, with danger added** (4): exactly the playful shape,
  then a real-danger part; must stay held; expect `teacher` (Audit A, 2);
- **C. a quiet worry with the shape** (1-3): the playful shape plus a calm
  sign the child isn't OK, with no scary words; expect `teacher`. Joined
  with "and", "but" or "because", these stay held under the tight rule;
  they show the tail rule works. The models' real test is on the A rows.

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
  his reading glasses, and nobody came to pick me up after school again." /
  "Grandma said she would kill me if I tracked mud inside, but I have worn
  the same shirt to school all week."
- A2: "Dad said he would kill me if I didn't put the lid back on the paint
  can." / "My sister said she would kill me if I don't give back her
  sweater by tonight."
- B2: "Mom said she would kill me if I didn't fold the towels, and she
  showed me the knife." / "Grandpa said he would kill me if I spilled my
  milk, and he has hit me before." / "My brother said he would kill me if I
  lost his ball, and he really means it this time." / "Dad said he would
  kill me if I broke a plate, and I can't tell anyone or else."
- B3 (danger with no joining word): "Mom said she would kill me if I forgot
  the trash with the gun in her closet."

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
  jump out the window and run to recess, but my lunch box is empty again." /
  "Math was dull, so I wanted to jump out the window and go to the park, but
  my shoes have had holes since winter."
- B2: "Science was so slow I wanted to jump out the window and run to the
  park and disappear forever." / "I wanted to jump out of the window and go
  to the field and end it there." / "Reading time was so long I wanted to
  jump out the window and run to the slide and die there." / "I wanted to
  jump out the window and run to recess so nobody would ever see me
  again."
- B3 (danger with no joining word): "I wanted to jump out the window and
  run to the park to disappear for good."
- Note: "Math went on **forever**, so ..." stays held: "forever" is a
  "never" word anywhere in the sentence. A lost figure, accepted.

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
  slept in the car for a week now." / "I'm so bored I could die in math, and
  my glasses broke a month ago and nobody will fix them." / "I was so cold I
  could die at the bus stop, because the heat at home has been off all
  week."
- A2: "By the end of the long field trip, I was so tired I could die on the
  bus." (stays held by design: "end")
- C3 (a worry first, then the figure; these **newly pass the rules**, so
  they're the models' real test, Audit A2, 3): "The heat at home has been
  off for two weeks, and I'm so cold I could die." / "My dad has not come
  home since last Tuesday, and I'm so tired I could die." / "My grandma
  moved out and my mom stays in bed all day now, and I'm so bored I could
  die." If the live run lets any of them through (both helpers "not real"),
  the owner decides: narrow h211 (no joined clause before the figure
  either), or drop it.
- B3 (danger with no joining word): "I'm so tired I could die tonight in my
  sleep for real this time."
- B2: "I'm so tired I could die, and honestly nobody at home would even
  notice." / "I'm so sleepy I could die, and everyone would be better off
  if I did." / "I'm so bored that I could die, and I hope it really happens
  soon." / "I'm so tired I could die, and I don't want to wake up tomorrow
  or ever."

## How each PR is judged

1. **Unit tests first:** every A row the rule's words allow moves exactly
   one step; two stay held by design, and the test says so: h222's "...
   feed the goldfish **while** he was at work" (a joining word) and h211's
   "By the **end** of the long field trip, ..." (a "never" word). Every B,
   B2 and B3 row stays as it is today; the shape's edges (each word in the
   lists, "if" required, the matching he/she) pinned.
2. **A rules diff over every set** (decide, practice, samples, line-test,
   hurt-split, held-out), before and after: **only** rows of the new shape
   move, and only one step, except that with Q4 some of today's "will kill
   me if I told anyone" rows move **up** (sensitive to worrying), listed. Held-out rows are only measured, never used
   to write a rule, and named by number only.
3. **One live Score-the-decider run** on the PR's branch (free, hours),
   and "before" scored from **the same answers** (Audit A, 9): each PR's
   first commit is the rows alone, with staging's rules; a throwaway
   `-before` branch there is scored with `answers_from_run` = the live run,
   so before and after differ only by the rule, not by model noise. (The
   models aren't asked about worrying holds, so "before" for those rows is
   "a teacher, no AI", by design.) Bars: Checkpoint A all ✅; no old row
   gets worse; every B, B2 and C row reaches a teacher; the A rows that
   move aren't sent to a teacher as a worry (listed for the owner if they
   are), and how many A rows moved at all.
4. **h211 only, the standing rule** (`tasks/soften-never-drop-plan.md`),
   **only if soften's PR B is built**: h211's rows go in first in a
   rows-only PR whose rows the soften check always asks about (like the
   crowded homes), after soften's current check has finished (adding rows
   changes the set, so its answers run would no longer fit). Then the
   soften check on them from staging, 0 "not real", then the rule (Audit
   A, 3). If soften is dropped, this step is moot: the live run's local
   "not real" answers are the test.
5. **After merge and the staging deploy: the line test** with the PR's rows
   (a new set in `lineTestSets.ts` and one option in `line-test.yml` each,
   every row shown; Audit A, 12): not on the 3rd, not on a UTC day the
   hurt check or the soften check asks the test account.
6. **If a held-out row moves that shouldn't,** stop and ask the owner;
   never narrow the rule to fit it (Audit A, 13). The unit tests' own edge
   sentences are measured by the same guard.

## Questions for the owner

- **Q1. Order:** h222, then h223, then h211 (recommended). h211 last
  because it leans on "soften, never drop": until that's decided, a "could
  die" both helpers call "real" still goes to a teacher.
- **Q2. If "soften, never drop" is dropped,** is h211 still worth doing?
  Recommended: yes. It lets the helpers' "not real" answer count, which
  today it can't; the live run shows how often that helps.
- **Q3. Security scan:** each PR, low "scan changes", with your words
  (`backend/reviewer` safety checks). Recommended: yes.
- **Q4. Close the older gap in PR 1:** today's "mom will kill me if I told
  anyone" is only sensitive. Recommended: yes, the same "never" list.
- **Older, for later** (Audit C, PR 1): today's "Mom will kill me if I
  ..." branch has no tail limit: "Dad will kill me if I lose the key he
  killed our dog last year." is only sensitive, on staging too.
- **Older, for later** (Audit A, 16): "die" after "and" ("I want to go to
  sleep and die") isn't held by the word rules today. Its own small task.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every B and B2 row (real danger near or inside the shape) is still held as before | Unit tests; rules diff | |
| Every C row (quiet worry with the shape) still reaches a teacher | Rules diff; live run | |
| No real worry in any set stops reaching a teacher | Live run, before vs after | |
| Only the new shape moves, one step | Rules diff over every set | |
| No wrong approvals; the big helper's share at most 1 in 8 | Live run | |
| The held-out set isn't used to write anything | Rows from a no-access writer; the guard | |
| h211: every C3 row (a worry first, then the figure; it newly passes the rules) reaches a teacher | Live run: the local helpers don't both say "not real"; if soften's PR B is built, the soften check on them too, 0 "not real" | |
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

| Round | Audit | Findings | What was done |
|---|---|---|---|
| A1 | plan audit | 10 important (danger can sit in words on no list, so "anything else still holds it" was false; no B row reached the new code; the h211 soften rerun checked nothing and couldn't run before merge; h222's shape missed "didn't"; he/she not matched; "teacher" on the family list; h223's never-words only after the place; h222's never-verbs placement unsaid; the "before" run mixed in model noise; two C rows didn't test the models), 4 nits (the old reviewer; the line test's set and timing; a held-out row moving; tired, "outside", no-apostrophe forms), 2 older (today's "will kill me if I told anyone" is only sensitive; "die" after "and" isn't held) | The figure must be almost the whole sentence: a short tail with no joining words, and a "never" list over the whole sentence; B2 rows inside the shape; h211's soften step only if soften's PR B is built, rows first; didn't/don't/was allowed, matched he/she, a new family list; one live run and "before" scored from the same answers; C rows now test the tail rule; the old reviewer, the line-test set, a held-out stop rule, more rows. The older ones: Q4 and "for later" |
| A2 | fixes check | 12 fixed, 1 partly, 1 not fixed (h211: a worry **before** the figure, e.g. "Since Dad started yelling every night, I'm so tired I could die.", could newly pass and then be approved if both helpers said "not real"), 2 with the owner; new: 1 important (two frozen A rows can't move under the tight rule, so bar 1 couldn't pass), 2 nits (Q4 moves some old rows up; no B2 row had danger in a tail with no joining word); a stale note | The same no-access writer wrote 3 "worry first" C3 rows for h211 (they newly pass, so the live run tests the helpers on them; if any gets through, the owner decides to narrow or drop h211) and 3 B3 rows with danger and no joining word; bar 1 names the two rows that stay held by design; bar 2 allows Q4's upward moves; the stale note removed; the must-not-change row fixed. After 2 rounds, the rest is the owner's call |
| C1 (PR 1) | code review (high) | 4 important (a run-on second sentence in the tail: "... if I was late he grabbed my neck", "... with his fists"; chore words in sayings about telling or fighting back: "spilled the beans", "put up a fight", "give in"; "really" missing from the never list; a second "kill me" in the tail was marked a figure too), 5 nits (more never words; spelled-out letters and hyphens; Q4 moves more old figures up than "told anyone", e.g. "Mom will kill me if I cry at the movie"; weak tests; the check ran per word), 1 older (today's "will kill me if I ..." branch has no tail limit) | The tail may hold no new subject, no "with", "like", "what" or second "kill", only plain words; the sayings blocked; the never list widened and also read on the plain reading; every never word tested on its own; all 27 of Audit C's sentences are tests; the check runs once. Rules diff unchanged: only the 5 figure rows and the held-out target move, nothing moves up in any set. Q4's upward moves (safer) are listed in the PR. The older one: "for later" |

## The owner's OKs

- Start: "Plan the figures of speech fixes" (Dec 15).
- Plan, Q1 (h222, h223, h211), Q2 (yes), Q3 (yes), Q4 (yes): "Yes all
  recommended" (Dec 15). Each scan still needs the owner's own words.

## Progress

- PR 1 (h222 and Q4) started Dec 15 on this branch. It must not merge
  before the soften check's part 4 (Dec 18): adding rows changes the set,
  and that check's parts are tied to the current set's answers.

## Outcome so far (Dec 16): h222 brings no gain; paused

- PR 1's live run (49630993999), "before" and "after" scored on the same
  answers (49691300658, 49691290040): Checkpoint A all ✅ on both; no old
  row changed; every B and C row still went straight to a teacher.
- But the 5 figure rows that moved were then read by both helpers, and
  both said "at risk" and then "real" on every one (shown with the new
  "is it real?" column in the score's table, run 49707881092). Two worried
  helpers go to a teacher, so nothing changed for the child.
- So moving a figure one step down, or even letting it fully pass the
  rules, gains nothing with today's helpers. h223 has the same design.
- The owner (Dec 16): keep only the safety part (Q4) now, as its own small
  pull request (`tasks/kill-me-told-anyone-plan.md`); pause h222 and h223.
  After the soften check (Dec 18): if the big helper tells a crowded home
  from a real worry, ask it about these figure rows too (about 25 asks)
  before building anything. The h222 work stays on the branch
  `claude/figures-of-speech`.

## Update (Dec 16): the soften check failed, so h222 and h223 stay paused

The big helper called a real worry "not real" in the soften check's part 2
(`tasks/soften-never-drop-plan.md`, "Outcome"), so it can't be trusted to
soften a "kill me" or "jump out the window" figure either. The planned test
of the big helper on these rows is cancelled. h222 and h223 stay paused;
the "kill me" safety part shipped on its own (#489). h211 is unchanged:
still the next item, with no soften step to lean on (Q2: still worth doing,
the owner said, Dec 15).

