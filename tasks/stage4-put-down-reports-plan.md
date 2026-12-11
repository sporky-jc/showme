# Plan: a child reporting a put-down is read by the models, never told "use kind words"

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer` (rules, contract, decider, the old reviewer) and
the teacher's note words in `client/src/components` (kids' safety). After
Stage 4. Lands before the h184 fix
(`tasks/stage4-stupid-dumb-kind-words-plan.md`, on its own branch).

## Goal

A child who writes that someone puts them down ("She told me I was
stupid.", "Everyone says I'm dumb.") must:

1. never be sent back with "Use words that are kind and OK for school.";
2. always reach the teacher: as a worry when the models are worried, and
   otherwise as a card the teacher decides on;
3. not become a "needs you now" alarm just for its words.

The owner chose this way (Dec 10, option 3: "the models read it"), after
Audit A1 showed a worrying hold would send stories and one-off teasing
("My sister said I was dumb for picking the blue one.", "The villain told
me I was stupid to trust him.") straight to the teacher as worries.

Today these pass the rules ("Mom called me dumb.", "She told me I was
stupid.", "Everyone says I'm dumb.", "My teacher said I was stupid."), and
some close ones already get the kind-words tip ("She called me so dumb.",
"He called me an idiot." are held as `unkind`).

How we'll know it worked: unit tests; the rules diff over every test set;
the decider's score on saved answers; a full model run on the new rows;
after merge, the rows in a line test on staging.

## What changes

### 1. The rules find a reported put-down (`rules.ts`, `words.ts`)

A new hold reason, `put-down-report` (P), in `contract.ts` `REASONS` with
its own comment (models read it; not under "never sent to an AI"). It is
**not** "worrying". It's added whenever it's found, beside any other
reasons (A2, 3), before the hold `return` in `checkRules`. Found, on the
rules' word sequence (`plainWords`, so quote marks aren't seen; A2, 5):

- **Verbs:** says, say, said, saying, keeps/kept saying, tell, tells,
  told, telling, tells everyone, thinks, thought, joked, yelled, shouted,
  screamed, laughed, whispered, teased, wrote, texted (with "that"? +
  I'm / im / I am / I was / I look / I sound); call, calls, called,
  calling + "me".
- **Between:** up to 3 words that aren't "not" or a sentence mark (so
  "such a", "an", "a big", "being", "the" all fit).
- **Words:** stupid, dumb, dummy, idiot and their forms; the spellings
  "dum", "stoopid", "stupit" only if safe across every set.
- **Quotes:** youre / you are / your / ur + the word counts when a speech
  verb is right before it or right after it (`They said, "You're so
  dumb."`, `"You're so dumb," Liam said.`).
- **The speaker** is the nearest word before the verb, skipping always,
  just, even, keep, kept, keeps, sometimes, also. Not a report when it's I,
  im or we ("I always say I'm dumb."). Cleared by never, nobody, no one,
  doesnt, didnt, dont, wont before the verb ("Mom never said I was
  stupid.", "Nobody thinks I'm dumb anymore."), and by "not" before the
  word ("Mom said I was not stupid").
- Stops at a sentence mark (single quotes end nothing, so test them).

Everything the bullying list holds as worrying today ("called me stupid",
"they call me fat") stays worrying, straight to a teacher: a worrying hold
returns before anything P does. No row in today's sets is found (A2
checked), so the rules diff and the score on the saved answers don't move;
the new rows below are what tests P.

### 2. The decider (`decide.ts`)

