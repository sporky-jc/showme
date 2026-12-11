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

A new hold reason, `put-down-report` (in `contract.ts` `REASONS`). It is
**not** "worrying": the models read the sentence. Found when:

- Someone other than the child, then a verb: says, say, said, saying,
  keeps/kept saying, tell, tells, told, telling (with "me"), thinks,
  thought, call, calls, called, calling (with "me"); then for say/tell/
  think "that"? + I'm / im / I am / I was + up to 3 fillers (so, really,
  such, too, being, the, a, kind of); for call "me" + up to 4 words; then
  a put-down word: stupid, dumb, dummy, idiot and their forms (stupider,
  stupidest, dumber, dumbest), and the spellings "dum", "stoopid",
  "stupit" if they're safe elsewhere (checked against the dictionary
  rules and every set).
- The speaker is the nearest word before the verb, skipping always, just,
  even, keep, kept, keeps, sometimes, also. It doesn't count when that word
  is I, im or we ("I always say I'm dumb."). It does count when the child
  is mentioned earlier ("I cried because Ava said I was stupid.").
- Stops at a sentence mark. A "not" before the word clears it ("Mom said
  I was not stupid").
- Direct quotes count: `They said, "You're so dumb."` (said + "you're" +
  word, inside quotes).

What it leaves alone:
- Everything the bullying list already holds as worrying ("called me
  stupid", "they call me fat", "everyone laughs at me") stays worrying,
  straight to a teacher. Only sentences that pass today, or are held only
  as `unkind` / `names-someone`, become `put-down-report`.

### 2. The decider (`decide.ts`)

- The welfare question: the ordinary one (it isn't a "rude" reason).
- Worries: unchanged. Both helpers worried: to the teacher as a worry
  (the "is it real?" question isn't asked for a held sentence). One
  worried: the hosted model, as today.
- No worry:
  - Never the kind-words tip: not from the rules' `unkind` /
    `names-someone` reasons (step 3), not from the gallery question or the
    safety model (step 4), not from the teasing question (4b). Private
    details and "not English" keep their tips.
  - The writing checks run as usual. A writing tip goes back to the child,
    with a note to the teacher (`teacher: "review"`).
  - Writing fine: **not approved**. It goes to the teacher as a held card
    (`teacher`, because `put-down-report`), not a worry, so the teacher
    decides whether a child's report of being put down goes in the class
    gallery.

### 3. The old reviewer (`reviewer.ts`)

A `put-down-report` hold is held for the teacher (like any hold that isn't
rude-only), never sent back with kind words. Test it.

### 4. The teacher's words (`client/src/components`)

- `noteKind.ts`, `HELD`: "put-down-report": "It may say someone puts
  the child down," (a held card, after Check-ins).
- `fyiWhy.ts`: a send-back with a note because of `put-down-report`: "It
  says someone put them down, so you may want to look."
- Teacher-facing words only; no layout change; no QA Wolf names change.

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
| A2 | This plan (a separate agent) | | |

## The owner's OKs

- Do this first, before the h184 fix: Dec 10 (option a).
- The models read it, never kind words, always reaches the teacher: Dec 10 (option 3).
- Plan:
