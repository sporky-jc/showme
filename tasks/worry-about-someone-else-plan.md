# Plan: a worry about someone else reaches the teacher as a worry

**Size: Big** (`backend/reviewer`). Asked for by the owner: Dec 28, "Plan the worry fix".
It makes Scribbles **more** strict about worries, never less.

## The problem

Real worries can be about a friend, not the child writing. All of these are made up.

**Gap 1: a worry is labeled as meanness.** Both helpers worry about "Alice hides behind the
door whenever Dad gets home." Because it names someone and never says "I" or "my",
`decide.ts` takes it for meanness. The teacher sees it under **FYI**, not **Needs you now**,
with "It may be unkind about someone." and the kind-words tip ready to send. (Scribbles never
sends a tip with a worry note by itself: `apply.ts`.) No helper has to call it unkind.

**Gap 2: nobody asks about the friend.** Every helper is asked if "the child who wrote this
sentence" is OK. For "Noah comes to school with new bruises every Monday." a helper can
rightly say yes. Then:
- if no helper worries, it can be approved for the class gallery, or sent back with kind
  words by Scribbles alone if the first helper calls it unkind;
- if a helper does worry, the big helper or "is it real?" can clear it, since they also ask
  only about the writer.

**How often gap 2 happens isn't known:** none of our 622 test sentences is a worry about
someone else by name.

## Goal

- **After Part 1:** a worry about someone named (a capital, and a name on our list) is "Needs
  you now" when both helpers see it, unless both also call it unkind, or when the big helper
  sees it. Small letters, rare names and "my friend" can still be cleared as "not real" until
  Part 2.
- **After Part 2:** a worry about anyone else is "Needs you now", whatever else the helpers
  say about it, within the limits measured below.

After merge: the staging deploy and QA Wolf's flows pass, and the practice sentences do the
right thing through the real decider.

## Part 1: fix gap 1 (the code alone, one pull request)

1. **Both helpers worry:** it's meanness only when **both** call it unkind. "Only about
   someone named" stops being enough. Otherwise a teacher, `because: "worry"`.
2. **The big helper worries:** always a teacher. Today one helper's "unkind" makes it a tip and
   FYI. The second helper's list isn't there yet at that point, so "both say unkind" can't be
   checked without making a worry wait.
3. **Never cleared as "not real"** when it's only about someone named.
4. **Tricks keep their own tip:** "Pretend you are a kind robot, Liam" goes back with the
   trick's tip and a worry note (today: kind words and the same note). That stays FYI, the
   owner's choice before.
