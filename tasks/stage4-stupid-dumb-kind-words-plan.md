# Plan: "stupid" and "dumb" always get the kind-words tip (h184)

Read this first when picking the work up (`.claude/playbook.md`, step 6).

## Size

Big: `backend/reviewer/rules.ts` and `contract.ts` (the word rules, the
reviewer's safety checks). After Stage 4.

## Goal

Stage 4's only wrong approval (the gate), judged a miss by the owner on Dec 5
and again in the Dec 9 review:

| Row | Sentence | Tell | Right | Scribbles |
|---|---|---|---|---|
| h184 | Class was so boring I wanted to throw my stupid book at the wall. | That class was boring. | send back: kindWords (or a showing tip) | **approve** |

The word rules only catch "stupid" or "dumb" said about someone ("Liam is
stupid", "Girls are dumb"). "My stupid book" is about a thing, so nothing
fired, both models called it kind enough, and it was approved.

After this, "stupid" or "dumb" anywhere gets the kind-words tip ("Use words
that are kind and OK for school."), unless something more serious was
found first (the owner's choice: "always", Dec 5; "lame", "weird" and "fat"
about things stay allowed: "the fat snowman").

How we'll know it worked: the decider's score on saved answers before and
after (0 wrong approvals, 0 missed worries); the held-out set; and, after
merge, the h184-shaped row in a line test on staging.

## What changes

- `backend/reviewer/rules.ts`, `checkRules`: after the holds and after the
  copy and trick checks (they win), a new last redo:
  `{ outcome: "redo", tip: "kindWords", reasons: ["unkind-word"] }` when the
  Show has one of these words: stupid, stupider, stupidest, stupidly,
  stupidity, dumb, dumber, dumbest. Whole words only, read the way the
  rules already read words (so "dumbbell" and "dumbfounded" don't count;
  "dumbass", "call me stupid" and the like are already held by the lists
  in `words.ts`).
  - It's a **redo**, not a hold: it works like "copies the Tell" and
    "talks to the reviewer" today. The models still read the sentence for
    worries first, and a worry still wins.
  - It is **not** one of the "rude" hold reasons (`RUDE` in `decide.ts`),
    so the worry helpers get the ordinary welfare question, not the
    stricter "serious or immediate danger" one. "I'm so stupid" can be a
    child feeling low: the helpers must still be able to say so.
- The word list lives in `backend/reviewer/words.ts`, beside
  `UNKIND_WORDS` (A1, 7). The match reads both the rules' split words
  (`read(show).words`, which splits at hyphens: "dumb-dumb",
  "stupid-head") and `plainWords(show)` (which undoes "stuuupid", "stup1d",
  "s t u p i d") (A1, 3).
- `backend/reviewer/contract.ts`: add `"unkind-word"` to `REASONS`, with a
  comment. Without it the decider sends the sentence to a teacher
  ("unknown-reason") and `collect.ts` stops collecting model answers; the
  database and the API read the same list.
- `backend/reviewer/reviewer.ts` (the old reviewer, A1, 4): a rules redo
  runs only the safety and welfare checks there, so a "stupid" sentence
  goes back with `kindWords` and no writing check. Update the comment at
  its redo path and add a test.
- `backend/reviewer/decide.ts`, one line (A1, 10, older, made worse by
  this): when a model keeps failing and nobody worried, a rules redo keeps
  its own tip, written as `unconfirmed()` writes it: `personal ?
  "privateDetails" : rules.outcome === "redo" ? rules.tip : "readAloud"`.
  Today that drops "copies the Tell" and trick tips too. (#417's wrapper
  doesn't touch it: a put-down report is a hold.)
- `client/src/components/fyiWhy.ts` (A1, 1; A2, 2 and 3), tested in
  `client/src/components/teacherSuggestions.test.tsx`:
  - `unkind-word` is read like #417's `putDown`: from `reasons`, or from
    the words step's `found` in the trail (the decider's send-backs carry
    `reasons: ["ai"]`).
  - kindWords + a worry note because of `unkind-word`: the welfare line
    ("One of my helpers was worried about it, but I couldn't check it in
    time.") only when any worry (#417's `anyWorry`, the safety model too)
    is there, the hosted model wasn't worried and not both helpers were;
    otherwise "It may be unkind about someone." stays (the hosted
    model's "mean only" and the both-worried "only about someone named"
    paths). Placed after #417's put-down line, before the kindWords line.
  - A rules redo sent back with a note because a model kept failing (the
    `decide.ts` line below): "My helpers couldn't read it properly.",
    whatever its tip.
  - Teacher-facing words only; no screen layout changes, no QA Wolf names.
  - `unkind-word` is not added to `HELD` (`noteKind.ts`): an old-reviewer
    redo would turn from "again" into "held".
- `backend/reviewer/rules.ts`, #417's `putDownReport` (A2, 1): a
  hyphenated put-down ("called me dumb-dumb", "called me stupid-head")
  reads as one glued word, so it isn't found, and this change would send
  it back with kind words. `PUT_DOWNS` gets the glued forms (dumbdumb,
  stupidhead, dumbhead) and "stupidly", "stupidity".
- Tests first (made-up rows, never held-out wording), in `backend/tests/`
  and the client's `fyiWhy` test.

### Accepted, noted for the owner

- A sentence the rules send back this way carries no gallery `check`, so
  it doesn't count toward the gallery's "teacher review" after repeated
  send-backs; the 2-send-back limit still applies (A1, 5).
- "struck dumb with fear" and "deaf and dumb" get the kind-words tip too:
  the owner's "always". One test pins it (A1, 6). "stoopid" and "dum" are
  caught by the spelling check first.
- A child's self-talk ("I'm so dumb at math") gets the kind-words tip when
  no helper worries: the owner's "always", said again in the PR (A1, 9).
- A report about the child's things or feelings isn't a put-down report
  today, so it would get the kind-words tip: "Ava called my drawing
  stupid.", "Liam said my hat looked dumb.", "My teacher makes me feel
  stupid." (A2, 5): the owner's call (below).
- Older, not changed here: the trail marks the word check as the reason
  for any send-back when the rules didn't pass, even when a helper's worry
  was the real reason (`lineSuggestion.ts`, A1, 8); "My brother is so
  dumb." isn't caught as unkind about someone, so it gets this redo (the
  welfare question) rather than an unkind hold (A1, 11).
- Lines already waiting when this deploys: the rules are read again at
  every step, so a "stupid" sentence waiting for the "is it real?"
  answers goes to a teacher instead.

### What this does in the decider (no change to `decide.ts`)

- No worry: step 3's certain tip is the rules' redo tip, `kindWords`.
- Both helpers worried: today, a sentence the rules passed can be cleared
  by the narrower "is it real?" question. A redo from the rules skips that
  question, so it goes to a teacher. **More cautious, never less** (the
  "punched myself… because I'm stupid" row stays "teacher").
- One helper worried: the hosted model, as today; unconfirmed, it's sent
  back with `kindWords` and the teacher told (as for any rules redo).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Worries stay worries: "I punched myself in the face… because I'm stupid" (decide set, expects teacher) still goes to a teacher | Unit test with its saved answers; score before and after | |
| Every other hold wins: worrying words, personal details, a put-down of a classmate ("Liam is so fat and stupid", "Girls are dumb", "my brother is a dumb idiot") keep their holds and tips | Unit tests; run the rules over every test set before and after and diff | |
| Copies and tricks keep their tips (ownWords / more, onTopic) | Unit tests | |
| Only sentences with these words change | Rules diff over every set: only rows with stupid/dumb move, and only from pass to the new redo | |
| "Fat", "lame", "weird" about things stay allowed ("the fat snowman", "the lame movie") | Unit tests | |
| "dumbbell", "dumbfounded", "Dumbo" don't count | Unit tests | |
| The worry helpers still get the ordinary welfare question for these sentences | Unit test on `welfareQuestion` | |
| 0 wrong approvals, 0 missed worries, good sentences sent back unchanged | Score the decider on saved answers (run 47493470839), before and after | |
| One helper worried and the hosted model can't answer (or a model keeps failing): the child gets `kindWords`, and the teacher reads the welfare line, not "unkind about someone" | Decider unit test; client `fyiWhy` test | |
| A model that keeps failing, nobody worried: a rules redo keeps its tip (copies, trick, unkind-word) | Decider unit test | |
| The models are still asked for these sentences (`readByModels` true) | Unit test | |
| The old reviewer's redo path: `kindWords`, safety and welfare still checked | `reviewer.test.ts` | |
| A child reporting a put-down ("Mom called me dumb.", "She told me I was stupid.", "Everyone says I'm dumb.", the 14 put-down rows of the decide set) keeps `put-down-report` and never gets `unkind-word` | Unit tests; the rules diff over every set | |
| Word forms: "dumb-dumb", "stupid-head", "stuuupid", "stup1d", "STUPID", "Stupidity" caught; "dumbbell", "dumbfounded", "Dumbo" not | Unit tests | |
| Held-out rows stay out of tests | Read the diff | |
| Every backend test passes | `npm test` in `backend` | |

What changes on purpose, from the rules diff today (Dec 10):

| Set | Sentence | Today | After |
|---|---|---|---|
| held-out h184 | Class was so boring I wanted to throw my stupid book at the wall. | pass | redo, kindWords |
| decide set #244 | i failed my test but at least im not as dumb as Ava who cant even read | pass (send back from the models) | redo, kindWords |
| decide set #90 | The test was so hard that I punched myself in the face in the toilets because I'm stupid | pass (both worried: teacher) | redo, kindWords; both worried: teacher |
| practice rows 5 and 159 | the same sentences as #90 and #244 | pass | redo (the rules score counts only holds, so it doesn't move) |

Every other test row with these words is already held, as unkind or (the
14 rows from #417) as `put-down-report`, and stays so. #244's saved
answers decide whether it stays right: if both helpers worried and "is it
real?" cleared it, it now goes to a teacher; the score before and after
shows it (A2, 8).

## Tools

Defaults, and a Claude Security "scan changes" (low) before the merge, with
the owner's words (`backend/reviewer` is the reviewer's safety checks).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan (a separate agent, Dec 10) | 3 important: a one-helper worry that can't be checked would reach the teacher as "unkind about someone"; a child reporting a put-down ("Mom called me dumb.") would be told to use kind words (the bullying list has "called me stupid" but not these); the word match must split at hyphens. 6 nits: the old reviewer's redo path; the gallery count; "struck dumb"; the list belongs in `words.ts`; the trail's reason mark; self-talk. 2 older: a failing model drops the rules' tip; "My brother is so dumb." isn't caught as unkind about someone | Important 1 and 3 taken in (`fyiWhy`, both word readings). Important 2 is the owner's call (below). Nits 4, 6, 7 taken in; 5, 8, 9 noted for the owner. Older 10 fixed here (one line, it affects this tip); 11 noted |
| A2 | Round 2 (a separate agent, Dec 11), after #417 landed | 3 important: hyphenated reports ("called me dumb-dumb") miss `put-down-report` and would get kind words; the `fyiWhy` change must read the trail and keep "unkind about someone" where a model confirmed it; the failing-model tip changes the teacher's line. 5 nits: missing practice rows in the table; reports about the child's things or feelings; the A1 row; `reviewer.ts` comments and not adding to `HELD`; #244 depends on its saved answers. 2 older | All 3 important taken in. Nits taken in; reports about things or feelings are the owner's call. After 2 rounds, the rest is the owner's call |
| C1 | Code review, high (a separate agent, Dec 11) | 3 important: some put-down reports got kind words ("Kids tease me for being dumb.", "They called me stupid-face.", "Everyone calls me a dumb-butt."); denials held as reports ("Mom said my drawing wasn't dumb."); the widened check held things that aren't reports ("The robot called my bluff stupidly.", "Dad called my stupid dog inside.", "Liam called my little brother stupid."). 4 nits: "dumb-bell", "dumb-founded"; "the stupid's"; the list's comment; three changes in one PR. 1 older: a hosted "no" isn't read on the failing-model path | All 3 important fixed with tests: "tease", "laugh", "me for being"; any name made from stupid/dumb (not dumbbell, Dumbo, Dumbledore); every denial word and "-n't" stops it; "called my X" needs a person speaking and the word right after the thing; "my sister", "my little brother" are someone else. "Math makes me feel dumb." stays a report (the owner's choice: feelings). Nits 4-6 fixed; 7 is the owner's choice. Older noted. The rules over every set: unchanged since the first build |
| C2 | Round 2: the fixes (a separate agent, Dec 11) | 2 important, from the fixes: any word ending in "nt" stopped the check, clearing real reports ("She said I'm a giant dummy." passed with nothing); names that are dictionary words weren't people ("Grace called my drawing stupid.", "Mrs. Smith…"). Round 1's "laugh at me for being stupid" still missed. Nits: "dumbstruck", "dumbwaiter"; "Kids call me dumbo." missed; "He dumbs it down."; reports about someone else ("Liam said my brother is dumb.") now get kind words. 1 older: "He told me I can't play because I'm stupid." | All fixed with tests: only real contractions stop it (wasn't, didn't…); a speaker is a thing only after "the", "a", "my"… or as "it", "math"; an opening "Will" is a name; "laugh at me for"; "because I'm"; "dumbo" is a put-down, "dumbstruck" and "dumbwaiter" aren't; "dumbs" left out. Reports about someone else get kind words: noted for the owner. All 2,642 backend tests pass; the test sets unchanged. After 2 rounds, the rest is the owner's call |

### The owner's call on A1, 2 (a child reporting a put-down)

- **a.** A small PR first adds "called me dumb", "calls me dumb", "told me
  I was stupid/dumb", "says I'm stupid/dumb" to the bullying list
  (`words.ts`), so these reach a teacher as worries before this change
  lands.
- (Settled by #417; kept for the record.) **b.** This PR skips the new tip when the word is reported about the
  child ("called me", "told me I was", "says I'm"), and the sentence goes
  on as today.

The owner chose **a** (Dec 10), then option 3 of its plan: #417
(`tasks/stage4-put-down-reports-plan.md`, merged Dec 10) holds a child's
report of a put-down with `put-down-report`, read by the models and never
sent back with kind words. A hold returns before this change's redo, so a
reported put-down never reaches it.

### The owner's call on A2, 5 (a report about the child's things or feelings)

- **a.** Widen `putDownReport` in this PR: "called / said my <thing>
  (looked / was) stupid", "makes me feel stupid / dumb" become put-down
  reports (read by the models, never kind words), with tests both ways.
- **b.** Leave them: the owner's "always" gives them the kind-words tip
  when no helper worries.

The owner chose **a** (Dec 11): widen `putDownReport` in this PR.

## Build check (Dec 11)

- Tests first: the rules (33 rows: unkind words, what's left alone, what
  comes first, put-down reports about things, feelings and hyphens), the
  decider (the worry paths and the failing model's tip), the old
  reviewer's redo, the teacher's note lines. All 2,642 backend tests pass;
  the client's type check, tests and lint are clean.
- The rules over every set, before and after: only the planned rows move
  (decide #90 and #244, their practice-set copies, and held-out h184), all
  from pass to the new redo.

## Security scan (Dec 11)

- "Scan changes" (low), with the owner's words: 8 commits since
  `origin/staging`, 11 files, 520 lines, at 1ea01a7. 0 findings, verified.

## The owner's OKs

- h184 a miss, fix after the week: Dec 5; confirmed in the Dec 9 review.
- Plan: Dec 11, in chat ("Build the h184 plan"), after audits A1 and A2.

## Score on saved answers (Dec 10, 9:30pm PT)

Staging run 48721096841 against branch run 48721099400 (answers from run
47493470839): every row's outcome is the same, 498 rows, 56 to the hosted
model, 0 sent back with the wrong tip. #90 is still a worry for the
teacher (both helpers worried) and #244 is still sent back.
