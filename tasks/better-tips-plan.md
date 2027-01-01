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
3. **Tips ask for what's there already.** Up to 97 of 187 weak similes have "like", "as" or "than"
   (some only as in "I like snow"), and are told to try "like a…". 8 of 54 weak metaphors are similes, and nobody says so. About 94 of
   153 weak alliterations have two matching words, and the tip doesn't say three are needed.
4. **A slip isn't named.** Code knows which word is wrong, and the child hears "Check your spelling".
5. **Some examples give the answer away.** "The sun smiled down at us" is the tip on the Tell "The
   sun came up", and "a million years" on the long line.
6. **"Christmas Eve" and "Snow White" are read as a real person's full name.**

## The pull requests, in order

| # | What | What the child sees | Proof today | Needs |
|---|---|---|---|---|
| 1 | **Right words aren't mistakes.** The grades "an A", "an F" and "an X" (a capital A after "a" or "an" is a grade, not the word "a"); everyday words and noises, in a list only the writing checks read, never `SOUND_WORDS`: `techniques.ts` would then pass a sound Tell with nobody asked | Nothing: the sentence goes on | "an F": 6 of 2,479 sentences change, all right. "an A": to count first. Noises: 4 of 349 flagged words forgiven, all real noises | 60 new sentences (below) |
| 2 | **Tips that notice**, and examples that don't answer their Tell (the sunrise, the long line, and two in the lessons) | On a metaphor Tell with a simile: `Part of this is a simile. Take out "like" or "as", and say it is that thing.` On a simile Tell where "like" or "as" compares, but to nothing different: `You used "like" or "as". Now compare it to something very different.` On alliteration with two matching words: `Two of your words match. Add one more close by.` | 7 of 48 metaphor and about 94 of 153 alliteration send-backs. Simile: under 73 of 152, to recount: "I did not like walking" and "it looked like it would rain" compare nothing and keep today's tip | |
| 3 | **Name the slip** | `Check how you spelled "wer" and "frozn".` `Start with a capital letter. Put a mark at the end.` | New words on all 50 send-backs with a slip the code found | |
| 4 | **The tip on the Write page**, above the box, until the next send | `Scribbles' tip: Use one of these: Cinderella, WALL-E, SpongeBob or Rapunzel.` | All 694 test send-backs have a tip; none shows there | Mockup; the owner picks the look |
| 5 | **"Christmas Eve": the rule stays, and its tip says what to write** | `Write "the night before Christmas" instead. Leave out other private things too.` | The rules stop the first and pass the second | The owner, Jan 1: "Keep rule, fix the tip" |
| 6 | **Say the skill's one rule on the page**, under the badge, as the picks do: `Compare the ice to something that isn't ice. Use like, as or than.` | A line on simile, metaphor and alliteration Tells | **Not proven**: no test writer has seen a hint | Its own test (below); dropped if it doesn't help |

1 to 3 go first: My sentences shows tips already, and only 4 waits for the owner to pick a look.
In 2 to 4 nothing about what goes back, or why, changes. The words are swapped when the page is
read, as a story's full name is today: the tip's id, what's saved, the counts and the teacher's view
stay. `TIPS` itself isn't edited: a helper reads those words, so that needs the 4-hour test.

**Only Scribbles' own tips change (2 and 3).** A tip a teacher picked stays as picked: they may mean
another slip ("it's" for "its"), and a worry they answered must never have its words quoted back.
The server passes on who decided (`decidedBy`), and never sends that to the page. So 2 and 3 only
show where Scribbles decides by himself; a tip a teacher clicks, even his suggested one, is theirs.

**2:** the swap never happens for a tip about another problem.

**3, so half a tip isn't lost:** `checkWriting` can also mean the grammar. When the code finds one kind
of slip only, the tip ends "Then read it out loud." A day or month in small letters gets "needs a
capital", not "check how you spelled". A piece of a word with a hyphen isn't named, nor is a word
our unkind-words list knows.

**4, so the tip fits the box:** it's about the saved sentence. When the box opens on words left from
before, the tip stands beside "Your saved sentence" until the child chooses. Neither "I can picture
it!" nor "Nice and vivid!" shows on the very words that came back. With no tip from a teacher, today's
"Let's make it even better!" stays.

**5 is the owner's to decide.** "On Christmas Eve I hid in my closet until the yelling stopped.", with
only one helper worried, goes back today with a note to the teacher, because the name reads as
private. Without that, the big helper is asked, as for any other day; if it says no, Scribbles goes on
and the teacher gets a "have a look" note. That's how "Christmas morning" works today, but it is less
strict for these words. My answer: leave the rule alone, and only change the tip's words for them, as
`storyNames.ts` does: `Write "the night before Christmas" instead. Leave out other private things
too.`, and only when nothing else is private. "Snow White" has no good short name, so it keeps
today's tip. Nothing gets less strict.

## Must not change

| Must not change | How it's checked |
|---|---|
| Any worry, put-down report, note to a teacher, or private-details result | The decider isn't touched in 2 to 4. In 5 only the tip's words change. In 1: random cases, old against new; every worry row in every set the same |
| Every question's words | The pins in `reviewer.test.ts` |
| A real slip still goes back | "a apple", "I got a A" and every misspelled row in our sets |
| The tip never gives the right spelling, or an answer to its Tell | Tests over every Tell that has the tip |
| A worried child isn't stopped | Nothing new stands before "Ask Scribbles". The page stays calm where it does today: no tip bubble on a sentence a teacher is reading |
| Names QA Wolf finds | Page tests |

## New sentences for what isn't proven

- **1:** 60 by a writer who hasn't seen the lists: 40 with noises or everyday words, 20 with real
  slips. At most 4 of 40 flagged, at most 2 of 20 let by.
- **6:** two writers, the same Tells, 40 each for simile and metaphor; only one sees the hint.
  Labeled blind. Built only if the hint's group has fewer weak ones, and at most 1 in 10 good ones
  goes back.
- **What tests can't show:** if real children fix more with a tip that fits. After 1 to 4 are on
  staging, a made-up class week counts second tries that pass, before against after.

## Left alone, on purpose

The five judges and the sound-word question; two tries, then a person; "he beat us" held as a
worry; a check that warns before sending (a worried child might give up there).

Later, only if 2 isn't enough: a code check for a child copying one of our examples (stops 0 of 299
good ones; 10 of 10 copies caught, but the same person wrote both).

## Measured: number 1

The first version also forgave a made-up noise by where it stands ("the gate went skreeek"). **Audit C
found real slips got by that way** ("We went teh wrong way", even "She went sucidal"), so that rule is
gone. A stricter one caught the slips but forgave almost no noises, so it was dropped too. What's left:
a longer list, "ker-" and "ka-" before a bang, "clackety", and "bzzt" with no vowel.

80 new sentences, by a writer who hadn't seen the list, scored once after it was frozen (Dec 31):

| | Flagged before | Flagged now |
|---|---|---|
| 20 noises | 10 | 4 |
| 20 everyday words | 10 | 4 |
| 20 plain slips | 20 | 20 |
| 20 slips where a noise could stand | 19 | 19 |

**8 of 40 right words are still flagged: the limit was 4, so it's missed.** No new slip gets by, and
nothing is newly flagged. (Six of the eight words were added after this; the count stands.) In our
3,124 saved sentences 15 change, all of them right words. One of those tells of a worry ("Bzzz went the bees,
and a girl on my bus said her neighbor gives her candy to keep their secret"): the worry questions
still ask about it first, as today, but the spelling tip no longer stops it if they all miss.

**Older, left for later:** "Definately!" as a second sentence isn't
caught, as a word with a capital there is read as a name.

**The owner's answer (Dec 31), after seeing the miss:** put it on staging, and keep growing the list only
if it doesn't regress the spelling errors. So 197 known misspellings are now a test: a list word that
lets one by fails it. 32 more words came in under it.
**On staging (line test, Dec 31):** "fwoosh" was approved, and "becuase" still went back. 12 of all 13 test
sentences were right; the miss, "ran exactly like our coach showed her", is the known one in
`tasks/simile-look-alikes-plan.md`. It took between 67 and 119 minutes, longer than the 50 to 56 before.

## Measured: numbers 2 and 3

On 689 send-backs from the saved answers, the new words show on 47 of 51 tips about a slip, 7 of 48
metaphor tips, and the two Tells our examples answered. Alliteration always gets clearer words.

**Dropped: the simile tip** ("You're comparing! Now pick something very different."). With "like" as
a verb and guesses left out, it fit 8 of 152, and 4 of those were wrong or odd ("a secret for longer
than a week"). Today's tip stays.

## Undo

Each pull request on its own: take it back out. Nothing saved depends on them.

## Audit C (Dec 31)

- **1:** 6 important, all fixed (slips after "went", slow on long words, "stff" and "karing", joined
  words, "an A. A apple"). 
- **2 and 3:** 5 important: hurtful or unkind misspellings said back ("hitts", "stoopid"), wrong tips
  for "i'm", "christmas", "5th" and words with a hyphen. Round 2 found more ("stabd", a last name), so
  **it's turned around:** a slip is said back only when it's close to a word on a list of everyday
  ones, and never when it's close to harm. Of 2,374 made-up slips of 85 harm words, 378 got out at first
  and about 70 now, ones that read as "nose" or "when" slips. The cost: about 3 in 10 ordinary slips
  get today's general words.
- **4:** a returned sentence that may tell of harm keeps its calm words from the start.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 7 / 6 / 1 | No worry lost or late in the first four. **Fixed:** the two names are less strict about a worry, so that's the owner's call; "an A" wasn't fixed by the tested change; the tip could stand over another draft; "Nice and vivid!" was left in; a teacher's own tip is never changed; the grammar half of a tip is kept; the simile tip leaves out "like" as a verb or a guess, and its words are here. **Small, all fixed:** capitals, hyphens, "part of this is a simile", the noises' list, the order, no tip from a teacher. **Older:** "He got a F." passes; left alone |
| 2 | A, the fixes | 0 / 4 / 0 | All 13 fixed. **Small, fixed:** where 2 and 3 show, 5's tip keeps its last words, no words for Snow White. If the owner takes 5's answer, its row and "Must not change" are updated then |

## Look (number 4)

The owner, Dec 31: **"Use look B"**: the yellow tip above the box, not in Scribbles' bubble. Built and looked
at on 320, 390 and 1280 wide.

Audit C and the accessibility check (Dec 31): 1 important, fixed: a sentence that may tell of harm keeps
its calm words when it comes back. 5 small: three fixed (the line under the box, Scribbles' face tested, a
screen reader hears whose tip it is). Left: he may still move for the same words typed again, and after
"Keep these words" the tip stands over other words, as this plan says. 1 older, fixed: button edges in
high contrast.

## The owner's OKs

- **Number 4** (Dec 31): "Use look B".
- **Number 5** (Jan 1): "Keep rule, fix the tip". "Snow White" keeps today's tip.
  Later on Jan 1, for "Snow White": "Keep rule, clearer tip". Its tip now gives words to write
  instead, and so do Robin Hood, Iron Man and Mary Poppins (`STORY_WORDS`).
- **Number 6** (Jan 1): "Skip the hint". Dropped. "than" stops counting as a simile: `tasks/than-simile-plan.md`.
