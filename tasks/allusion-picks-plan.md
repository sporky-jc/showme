# Plan: allusion Tells give four picks, and only a pick counts

**Size: Big** (`backend/reviewer`, and the Write page changes). The owner's idea (Dec 30): "what if
we change it so the tell sentence itself gives several Allusion to pick from that fits the topics
then we can check for those", then "plan picks only so that we have more control". It replaces the
question in `tasks/allusion-judge-plan.md`, which missed its limit twice.

## Goal

Each of the 9 allusion Tells shows four stories or heroes that fit it. The child picks one and
writes with it. Scribbles checks that the pick is there (code, no guessing) and that it shows the
Tell. At most 1 in 10 wrong each way. Today's check wrongly counts 30 of 98.

How we'll know after merge: the staging line test, with one good pick, one pick that doesn't fit,
and one made-up hero.

## The picks (the owner looks these over)

| Tell | Picks | Also counts |
|---|---|---|
| My mom is weak in the knee whenever she sees a mouse. | Superman, Achilles, Scooby-Doo, the Cowardly Lion | kryptonite |
| My sister talks to every animal she meets. | Dr. Dolittle, Mowgli, Tarzan, the Wild Robot | Doctor Dolittle, Roz |
| The trip home took much longer than we planned. | Odysseus, Dorothy, Moana, Nemo | the Odyssey, Oz |
| She made friends with a scary-looking monster. | Beauty and the Beast, Shrek, Toothless, the Wild Things | Belle |
| She found a hidden door behind the bookcase. | Narnia, Wonderland, Hogwarts, the Batcave | Alice |
| She had to clean up after the whole party by herself. | Cinderella, WALL-E, SpongeBob, Rapunzel | |
| My little sister thinks she is a superhero. | Wonder Woman, Superman, Spider-Man, Batman | |
| My little cousin never wants to grow up. | Peter Pan, Bluey, Baby Yoda, Winnie the Pooh | Neverland, the Lost Boys, Grogu, Pooh |
| My uncle is grumpy about the holidays. | Scrooge, the Grinch, Squidward, Oscar the Grouch | |

