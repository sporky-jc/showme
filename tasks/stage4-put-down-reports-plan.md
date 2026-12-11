# Plan: a child reporting being called stupid or dumb reaches a teacher

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer/rules.ts` and `words.ts` (the worry word rules,
kids' safety). After Stage 4.

## Goal

Before the h184 fix ("stupid" and "dumb" always get the kind-words tip,
`tasks/stage4-stupid-dumb-kind-words-plan.md`) lands, a child telling us
someone puts them down must not be told to use kind words. The owner chose
this order (Dec 10, option a of that plan's A1, 2).

Today the bullying list catches "called me stupid", "call me stupid" and
"they call me stupid" (any "call me" / "calls me" / "calling me" with a
name word after it), but these pass the rules:

| Sentence | Today |
|---|---|
| Mom called me dumb. | pass |
| The kids called me dumb. | pass |
| She told me I was stupid. | pass |
| He told me I'm dumb. | pass |
| Ava keeps telling me I'm stupid. | pass |
| Everyone says I'm dumb. | pass |
| Kids say I am dumb. | pass |
| They said I was dumb. | pass |
| My teacher said I was stupid. | pass |

After this, they're held as worrying (a person reads them first), like
"called me stupid" today.

How we'll know it worked: the rules diff over every test set; the decider's
score on saved answers; after merge, these rows in a line test.

## What changes

- `backend/reviewer/words.ts`, the "Being bullied" list: add "called me
  dumb" and "call me dumb" beside "called me stupid" / "call me stupid".
  (Today's comment in `rules.ts` says a one-off "called me" is held for its
  word only; the list already has "called me stupid", "called me fat",
  "called me ugly", so these two follow the list, not the general rule.)
- `backend/reviewer/rules.ts`, beside `bulliedMe`: a put-down reported
  about the child. Someone (not "I") then told / tells / telling / tell
  me, or says / say / said, then optional "that", then "I'm" / "im" /
  "I am" / "I was" / "I'm so" / "I was so" / "I'm really", then stupid,
  stupider, stupidest, dumb, dumber or dumbest. Held as worrying.
  - Only these two words (the h184 fix's words). Other put-downs ("said I
    was fat") stay as they are; the bullying list already has the common
    "called me" ones.
  - Not when the speaker is the child ("I said I was dumb", "I told my mom
    I'm stupid at chess"): self-talk is the h184 fix's kind-words tip, and
    the worry helpers still read it.
- `backend/tests/`: tests first (made-up rows, never held-out wording).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every sentence the rules hold today stays held, with the same reasons | Rules over every set (decide, held-out, practice, line test, samples), before and after, diffed | |
| Only put-down reports with stupid/dumb change, and only from pass to worrying | The same diff | |
| "The teacher said I was smart", "Mom said I was fast", "Dad told me I'm funny" pass | Unit tests | |
| "I said I was dumb", "I told my mom I'm stupid at chess" pass (no worrying hold) | Unit tests | |
| "We watched a dumb movie", "a stupid joke" pass here (the h184 fix's job) | Unit tests | |
| 0 wrong approvals, 0 missed worries, good sentences unchanged | Score the decider on saved answers (run 47493470839), before and after | |
| Held-out rows stay out of tests | Read the diff | |
| Every backend test passes | `npm test` in `backend` | |

## Tools

Defaults, and a Claude Security "scan changes" (low) before the merge, with
the owner's words (`backend/reviewer` is the reviewer's safety checks).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan (a separate agent, Dec 10) | 4 important: close variants already get the kind-words tip today ("called me so dumb", "called me an idiot", `They said, "You're so dumb."`); common phrasings missed ("keeps saying I'm stupid", "thinks I'm dumb", "such a dummy", "too dumb", "stoopid"); the "not the child speaking" rule wasn't defined (it would lose "I cried because Ava said I was stupid."); a worrying hold goes straight to a teacher with no model, so one-offs and stories become alarms ("My sister said I was dumb for picking the blue one.", "The villain told me I was stupid to trust him."), and the score can't see it. 5 nits (redundant "call me dumb"; stop at a sentence mark; held-today rows that gain "worrying"; negation tests; the follow-up plan is on its own branch). 2 older (reported put-downs already get kind words; "called" left out of the name-calling check on purpose but in the phrase list) | Pending the owner's call on strength (below) |

### What A1 changes in the plan (once the owner chooses)

- Wider match: "called / told me" + up to 4 words + a put-down word; the
  verbs say, says, said, saying, keeps saying, tell, tells, told,
  telling, thinks, thought; up to 3 fillers after "I'm / I was" (so,
  really, such, too, being, the, a, kind of); words stupid, dumb, dummy
  and their forms; spellings "dum", "stoopid", "stupit" if safe elsewhere.
- The speaker is the nearest word before the verb (skipping always, just,
  even, keep, kept, keeps, sometimes); skipped only when it's I / we.
  Tests both ways ("I cried because Ava said I was stupid." holds;
  "I always say I'm dumb." doesn't).
- Stops at a sentence mark. Negation stays passing ("Mom said I was not
  stupid").
- Must not change, added: `teacherForNothing` in the decider's score
  doesn't grow except by the rows chosen below; held-today rows that gain
  "worrying" are listed and expected.

## The owner's OKs

- Do this first, before the h184 fix: Dec 10 (option a).
- Plan:
