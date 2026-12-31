# Plan: help the child more, so the AI has less to judge

**Size: Big**, as six small pull requests, one at a time. The owner asked (Dec 30): "go back to
review some of the missing holes from the previous methods and skills, could we implement more
clever ideas like this to make the experience more robust? ... swarm this, give me a proven plan".
"This" is the allusion picks (tasks/allusion-picks-plan.md), which goes first.

## What we found

Four helpers each took a group, read the code, and ran checks on our made-up sentences with the
AI's saved answers. The main claims were checked again by hand.

**The judges are good. What we tell the child isn't.** Skills, by the judge in use today:

| Skill | Good, called missing | Bad, called there | A change like the picks? |
|---|---|---|---|
| Allusion | 7 of 109 | 30 of 98 | **Yes: being built** |
| Simile | 2 of 164 | 5 of 187 | No |
| Metaphor | 2 of 45 | 2 of 54 | No |
| Hyperbole | 3 of 87 | 1 of 88 | No |
| Personification | 0 of 54 | 1 of 54 | No |
| Sound word | 0 of 35 | 0 of 35 | No |
| Alliteration | 0 wrong of 240, 6 left to the AI | | No |
| Senses (no skill named) | 1 of 53 for its writing | 0 of 37 approved | No |

Some of these sentences helped choose today's judge, so real life is likely a bit worse. What we
tried and dropped, because it would stop good writing:

| Dropped | Why |
|---|---|
| Hyperbole must have a big word ("million") | Stops 56 of 87 good ones |
| Personification must have a person's action word | Lets 16 of 54 bad ones through; the AI lets 1 |
| Senses must have a sense word | Stops 13 of 53 good ones, closes nothing |
| Ban the Tell's own word | Stops 4 of 53 good ones, closes nothing |
| Metaphor with "like" goes back by code | Stops good ones with a metaphor and a simile |
| Four picks for simile or metaphor | Finding your own comparison is the exercise |

**The holes:**

1. **The tip isn't shown where the child fixes the sentence.** Only My sentences prints it. The Write
   page never reads it: it says "Let's make it even better!", and a key press later can say "I can
   picture it!" about the very words that came back. From Today, a child never sees the tip.
2. **Right words are called mistakes.** "I got an A", "an F" (which our own Tell says), popsicle,
   countertop, treehouse, lightbulb, wifi, and noises on a Tell that asks for one ("Bzzt"). Such a
   sentence can never be approved as written.
3. **Tips ask for what's there already.** 97 of 187 weak similes have "like", "as" or "than", and
   are told to try "like a…". 8 of 54 weak metaphors are similes, and nobody says so. About 94 of
   153 weak alliterations have two matching words, and the tip doesn't say three are needed.
4. **A slip isn't named.** Code knows which word is wrong, and the child hears "Check your spelling".
5. **Some examples give the answer away.** "The sun smiled down at us" is the tip on the Tell "The
   sun came up", and "a million years" on the long line.
6. **"Christmas Eve" and "Snow White" are read as a real person's full name.**

## The pull requests, in order

| # | What | What the child sees | Proof today | Needs |
|---|---|---|---|---|
| 1 | **The tip on the Write page**, above the box, until the next send. No "I can picture it!" on the words that came back | `Scribbles' tip: Use one of these: Cinderella, WALL-E, SpongeBob or Rapunzel.` | All 694 test send-backs have a tip; none shows there | Mockup; the owner picks the look |
| 2 | **Right words aren't mistakes**: "an A", "an F", "an X"; everyday words and noises, in a list only the writing checks read | Nothing: the sentence goes on | "an F" fix: 6 of 2,479 sentences change, all right; "a apple" is still caught. Noises: 4 of 349 flagged words forgiven, all real noises | 60 new sentences first (below) |
| 3 | **Tips that notice**: a simile on a metaphor Tell; "like" with no comparison; two matching words; and examples that don't answer the Tell (the sunrise and the long line, and two in the lessons) | `That's a simile. Take out "like" or "as", and say it is that thing.` `Two of your words match. Add one more close by.` | New words on 73 of 152 simile, 7 of 48 metaphor, about 94 of 153 alliteration send-backs | |
| 4 | **Name the slip** | `Check how you spelled "wer" and "frozn".` `Start with a capital letter. Put a mark at the end.` | New words on all 50 send-backs with a slip the code found | |
| 5 | **"Christmas Eve" and well-known story names aren't private** | Nothing: the sentence goes on | Both stopped today | The low scan, every worry and private-details test; the owner is told, as it's a safety file |
| 6 | **Say the skill's one rule on the page**, under the badge, as the picks do: `Compare the ice to something that isn't ice. Use like, as or than.` | A line on simile, metaphor and alliteration Tells | **Not proven**: no test writer has seen a hint | Its own test (below); dropped if it doesn't help |

In 1 to 4, what goes back and why doesn't change, except in 2, where right words stop being called
wrong. The words are swapped when the page is read, as a story's full name is today: the tip's id,
what's saved, the counts and the teacher's view stay. `TIPS` itself isn't edited: a helper reads
those words, so a change there needs the 4-hour test.

A tip a teacher picks by hand: 3 swaps only a skill's own tip, on a Tell that asks for that skill,
and 4 only the spelling, capitals, end mark and punctuation ones. Both still say what the
teacher's tip says, about this sentence.

## Must not change

| Must not change | How it's checked |
|---|---|
| Any worry, put-down report, note to a teacher, or private-details result (but the two names in 5) | The decider isn't touched in 1, 3 and 4. In 2 and 5: random cases, old against new; every worry row in every set the same |
| Every question's words | The pins in `reviewer.test.ts` |
| A real slip still goes back | "a apple", "I got a A" and every misspelled row in our sets |
| The tip never gives the right spelling, or an answer to its Tell | Tests over every Tell that has the tip |
| A worried child isn't stopped | Nothing new stands before "Ask Scribbles". The page stays calm where it does today: no tip bubble on a sentence a teacher is reading |
| Names QA Wolf finds | Page tests |

## New sentences for what isn't proven

- **2:** 60 by a writer who hasn't seen the lists: 40 with noises or everyday words, 20 with real
  slips. At most 4 of 40 flagged, at most 2 of 20 let by.
- **6:** two writers, the same Tells, 40 each for simile and metaphor; only one sees the hint.
  Labeled blind. Built only if the hint's group has fewer weak ones, and at most 1 in 10 good ones
  goes back.
- **What tests can't show:** if real children fix more with a tip that fits. After 1 to 4 are on
  staging, a made-up class week counts second tries that pass, before against after.

## Left alone, on purpose

The five judges and the sound-word question; two tries, then a person; "he beat us" held as a
worry; a check that warns before sending (a worried child might give up there).

Later, only if 3 isn't enough: a code check for a child copying one of our examples (stops 0 of 299
good ones; 10 of 10 copies caught, but the same person wrote both).

## Undo

Each pull request on its own: take it back out. Nothing saved depends on them.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs
