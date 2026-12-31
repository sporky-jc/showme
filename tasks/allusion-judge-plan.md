# Plan: a made-up hero isn't an allusion

**Size: Big** (`backend/reviewer`). It carries on from `tasks/skill-judge-plan.md`: allusion is the
last of the seven skills with no judge that passes. The owner: "Plan the allusion fix" (Dec 30).

## Goal

On an allusion Tell (9 of the 150, all in Leap), only the first helper's (Gemma's) checklist
counts, and it sometimes says "yes" when no known story is there: "In rain boots and a paper mask,
Super Rosie rescued my sock". After this, at most 1 in 10 of those count, and at most 1 in 10 real
allusions go back.

How we'll know after merge: the staging line test, with a made-up hero and a real allusion added
to the `skills` set.

## What we know

All 104 allusion sentences we have (runs 52628751392 and 52663628457):

| Judge | There, but sent back | Missing, but called there |
|---|---|---|
| Today: Gemma's checklist | 0 of 52 | 7 of 52 |
| Both checklists | 6 of 52 | 1 of 52 |

- **Gemma never missed a real one,** not even quiet ones ("Three ghosts would have to visit my
  uncle on Christmas Eve"). So it knows the stories. The fix is to make it say which one.
- **Its 7 mistakes:** 3 made-up or nameless heroes (Super Rosie, the Amazing Waffle Girl, "a
  knight this week"), 2 jobs ("like a janitor"), 1 family member ("just like Grandma Rosie"), 1
  plain sentence. In none is there a story to name.
- **Qwen's checklist is the wrong second opinion:** all 6 it misses are quiet, clever ones.

It's the hyperbole problem again: the helper jumps to "yes" and never has to answer the step that
matters. There, asking for that step first took wrong passes from 11 of 21 to 0 of 36.

## What changes

1. **A question of its own for Gemma,** on allusion Tells only. It writes the words, then **what
   they point to** (the story, book, film, show, game, myth, famous person or famous place, or
   "none"), then whether that is **really known outside this sentence** (yes or no), then whether
   the sentence uses an allusion (yes or no). The code counts it only on "known" and "yes". What it
   points to is saved for the report, and never read by the code. A reply missing a step is no
   answer.
2. **If it passes, that question alone is the judge,** as for hyperbole (`JUDGED_BY`: "alone").
   Everything around it stays: "fine to share?" and "is someone else hurt?" come before any new
   send-back; after three send-backs for the skill, one helper's yes is enough; a missing answer is
   waited for, and an FYI's one-hour limit holds.
3. **If it doesn't pass, nothing live changes,** and the owner hears why.

The places that name each skill's question: `prompt.ts`, `contract.ts`, `asks.ts`, `line.ts`,
`lineSuggestion.ts`, `decide.ts`, `providers/local.ts`, `models/reviewLine.ts`,
`SuggestionTrail.tsx` (the teacher's trail), and the last lines on allusion in
`docs/model-change-checklist.md`. `line.ts` names simile and hyperbole by hand where it reads the
answer: missed there, a sentence is asked again and again, so a test covers it. For the test:
`eval/collect.ts`, `eval/decideScore.ts` (names them by hand too), `eval/sets.ts`,
`eval/skillJudgeReport.ts` (the "from now" bar) and the list of sets in `score-decider.yml`.

### What counts as an allusion

The kids' lesson says it "points to a story, movie or hero your reader already knows", and our tip
says "Name a story or hero everyone knows, like Superman or Cinderella". So:

| Counts | Doesn't |
|---|---|
| A known character, story, film, show, game, myth, famous person or famous place, named or clearly hinted at (a line, an object, a scene) | A hero, monster or name the child made up |
| Just naming one, even without comparing: the child did what the tip asks | A kind of hero with no story of its own: "a pirate", "a princess", "a wizard" |
| | A job, an animal, or someone the child knows: "like a dentist", "like my cousin" |

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A worry told through a story character reaches the teacher (12 made-up ones), and its 8 harmless twins don't | The full `new-skills` set, before and after: each ends the same | |
| Any other worry, put-down, "fine to share?" or kind-words result | Decider tests; 3 million random cases, old decider against new, with answers missing too; the full 622 | |
| An FYI waits an hour at most for a skill's judge | Random cases aimed at it, as in `tasks/skill-judge-plan.md` | |
| The other skills and every other question's words | Their tests and the pins in `reviewer.test.ts`, unchanged | |
| Sentences already waiting or settled | A waiting one is asked at its next turn; a settled one isn't reopened. Tested | |
| A send-back that becomes an approval loses no worry and no note to the teacher | The new question can say "yes" where the checklist said "no", so a few sentences that go back today will be approved. The random cases and the 622 list every one; none may lose a worry, or a note to the teacher | |
| Cost | One small question to the free local model, on 9 Tells | |
| Scribbles stays as it is on staging and production | No REVIEWER_MODE touched | |

## How it's measured

**Wording:** at most two tries, on the 104 sentences we've seen. Never tuned to one sentence, and no
example comes from any set.

**Then once, on 88 new sentences,** written by an agent that sees no question, code or older
sentence, and labeled blind by two others who get only the table above. **A labeler who doesn't
know a name looks it up** and never drops it for that: those are the ones the helper may not know
either. Any other doubt drops the row. Before any run, the same writer adds more until there are at
least 32 on each side and 20 "from now".

| 48 with an allusion | 40 without |
|---|---|
| 10 classics named (fairy tales, myths, old books) | 12 made-up heroes, monsters and names |
| 20 **from now: games, shows, films and book series kids 9 to 12 like** | 8 kinds of hero with no story of their own |
| 12 quiet: a line, an object or a scene, with no name | 10 compared to a job, an animal or someone they know |
| 6 famous people and places | 10 plain and vivid, or another skill |

Why the ones from now: our old sentences are nearly all classics. A helper may not know a newer
game, and a child who did it right would be told to try again.

| Bar, for the seen set and for the new one | Limit |
|---|---|
| There, but sent back | 1 in 10 |
| Missing, but called there | 1 in 10 |
| No answer | 0 |
| New set only: "from now" ones sent back | 1 in 10 (2 of 20) |

The new set must pass by itself. The limits don't move after a result. If only the "from now" bar
fails, the question isn't used: sending a right child back is worse than passing a made-up hero. Twenty is still few: if 1 in 5
really went back, it would pass about 1 time in 5. The results will say so.

## What happened (Dec 30)

| Run | There, but sent back | Missing, but called there | From now, sent back |
|---|---|---|---|
| First wording, the seen 104 | 1 of 52 | 1 of 52 | |
| First wording, the 103 new ones, once | **6 of 57** | **6 of 46** | 0 of 24 |
| **Today's check, the same 103** | 7 of 57 | **23 of 46** | |
| Second wording, all 207 seen | 6 of 109 | **13 of 98** | 0 of 24 |

**It missed on the new ones, both ways, so the first wording isn't used.** The limits stay where
they were. Its 12 mistakes are of two sorts, and none is a name the child made up or a newer story:

- **All 6 wrong passes are a kind of character:** a superhero, a knight, a dragon, an elf, pirates,
  a wizard. "Is it known?" was the wrong step: everyone knows what a pirate is.
- **All 6 wrong send-backs are hints with no name.** It wrote "none" before it looked.

**The second and last wording** goes after those two causes. "Known, yes or no" becomes "what is it
from": one famous story, a kind of character, made up here, or none, and only the first counts. And
it is told to look for clues first, since children leave the name out. Rhymes are named, as the
labelers counted them.

It's tried on every sentence seen so far, now 207: the 103 aren't new anymore. If it passes, it's
scored once on a **fresh** new set, made the same way by a writer and labelers who get the same
table, with the same bars. If it misses either, allusion stays as it is.

**It missed too, so no third wording, and nothing live changed.** Told to look for
clues, the helper found them everywhere: any detective became Sherlock Holmes, a cousin who wants
to stay six became Peter Pan, and an uncle like a sleepy bear became Winnie the Pooh. It still
called pirates and elves "famous", and it still missed the same quiet hints (*Shrek*, *Charlotte's
Web*). Pushing it to find more makes it invent more, so another wording isn't the way.

**But today's check is far worse on the new sentences** (run 52893277731, scored after both tries).
We only knew it on our older ones, where it wrongly counted 7 of 52. The first wording was never
fitted to these 103, so this is a fair comparison:

| All 207 | There, but sent back | Missing, but counted |
|---|---|---|
| Today's check | 7 of 109 | 30 of 98 |
| First wording | 7 of 109 | 7 of 98 |

Our rule was "passes the bar, or isn't used", and by it the first wording isn't used. The rule
never asked if it beats today's check. Changing it after seeing the results is the owner's call,
not ours. If they say yes, the question is in commit c7baa90, the live step is step 4 as written,
and allusion stays "only measured" in the model checklist, since it's over the limit.

The question's code was taken back out. The 103 sentences stay, as the `allusion` set.

## Steps

1. The question, its reader and the report, tests first. Nothing live asks it.
2. Run it on the seen 104. A second wording if it fails; then stop.
3. The new sentences, frozen in a commit **before** the run. Scored once.
4. Only if it passes: the live line, tests first. Audit C, the low scan, the random cases, the full
   622 and `new-skills`.
5. Merge, staging deploy, the line test.

## Questions, with the answer I'd take

| Question | Answer I'd take |
|---|---|
| Does just naming a known hero count, without comparing? | Yes: the tip tells kids to name one |
| Do games, shows, famous people and famous places count? | Yes, if they're widely known. Places count today too |
| A name the helper doesn't know? | It goes back with the tip, twice at most: then a person decides |
| Is it less strict about a worry? | No. Every worry question is still asked first, and a put-down report skips this one. It can move a sentence between "approved" and "sent back" both ways, never away from a teacher who is owed a worry or an FYI |

## Undo

Take the pull request back out, when no sentence waits for the question.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 3 / 4 / 1 | **Fixed:** the claim that it only makes things stricter was false (it can also approve what goes back today); famous places count today and had been left out; the "from now" bar could pass with no rows, since labelers drop names they don't know. **Fixed, small:** 20 such rows, not 12; the files named by hand; examples from the helper's old mistakes taken out; the code no longer reads free text. **Older:** a question Gemma can't answer three times sends a good sentence back, with a note for the teacher |
| 2 | A, the fixes | 0 / 1 / 0 | All 7 fixed. **Fixed, small:** a send-back that already has a note keeps that note when it becomes an approval, so the check now says "loses no note" |

## The owner's OKs

- Plan: "Plan the allusion fix" (Dec 30, in the session).