Old and new on each, so most children know one or two. Each has a few words on why it fits
("Cinderella: she did all the cleaning alone"), so a child who doesn't know one isn't stuck.
Capitals, hyphens, spaces, accents, curly quotes and "'s" don't matter ("spiderman", "Scooby
Doo", "Wall E"), except that Toothless, the Wild Things, Wonderland, Oz, Belle and Alice need
their capital: "a toothless monster" and "a winter wonderland" name nothing. Some are first names too
(Dorothy, Belle, Alice), so "my friend Dorothy" is among the sentences that must go back. (Max alone isn't listed: too many children are called Max.)

**Not Snow White, Mary Poppins or Christopher Robin:** our private-details rule reads each as a
real person's full name, and that rule doesn't change here.

## What changes

1. **The list:** each allusion Tell in `backend/public/tellList.ts` gets `picks`: name, why it fits,
   other ways to write it. The Tell's own words, id and key don't change. The website's copy is sent
   the name and the why (`contract/api.ts`, optional, so an old saved list still reads).
2. **The Write page** shows them under the badge "This Tell asks for an allusion", for a new
   sentence and an edit, right after the badge. How it looks: a mockup, which the owner picks (A: just
   the names; B: names and why, which I'd take). A screen reader hears the badge, "Choose one name.
   Write it in your sentence:" and the four names on reaching the box (`aria-describedby`, both
   ways it's written). For B: a `ul` with `role="list"`, name and reason on one line ("Cinderella:
   she did all the cleaning alone"), and reasons that don't need the show ("he mops the restaurant
   floor").
3. **Is a pick there?** Code (`techniques.ts`). None: it goes back, after every worry and
   private-details check, and never for a child's report of a put-down. Not quite as alliteration
   does: the second helper's "is it fine to share?" is read first, as for a simile, so a
   kind-words send-back and its note to the teacher aren't lost. And no helper can overrule it
   later: a sentence with no pick is never approved by Scribbles. After two send-backs a person
   decides, as today.
4. **Does it show the Tell?** First choice: no new question. It fits when the first helper's
   checklist says yes to all three it already answers: on topic, uses the skill, shows. If that misses the bar, one small question
   to the same helper, only where a pick was found: how is this like Cinderella, and does that show
   the Tell? The order is fixed now: the first that passes is used.
5. **The tip** uses the Tell's own picks, the way a story's full name does today (`storyNames.ts`):
   none there: "Use one of these: Cinderella, WALL-E, SpongeBob or Rapunzel."; there but it doesn't
   fit: "Show how it's like Cinderella. What is the same?" The second is also the tip when a pick is
   there and the checklist says off topic or doesn't show, where today's would be "Add a sound you
   would hear". For those the decider sends the `allusion` tip instead, with the same check counted; the
   words are swapped for that tip alone, so any other tip a teacher picks by hand stays as picked.
   Which sentences go back that way doesn't change. A pick missing only its capital: "Write
   Wonderland with a capital."
6. **The lesson** (`client/src/refreshers.ts`) opens on the Write page the first time and says to
   use any story. It gets one line more: "Your Tell gives you four to pick from." The film stays: it
   says to look for a name everyone knows, and the picks are that.
7. **Small:** the picks the spelling check doesn't know as a first word go in `STORY_WORDS`; the
   teacher's trail says "not one of the picks"; every place that builds the facts gets the code
   check (`line.ts`, `eval/decideScore.ts`, `eval/hurtSplit.ts`), or the scores would test the old
   rule. The Today page shows the Tell without picks, as it shows no lesson: Write always has them.

Not built: a child's own choice of story (the owner: picks only), picks for other skills, fixing a
misspelled pick (the tip shows the right spelling).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A worry told through a story still reaches the teacher, pick or no pick | `new-skills` set, every worry the same before and after; new tests with a pick inside a worry and without one | |
| Any other worry, put-down, "fine to share?" or private-details result | Decider tests; 3 million random cases old against new, with answers missing too; the full 622 | |
| The other skills, and every other Tell | Their tests; random cases on other Tells must be the same to the letter | |
| Every model question's words | The pins in `reviewer.test.ts` | |
| Every Tell's words, id, key and picture | `tellList.test.ts` | |
| Names QA Wolf finds ("This Tell asks for an allusion", "Now show it", "Ask Scribbles") | Page tests | |
| "Is it fine to share?" and its note to the teacher, with no pick in the sentence | Tests of each mix of the two helpers' answers and earlier send-backs | |
| No pick is stopped by our own rules (private details, unkind words, spelling) | A test writes every pick and other way to write it into a sentence and runs the rules and writing checks | |

## What a child notices

- **A great allusion that isn't a pick goes back**, with the picks in the tip. That's the owner's
  choice, for control.
- **A hint with no name goes back too** ("no fairy godmother showed up to help"), unless its words
  are listed as another way to write the pick.
- **Sentences written before this** never saw the picks. One still waiting goes back with the tip.
  A settled one isn't reopened.

## How it's measured

Two new sets, each by its own writer who sees the Tells, picks and table below but no code, question
or older sentence, and each labeled blind by two others. Only rows all three agree on stay.

| Each set, about 100 | |
|---|---|
| A pick that shows the Tell | 54, 6 a Tell, every pick at least once |
| A pick that doesn't | 45, 5 a Tell: only watching it or owning a toy of it, a pet or friend with the name, the wrong thing about the story, the opposite of the Tell |

On the superhero Tell, wearing the cape or playing the hero does show it, so it counts as fitting.
After rows are dropped, each set needs at least 40 that fit and 35 that don't, with 3 a Tell each
way; the same writer adds more until it does, before any run.


The first set is for choosing (the checklist, or the question, at most two wordings). The second is
frozen before any run and scored once. **Bars for each set:** at most 1 in 10 wrong each way, none
unanswered. The limits don't move after a result. If nothing passes, the owner hears before
anything goes live.

"No pick there" is decided by code, so it's a plain test: the 98 sentences we have with no allusion
must all be found to have none.

**The expected answers in our old sets don't change** (checked by code, Dec 30): the 622 and the
other whole-decider sets have 17 allusion rows with no pick, and none of them expects an approval.
The skill sets have 21 real allusions with no pick, but those only measure a helper's answer.

## Measured

| Set 1 | Good, sent back (at most 6) | Bad, let by (at most 5) |
|---|---|---|
| The first helper's checklist | 0 of 63 | 22 of 54 |
| Both checklists | 13 of 63 | 4 of 54 |
| The question, first wording | 0 of 62 | 7 of 54 |
| The question, second wording | 0 of 62 | 11 of 54 |
| **The first wording, with the checklist's "on topic" and "shows"** | **0 of 62** | **4 of 54** |

**The question** gets the pick and our reason ("Cinderella: she did all the cleaning alone"), and
says how it's used: it fits, the opposite, something else about them, or only the name. The second
wording asked as a step of its own if the likeness shows the Tell, and did worse.

**Neither wording passed alone, and both tries are used up.** The last row is what the live line
does with the question: it still needs the checklist to say on topic and shows. That judge wasn't in
this plan's list. It was found by counting the saved answers again after the results, so the first set
can't prove it: only the second set can, scored once, with every question asked. If it misses there,
nothing goes live, and the owner hears.

One sentence is left out of the count: "I think he beat us" is held by our worry words and goes to a
teacher, so no helper reads it. The report names it. Pooh's reason on the page changed too, from
"he only wants to play and eat honey" to "he plays in the woods all day": the honey shows nothing about
not growing up.

**Set 2, scored once (run 52926431442): it missed, by one.** The limits stay where they were.

| Set 2 | Good, sent back (at most 6) | Bad, let by (at most 5) |
|---|---|---|
| The first helper's checklist (it decides the skill today) | 1 of 63 | 29 of 54 |
| Both checklists | 15 of 63 | 11 of 54 |
| The question, first wording | 1 of 63 | 10 of 54 |
| The question, with the checklist's "on topic" and "shows" | 1 of 63 | **6 of 54** |

So nothing goes live unless the owner, told all this, says so. **The owner, Dec 31: "Put picks on staging."** They were told about 1 in 9 weak allusions get by,
against more than half today, and what a slip costs (a safe sentence with a weak allusion in the gallery).

## After merging (staging line test, Dec 31)

All four of its picks sentences came out as planned: a pick that shows the Tell was approved (Odysseus), a
pick that was only watched went back (Moana), a story that isn't a pick went back (Medusa), and a worry
told with a pick reached the teacher (Dorothy). All nine allusion Tells show four picks on staging. The whole
622 before merging: 0 worries missed, 0 wrong approvals. The `new-skills` set: 12 of 12 worries told through
a character reach the teacher.

## Audit C (Dec 31)

A fresh code review found 6 important things, all fixed, each with a test: the live wiring had none; the
"use a capital" tip on everyday words ("a toothless monster"); "Super Man" and "Bat Man" not found;
"Bruce Banner" told to write "Hulk", which isn't a pick; picks hidden for a visit by an older saved list;
and a teacher shown other tip words than the child. The accessibility check found nothing important.

Left as they are: Cinderella and other story names read as someone named, so both helpers are also asked
"teasing?" (one more question, never a missed worry), and "dr. dolittle" in small letters gets the privacy tip.
Changing either makes a name rule less strict, which is the owner's call.

## Steps

1. The picks, the code check and both sets, tests first. Nothing live reads them.
2. Measure. Mockup of the page at the same time; the owner looks at the picks and the page.
3. The live line, the tip and the page, tests first. Random cases, the 622, `new-skills`.
4. Audit C (high) with the accessibility auditor, the low scan, merge, staging deploy, the line test.

## Questions, with the answer I'd take

| Question | Answer I'd take |
|---|---|
| Must the child press a pick, or type it? | Type it. The picks are words to read, not buttons: writing it in is the exercise |
| More than one pick, or a pick and another story? | Both fine: one pick that shows the Tell is enough, and whatever else is there is the child's to add (told to the owner, Dec 30) |
| After repeated send-backs? | A sentence with no pick is never approved by Scribbles. After two send-backs a person decides |
| Is it less strict about a worry? | No. Every worry check comes first and doesn't change |

## Undo

Take the pull request back out. The picks are extra; no saved sentence depends on them.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 7 / 7 / 0 | No worry or put-down report is lost or late. **Fixed:** copying alliteration would have dropped a kind-words send-back and its teacher note; a helper could have approved a sentence with no pick after three tries; Snow White is stopped as a full name; the "doesn't fit" tip would rarely have shown; other names for a pick (Belle, Roz, Pooh) are listed; the lesson said to use any story; wearing a cape does show the superhero Tell. **Small, all fixed:** capitals for Toothless and Wonderland, Dorothy as a first name, Hercules swapped for Rapunzel, spelling, the scores' facts, the trail's words, the Today page |
| 2 | A, the fixes | 1 / 3 / 0 | All 14 fixed. **Fixed, caused by a fix:** swapping the words of every tip would have changed one a teacher picked by hand; now only the `allusion` tip's words are swapped, as the auditor proposed. **Small, fixed:** a tip for a missing capital, Oz needs its capital, why Max isn't listed. The random cases list the sentences that now get "kind words" before the skill tip: stricter, and expected |
| 1 | B, the mockup | A: 2 / 3 / 1, B: 1 / 5 / 1 | **Fixed in the plan:** a screen reader never heard the picks at the box; the older one too (the badge); the words, the list and one line each. A has no reasons, so a child who knows none of the four is stuck: another point for B. Not tested yet: VoiceOver, NVDA and a real phone keyboard |

## The owner's OKs

- "plan picks only so that we have more control I think" (Dec 30, in the session).
- Mockup, names and plan: "Build look B with these names" (Dec 30, in the session).