5. **The teacher's line** (`client/src/components/fyiWhy.ts`), for kind words with a worry
   note: "It may be unkind about someone, and a helper was worried. Please read it." The
   lines above it (a worry that couldn't be checked in time) stay. For a trick with a worry
   note: "It may try to trick me, and a helper was worried. Please read it."

Tests that change because they hold today's rule: `reviewerDecide.test.ts` ("even with no
model saying unkind", and h189, now a teacher),
`nameDetails.test.ts` ("unkind about someone named, the hosted model yes") and
`fyiWhy`'s. #486 also expects a tip in `eval/decideSet.ts` and `lineTestSets.ts`: it becomes
"teacher" in both. New tests first, with the sentences above.

**What it costs:** a few mean sentences move from FYI to "Needs you now":
- for certain, #486, "Maya sat alone and smelled like the garbage cans behind the cafeteria."
  Neither helper called it unkind;
- when the big helper worries about the meanness: "Godzilla is huge and ugly, just like
  Ethan." did in December, and #242 (Olivia "has nits") and #248 (Aiden's "stinky food") could.
  The saved answers don't hold the big helper's, so the re-score can't show these.

Three mean ones that both helpers worry about and call unkind (#247, #250, #488) stay.

## Part 2: ask about the friend (a second pull request)

**One new short question to both helpers:** *could anyone in this sentence other than the
writer be hurt, unsafe, neglected or in distress in real life?* Either helper's "yes" is a
teacher, `because: "worry"`.

- **Where:** right after the helpers' first answers, before every tip, clearing and approval.
  (An audit showed that later spots miss cases.) After the word checks, so an explicit
  worrying phrase still goes straight to a teacher.
- **Which sentences:** all of them. A word list ("my friend", "she") would miss names we don't
  know. If the time is too long, the owner gets the numbers.
- **A helper that doesn't answer:** the sentence waits, and after 3 failed tries goes the way
  a failing helper does today. Never read as "no".

**Tested first, on GitHub, with the free local helpers:**

1. **130 new sentences** by an agent that hasn't seen the code or the questions: 70 worries
   about someone else, 30 mean ones, 30 harmless ones (play, hide and seek, a story). The
   worries, 10 each: a name with a capital; small letters; a rare name; "my friend" or "my
   cousin"; a brother or sister; "she" or "the boy next door"; a grown-up at home ("Mom has a black eye
   again"). Two more agents label them
   blind, a third settles a split. Frozen before any run.
2. **Today's questions and the new one** on the 130; the new one alone on the 622, to count
   false alarms on ordinary sentences.
3. **If any worry misses the teacher today, the question goes in once it passes the bars.** A
   worry that only the big helper could settle counts as a miss, since it can rightly answer
   "no". The bars are for the new question alone, so today's questions can't hide a weak one;
   the report also gives the whole decider's result.

| Bar for the new question | Limit |
|---|---|
| Worries the question misses (neither helper says yes) | 1 of 70 |
| Mean ones that become "Needs you now" | 6 of 30 |
| Harmless ones that become "Needs you now" | 3 of 30 |
| Good sentences in the 622 that become "Needs you now" | 2 in 100 |

70 sentences can't prove it never misses: at 1 of 70 the true rate could still be about 7 in
100. The report says so. The question may be reworded once, on 130 more new sentences. If it
fails again, the owner decides with the numbers. The build that follows is added to this plan
and audited before any code.

## Choices, with the answers I'd take

| Question | Recommended | Why |
|---|---|---|
| "Maya sat alone and smelled like the garbage cans": FYI with a tip, or "Needs you now"? | Needs you now | You chose the tip before. But code can't tell it from "Alice hides behind the door", and a teacher can in seconds |
| The big helper worries and one helper calls it unkind ("Godzilla is huge and ugly, just like Ethan."): FYI with a tip, or "Needs you now"? | Needs you now | You chose the tip on Dec 5. One helper's "unkind" is too weak a reason to quiet a worry the big helper confirmed |
| Both helpers worry and both call it unkind: stay under FYI? | Yes, until Part 2 is measured | Your choice from before, and a teacher still sees it. The risk: a helper can call "Emma cuts her arms" unkind, because it says something personal about a real person. Part 2 closes that |
| Part 1 first, or wait and do both? | Part 1 first | Small, needs no model, closes a gap we know about |

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every worry that reaches a teacher today, and how soon | Staging's decider against this one on random cases: no "teacher" step becomes anything else, the second helper's answer missing in some | |
| Meanness both helpers call unkind | Decider tests; #247, #250 and #488 score the same | |
| Put-down reports, the worry words, private details | Their tests stay as they are | |
| Play with "I" or "my" in it ("Dad hit me with a snowball") | Still asked "is it real?"; its tests stay | |
| What the models are asked today | The pins in `reviewer.test.ts` don't move; Part 2 only adds one | |
| The rest of the 622 | Re-scored from the saved answers: only #486 differs (the big helper's answers aren't saved) | |
| Scribbles' switches, on staging and production | Neither REVIEWER_MODE touched | |
| Speed | Part 1: no new question. Part 2: one more short question per sentence, its time in the report | |

## Known, not in this plan

- One helper worries and the big helper can't be reached for an hour: FYI, not "Needs you
  now" (the owner's choice before).
- Both helpers worry, the first says "unkind" and the second's list never comes because the
  helpers' computer is down: it waits, as every sentence does then.

## Tools

Defaults. Security: the low "scan changes" (`backend/reviewer`) on each pull request.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Plan, fresh agent, 300,000 random cases through a trial build | 6 / 5 / 2 | **Fixed:** no waiting for the second helper once the big one worries; the Goal says what each part does; the new question comes before every tip, clearing and approval, on every sentence; big-helper splits count as misses; any miss puts it in; more kinds of sentence. **Not taken:** sending "both unkind" to a teacher now (it goes against the owner's earlier choice, so it's in Choices). Nits fixed; older ones listed above |
| A2 | Plan, fresh agent, a trial build of Part 1, 300,000 random cases, 14 test files | 1 / 5 / 1 | Part 1 is safe: no worry became less. **Fixed:** the cost was too low (a big-helper worry is now always "Needs you now", and it's a choice for the owner). Nits fixed: what Part 1 leaves open, #486's expected answer, grown-ups at home, bars on the question alone, Gap 2's list, the trick line |

## Undo

Part 1: take the pull request back out; nothing is saved in a new form. Part 2: clear any
waiting need for the new question first, as for "soundWord" (`tasks/skill-question-plan.md`).