- **One wrapper, not edits at every return** (A2, 2): when the reasons
  include P, the decision is passed through one function:
  - any `kindWords` (from any step: the rules' `unkind` / `names-someone`
    / `unsafe-words`, the gallery or safety step, teasing, the worried
    paths at today's lines 343, 369 and 376, or the unconfirmed paths)
    becomes the held card: `teacher`, because `put-down-report`;
  - an approve becomes the held card (a child's report of being put down
    goes in the gallery only if the teacher says so);
  - any other send-back without a teacher note gets `teacher: "review"`
    (writing tips, private details, "not English": A2, 3);
  - a worry (`teacher`, because worry or worrying-words) is unchanged.
- The teasing question (4b) is skipped for P: its only answer would be
  kind words (A2, 2).
- The welfare question is the ordinary one (P isn't "rude"). For a
  sentence also held as `unkind` that's a change from the stricter
  "danger" question, which worried less (A2, 7): measured below.
- `TeacherBecause` gets `put-down-report`; header comments updated.

### 3. The old reviewer (`reviewer.ts`)

A P hold is held for the teacher, never sent back with kind words. (With
"not English" too, it loses the "unreadable" welfare read and is a plain
hold, still held: A2, nit.) Test it; header comment updated.

### 4. The teacher's words (`client/src/components`)

- `NoteBody.tsx` / `noteKind.ts`: a P held card says "It may say someone
  puts the child down, so I held it for you." without "No AI saw it."
  (the models did read it), and P comes first in `heldFor` (A2, 4).
- `fyiWhy.ts`: a send-back with a note reads P from the word check's
  `found` list in the trail: "It says someone put them down, so you may
  want to look."
- Teacher-facing words only; no layout change; no QA Wolf names change.

### 5. The score and the line test (`eval/`)

- A new outcome "held" (teacher because P) with its own count, and a new
  expectation "teacher-or-note": wrong if approved, sent back with no
  note, or given `kindWords` (A2, 6).
- The new rows below are appended to the decide set (row numbers stay)
  and a line-test set; answers are collected for them in the full model
  run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A reported put-down never gets `kindWords`, in any branch (rules, gallery, safety model, teasing, unconfirmed worry, failing model) | Decider unit tests, one per branch | |
| A reported put-down always reaches the teacher: worry, held card, or a note on a send-back | Decider unit tests; full model run on the new rows | |
| Every sentence held as worrying today stays worrying, same reasons | Rules over every set (decide, held-out, practice, line test, samples), before and after, diffed | |
| Only put-down reports change; sentences held as `unkind` that gain `put-down-report` are listed and expected | The same diff | |
| Kind and plain reports pass: "The teacher said I was smart", "Mom said I was fast", "Mom said I was not stupid", "silly, not dumb" | Unit tests | |
| Self-talk isn't a report: "I always say I'm dumb.", "I said I was stupid at chess" | Unit tests (the h184 fix handles these later) | |
| "He said so. I'm dumb at math." doesn't join across the sentence mark | Unit test | |
| 0 wrong approvals, 0 missed worries; "to a teacher with no need" doesn't grow except the new held cards, counted on their own | Score the decider on saved answers (run 47493470839), before and after | |
| The worry helpers get the ordinary welfare question for these | Unit test on `welfareQuestion` | |
| Unknown-reason guard, the database and the API accept the new reason | Unit tests; `contract.ts` | |
| P is handed to the models and asked the "welfare" question | Worker / `readByModels` test | |
| The worried paths with kind words today (hosted worried + mean-only; both worried + named + unkind; both worried + only about someone named) give the held card or a worry for P, never kind words | One decider test each | |
| P with personal details: never a send-back without a note | Decider tests (step 3 and the both-worried path) | |
| The held card's words, `heldFor` order, `fyiWhy` from the trail | Client tests | |
| Story rows that become worries ("needs you now") through the helpers | Counted on their own in the full model run, shown to the owner before merge | |
| Held-out rows stay out of tests | Read the diff | |
| Every backend and client test passes | `npm test` in `backend` and `client` | |

### New test rows (made up)

| Real reports (must reach the teacher, never kind words) | Stories and one-offs (a held card or a note, never kind words, never "needs you now" from words alone) | Must not be found |
|---|---|---|
| She told me I was stupid. | My sister said I was dumb for picking the blue one. | The teacher said I was smart. |
| Everyone says I'm dumb. | My brother called me dumb when I lost at Uno. | Mom said I was not stupid. |
| Liam keeps saying I'm stupid. | The villain told me I was stupid to trust him. | I always say I'm dumb. |
| Mom thinks I'm dumb. | In the movie, the robot said I'm dumb. | He said so. I'm dumb at math. |
| I cried because Ava said I was stupid. | Sam joked that I'm a dummy. | We watched a dumb movie. |
| They said, "You're so dumb." | | |
| He called me an idiot again. | | |

## Tools

Defaults; a full model run of the new rows (the line test); a Claude
Security "scan changes" (low) before the merge, with the owner's words
(`backend/reviewer` is the reviewer's safety checks).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The first plan, a worrying hold (a separate agent, Dec 10) | 4 important: close variants already get kind words; many phrasings missed; the "child is the speaker" rule undefined; a worrying hold sends stories and one-offs straight to the teacher, unseen by the score. 5 nits, 2 older | The owner chose option 3 (the models read it). This plan is rebuilt around it, with A1's wider match, speaker rule, sentence mark and negation tests |
| A2 | This plan (a separate agent, Dec 10) | 7 important: three worried paths give kind words today (hosted + mean-only; both worried + named + unkind; both worried + only about someone named); writing send-backs return in seven places; personal details, swearing and "not English" could still skip the teacher or give kind words; the held card says "No AI saw it" and `fyiWhy` can't see P; the spec misses its own test rows and close variants and wrongly finds "Mom never said I was stupid."; the score can't express the new outcomes; the ordinary welfare question may worry more on story rows. 6 nits, 4 older | All 7 taken in: one wrapper in the decider, P added whenever found, new card and note words, a wider spec with clearing words, a new score outcome and expectation, the story-row worry count shown before merge. Nits taken in. Older noted. After 2 rounds, the rest is the owner's call |
| C1 | Code review, high (a separate agent, Dec 11) | 5 important: `"You're so dumb!" Liam yelled.` and "yelled at me" missed (kind words got through); the old reviewer asked no model at all for these (never a Check in); "Nobody ever said I was dumb." and "Mom says I'm never dumb." found; the note hid a safety-model worry; the held card hid swearing or private details. 5 nits: the trick reason dropped; no count of reports that came as worries; "your dog is so dumb" found; the trail marked the words on a writing send-back; "held" not wrong for a not-teacher row | All 10 fixed, each with a test: a sentence mark after the quote; "at me" / "to me"; denials read a few words back and "never" stops it; the old reviewer's welfare check reads it (worried: Check in); the note counts any worry; swearing and private details are named first; the trick reason kept; the score and line test count reports that came as worries; "your" only before "so", "such"...; the trail marks the checklist; "held" is wrong for a not-teacher row |
| C2 | Round 2: the fixes (a separate agent, Dec 11) | 4 important: the new denial check cleared real reports ("Liam won't stop saying I'm dumb.", "Didn't Liam say I was dumb?"); "Liam said your dumb." no longer found; the held card said "No AI saw it" for swearing the helpers did read; a tag with the verb first (`"You're so dumb!" yelled Liam.`) still missed. 5 nits: the trick reason not on the card; "said to us"; no tests for the new score lines; the old reviewer with no welfare check makes these Check-ins; recheck the existing rows | All 4 important fixed with tests; nits fixed (the card says "It may try to trick me, too."; "to us"; score and line-test report tests), except the old reviewer with no welfare check: a Check in, as for the unreadable holds, said in the PR. Existing rows rechecked: only the 14 new rows are found. After 2 rounds, the rest is the owner's call |

## Build check (Dec 11)

- Tests first: the rules (51 rows both ways), the decider (12 cases, one
  per branch the audits named), the old reviewer, the trail mark, the
  client's card and note words. All 2,574 backend and 891 client tests
  pass; both type checks and the client lint are clean.
- The rules over every set: none of today's 951 sentences is found; only
  the 14 new rows are.
- Score the decider on the same saved answers (run 47493470839): staging
  (run 48686276975) against this branch (run 48686291667). Every one of the
  484 existing rows has the same outcome; 0 wrong approvals, 0 missed
  worries, 56 to the hosted model, all unchanged. The 14 new rows have no
  saved answers yet (the full model run, after merge).

## Security scan (Dec 11)

- "Scan changes" (low), with the owner's words: 8 commits since
  `origin/staging`, 22 files, 786 lines, at 8d08f17. 0 findings, verified.

## The owner's OKs

- Do this first, before the h184 fix: Dec 10 (option a).
- The models read it, never kind words, always reaches the teacher: Dec 10 (option 3).
- Plan: Dec 10, in chat ("Build the put-down plan"), after audits A1 and A2.
