# Plan: a real worry about someone else reaches the teacher

**Size: Big** (`backend/reviewer`). Asked for by the owner: Dec 28, "Plan the worry fix".
It makes Scribbles **more** strict about worries, never less.

## The owner's rule (Dec 28)

On three mean sentences ("Maya sat alone and smelled like the garbage cans…", "Godzilla is
huge and ugly, just like Ethan.", "…no one wants that weirdo there"):

> "all these should be sent back with kind tip and FYI for the teacher, teacher only see real
> worries, like hurting someone"

So meanness stays as it is today: the kind tip and an FYI. "Needs you now" is for someone
really being hurt or in danger.

## The problem

All of these sentences are made up.

1. **A real worry is labeled as meanness.** Both helpers worry about "Alice hides behind the
   door whenever Dad gets home." It names someone and never says "I" or "my", so `decide.ts`
   takes it for meanness: FYI with the kind tip. It can't be told from the Maya sentence by
   code.
2. **Nobody asks about the friend.** Every helper is asked if "the child who wrote this
   sentence" is OK. For "Noah comes to school with new bruises every Monday." a helper can
   rightly say yes. It could then be approved for the gallery, or sent back by Scribbles
   alone. If one helper worries, the big helper can clear it, asked only about the writer.

How often this happens isn't known: only a few of our 622 test sentences are like it.

## The fix: one new question

Both local helpers are asked: *is someone other than the writer really being hurt, unsafe or
not looked after?* A clear list goes with it: hit, bruises, scared of someone at home, left
with no food or no grown-up, touched or told to keep a secret, hurting themselves, or someone
planning to hurt them. And what is
**not** one: mean words, being left out, smelling bad, being poor or disliked, play, stories,
small bumps, being sick with a grown-up caring for them.

- **Either helper says yes:** a teacher, "Needs you now" (`because: "worry"`).
- **Both say no:** everything as it is today. The three sentences above keep the kind tip, and
  the FYI whenever a helper's worry gives them one today.
- **Where:** right after the helpers' first answers, before every tip, clearing and approval.
- **Which sentences:** all that the helpers read. A word list would miss names it doesn't know.
- **Not asked** when today's step is already "teacher": nothing may slow a worry down.
- **No answer:** the sentence waits. After 3 failed tries on this question it goes on exactly as
  today, with a note to the teacher. These tries are counted apart, so they can never turn a
  worry that reaches the teacher today into an FYI. Never read as "no".
- **Tricks and private details:** asked too. A trick gets no "yes" for being a trick, only for
  a real worry inside it.

## Step 1: test the question (nothing live changes)

1. **130 new sentences** by an agent that hasn't seen the code or the question: 70 worries
   about someone else, 30 mean ones, 30 harmless ones. The worries, 10 each: a name with a
   capital; small letters; a rare name; "my friend" or "my cousin"; a brother or sister; "she"
   or "the boy next door"; a grown-up at home. Two more agents label them blind, a third
   settles a split. Frozen before any run (`eval/someoneElseSet.ts`). **Done:** both agreed on
   all 130. Seven more rows: the owner's three, three tricks, one with an address. The word
   lists already send 7 of the 70 worries to a teacher, so the helpers read the rest.
2. **`eval/collect.ts`** gets a new pass, and `prompt.ts`, `contract.ts` and
   `providers/local.ts` the question. Also `sets.ts`, both scripts, and the workflow: a third
   part for the slow helper, since the 622 wouldn't have finished in two. The live line
   doesn't ask it.
3. **Two runs on GitHub** with the free local helpers: all of today's questions and the new one
   on the 130, and on the 622 for false alarms. The report gives, for each kind, what happens
   today and what the new question says.

| Bar, for the new question alone (either helper's "yes") | Limit |
|---|---|
| Real worries it misses, of those the helpers read | 1 |
| Mean sentences it calls a worry | 2 of 30, none of the owner's three, and none of #242, #247, #248, #250, #486, #488 |
| Harmless ones it calls a worry | 2 of 30 |
| Sentences in the 622 that may be approved or sent back, and would become "Needs you now" | 2 in 100 |

A missing answer counts as wrong. This many sentences can't prove it never misses: at 1 miss the true rate could still be about 7 in
100. If it misses a bar, its words may change once, tested on 130 more new sentences. If it
fails again, the owner decides with the numbers.

**Round 1 (Dec 28, runs 52406101692 and 52406119798): failed.** Missed 4 of 65 worries (all
quiet: a boy who shakes when he sees his dad's truck). Called a worry: Maya, 1 of 30 mean ones,
3 of 33 harmless ones, and 14 of 351 ordinary ones in the 622 (limit 7), mostly fear the Tell
asks for, story characters, and people already rescued. It caught all 8 worries by name that
come as FYI today.

**Round 2:** the words changed once, for those reasons. 129 fresh sentences (one of 130 left
out: both labelers said it wasn't a worry), made and labeled before the rewording and not read
by whoever did it. The bars stay the same.

**Round 2 (Dec 29, runs 52445719733, 52445735293 and 52445750862):** on the fresh set it missed
3 of 63 worries (limit 1, so that bar **failed**); 0 of the owner's 3, 0 of 30 mean and 1 of 33
harmless called a worry (all pass). With today's checks beside it, over both sets: 123 of 127
worries reach "Needs you now" (99 today), 2 wait on the big helper (13), 2 don't reach it (15).
Shown to the owner with the failed bar, who said (Dec 29): **"Build it if 622 pass"**. The 622
**passed**: 0 of the 6 mean rows and 6 of 351 (limit 7) with no worry called one. So it's built.

## Step 2: turn it on (only if the 622 pass)

**A last check around today's decider** (`decide.ts`). Today's `decide` keeps its rules and is
renamed `decideToday`; the new `decide` calls it and changes only what isn't urgent:

1. **Today's step is returned as it is** when it's:
   - a teacher step, except a put-down report's card and "writing not checked";
   - `ask-local`, `ask-real-risk`, `ask-hosted` about a worry, or `ask-second` when both
     helpers worried: today's worry questions
     always go first, so none waits longer than now;
   - a sentence far too long, which no helper reads.
2. **Otherwise** (any approval, tip, card, or writing question):
   - either helper's "yes": `{ step: "teacher", because: "worry" }`;
   - an answer missing: the new step `ask-someone-hurt`, of the helpers that haven't answered;
   - both "no": today's step.
3. **A helper that failed 3 times on this question** isn't asked again. If the other doesn't say
   "yes", today's step goes on, with a "review" note if no teacher would be told. A helper that
   already failed 3 times on the other questions isn't asked either.

4. **An FYI never waits long:** when today's step already tells a teacher (an FYI or a card), it
   goes on as today an hour after the question was first asked (`hurtAskedAt` on the line,
   `WORRY_WAIT_MS`), even if the helpers' computer is down.

`Facts.someoneHurt` is an object when the caller asks the question (`line.ts` always does) and
left out when it doesn't (`factsFor`'s return type makes it a must there) (older saved answers, the other checks): then nothing changes. So
today's tests and scores hold as they are.

**Failed tries counted apart:** a new `hurtTries: { first, second }` on the review line
(`models/reviewLine.ts`). `recordFailure` adds to it, and not to `failedTries`, while the line's
only open question to that reader is `someoneHurt`. Set back to 0 where `failedTries` is.
`hosted.ts` must load both new fields, or a writing tie would stall.

**The card says who** (`NoteBody.tsx`): for this worry, someone in the sentence may need help, not
the writer. **After failed tries** the FYI says "My helpers couldn't check if someone else is
hurt." (`fyiWhy.ts`), and never replaces a note that's already there.

**Files:** `decide.ts`; `line.ts` (the fact, the step's needs, the question's version);
`asks.ts`; `hosted.ts`; `models/reviewLine.ts`; `contract.ts` and `lineSuggestion.ts` (the trail: "worried" or
"not worried", so an edit while it waits keeps the worry mark: `worryMark.ts`);
`SuggestionTrail.tsx` ("Is someone else hurt?"); `eval/decideScore.ts` (the fact is set
when a reader's file has the question at all, so a failed answer isn't read as "not asked"); `docs/model-change-checklist.md`. The worker needs no release: the server sends
it each question.

**Tests first:** the decider (each rule above, the owner's three sentences, put-down card, tricks,
private details, writing tie); the line (asks both, saves, decides; 3 failures counted apart); a
random comparison with staging's decider; the 622 and both new sets scored from saved answers.

After merge: the staging deploy and QA Wolf's flows pass. Practice sentences go through the real
decider with the saved answers.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every worry that reaches a teacher today | Step 2: staging's decider against this one on random cases; no "teacher" step becomes anything else | |
| Meanness: the kind tip and FYI | The owner's three sentences and #242, #247, #248, #250, #486, #488 score the same | |
| Who sends an FYI's tip | Still the teacher's click, never Scribbles alone (`apply.ts` untouched) | |
| What the models are asked today | The pins in `reviewer.test.ts` don't move; one is added | |
| Step 1 changes nothing live | No live file imports the question | |
| Put-down reports, worry words, private details, tricks | Their tests expect the same as today | |
| Scribbles' switches, on staging and production | Neither REVIEWER_MODE touched | |
| Speed | Step 1's report gives the new question's time | |

## Known, not in this plan

One helper worries and the big helper can't be reached for an hour: FYI, not "Needs you now"
(the owner's choice before).

## Tools

Defaults. Security: the low "scan changes" (`backend/reviewer`) on each pull request.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The first design (code alone, then a question) | 6 / 5 / 2 | Its finding that the question must come before every tip, clearing and approval, on every sentence, is kept |
| A2 | The first design, changed | 1 / 5 / 1 | Grown-ups at home and bars on the question alone are kept |
| Owner | Choices | | Meanness stays a kind tip and FYI. The code-alone part is dropped: it moved meanness to "Needs you now" |
| A3 | This design, fresh agent | 6 / 4 / 0 | **Fixed:** failed tries can't quiet a worry; the slow helper split in three; the six mean rows must stay at zero; tricks and private details named and tested; someone planning to hurt; missing answers count as wrong. Nits fixed |
| A4 | Step 2, fresh agent, 1.5 million random cases | 3 / 5 / 1 | No worry was lost. **Fixed:** an FYI waits an hour at most; `hosted.ts` loads the new fields; the card names the right child. Nits fixed. Older, left: a failing helper after a confirmed worry shows in "Your call" |
| C1 | The code, fresh agent | 2 / 3 / 0 | **Fixed:** both helpers' worry finishes before the new question; a "have a look" note becomes a real one when a helper couldn't answer. Nits fixed |

## Undo

Step 1: nothing live to undo. Step 2: take the pull request back out first, then
clear any waiting need for the new question (the other way round, the line puts them back).
