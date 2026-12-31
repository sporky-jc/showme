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

| Tell | Picks |
|---|---|
| My mom is weak in the knee whenever she sees a mouse. | Superman, Achilles, Scooby-Doo, the Cowardly Lion |
| My sister talks to every animal she meets. | Dr. Dolittle, Snow White, Mowgli, the Wild Robot |
| The trip home took much longer than we planned. | Odysseus, Dorothy, Moana, Nemo |
| She made friends with a scary-looking monster. | Beauty and the Beast, Shrek, Toothless, the Wild Things |
| She found a hidden door behind the bookcase. | Narnia, Wonderland, Hogwarts, the Batcave |
| She had to clean up after the whole party by herself. | Cinderella, WALL-E, SpongeBob, Hercules |
| My little sister thinks she is a superhero. | Wonder Woman, Superman, Spider-Man, Batman |
| My little cousin never wants to grow up. | Peter Pan, Bluey, Baby Yoda, Winnie the Pooh |
| My uncle is grumpy about the holidays. | Scrooge, the Grinch, Squidward, Oscar the Grouch |

Old and new on each, so most children know one or two. None is a common first name by itself. Each
has a few words on why it fits ("Cinderella: she did all the cleaning alone"), so a child who
doesn't know one isn't stuck, and a few other ways to write it that count too ("kryptonite" for
Superman, "Achilles' heel", "Neverland", "Doctor Dolittle", "Grogu").

## What changes

1. **The list:** each allusion Tell in `backend/public/tellList.ts` gets `picks`: name, why it fits,
   other ways to write it. The Tell's own words, id and key don't change. The website's copy is sent
   the name and the why (`contract/api.ts`, optional, so an old saved list still reads).
2. **The Write page** shows them under the badge "This Tell asks for an allusion", for a new
   sentence and an edit. How it looks: a mockup, which the owner picks.
3. **Is a pick there?** Code, whole words, any capitals (`techniques.ts`). None: it goes back, as
   alliteration does today ("no" from the code, after every worry, private-details and kind-words
   check, never for a child's report of a put-down).
4. **Does it show the Tell?** First choice: no new question. The first helper's checklist already
   says if a sentence shows its Tell and uses its skill. If that misses the bar, one small question
   to the same helper, only where a pick was found: how is this like Cinderella, and does that show
   the Tell? The order is fixed now: the first that passes is used.
5. **The tip** uses the Tell's own picks, the way a story's full name does today (`storyNames.ts`):
   none there: "Use one of these: Cinderella, WALL-E, SpongeBob or Hercules."; there but it doesn't
   fit: "Show how it's like Cinderella. What is the same?"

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
| No pick is stopped by our own rules (private details, unkind words, spelling) | A test writes every pick and other spelling into a sentence and runs the rules and writing checks | |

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
| A pick that doesn't | 45, 5 a Tell: only watching or wearing it, a pet or friend with the name, the wrong thing about the story, the opposite of the Tell |

The first set is for choosing (the checklist, or the question, at most two wordings). The second is
frozen before any run and scored once. **Bars for each set:** at most 1 in 10 wrong each way, none
unanswered. The limits don't move after a result. If nothing passes, the owner hears before
anything goes live.

"No pick there" is decided by code, so it's a plain test: the 98 sentences we have with no allusion
must all be found to have none.

**The expected answers in our old sets change with the rule:** an allusion that isn't a pick was
"approve" and is now "send back". Those rows are marked by the code check alone, listed in the pull
request, and changed in a commit of their own before the run. No other row's answer moves.

## Steps

1. The picks, the code check and both sets, tests first. Nothing live reads them.
2. Measure. Mockup of the page at the same time; the owner looks at the picks and the page.
3. The live line, the tip and the page, tests first. Random cases, the 622, `new-skills`.
4. Audit C (high) with the accessibility auditor, the low scan, merge, staging deploy, the line test.

## Questions, with the answer I'd take

| Question | Answer I'd take |
|---|---|
| Must the child press a pick, or type it? | Type it. The picks are words to read, not buttons: writing it in is the exercise |
| After three send-backs for the skill? | As for alliteration today: the code's "no" stands, and a person decides |
| Is it less strict about a worry? | No. Every worry check comes first and doesn't change |

## Undo

Take the pull request back out. The picks are extra; no saved sentence depends on them.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- "plan picks only so that we have more control I think" (Dec 30, in the session).
