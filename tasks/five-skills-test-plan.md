# Plan: test how well Scribbles grades five skills

Simile, metaphor, hyperbole, personification and allusion. The owner, Dec 29: "Test the five
skills".

## Size

Big, by the paths it touches (`backend/reviewer/eval`, a workflow's list of sets). It's only a
test: no live rule, question or screen changes.

## Goal

Know, for each skill, how often Scribbles is right about it. Today these five have 8 to 27 test
sentences each, most of allusion's about safety.

How it's graded today: for a simile, the code looks for "like a..." or "as ... as" first
(`techniques.ts`). When it finds none, and for the other four, the first helper (Gemma) says yes
or no in its writing check, next to five other questions. That's how sound words were graded
before the test found it weak.

## What changes

- `backend/reviewer/eval/fiveSkillsSet.ts`: about 300 made-up sentences, 60 a skill:
  half use it (plainly, or less plainly) and half don't (plainly, or they look like it). Written by
  two fresh agents that never saw Scribbles' instructions, each half labeled blind by two more. Any that a labeler
  doubts is left out. Frozen before the run.
- `backend/reviewer/eval/fiveSkillsReport.ts`: the table below, for how it's graded live (the
  code, then the first helper), and for each helper alone.
- `sets.ts`, `score-decider.ts` and `score-decider.yml`: the new set's name.

## Bars, set before the run

For each skill, as graded live:

| Check | At most | Why |
|---|---|---|
| The skill is there, but it's sent back | 2 of about 30 | A kid who did it right is told to try again |
| The skill is missing, but it counts | 3 of about 30 | A lesson is missed; nobody is hurt |

The skill's own answer is scored, not what happens to the sentence. A missing answer counts as
wrong. A pass means no big problem was found, not proof there's none. It covers first tries only
(after 3 send-backs for the skill, the second helper's "yes" lets it by).

A skill that passes is left alone. For one that fails: find out why, and plan a fix of its own,
tested on fresh sentences.

## Results (run 52628751392, Dec 29)

| | Skill | There, but sent back | Missing, but called there |
|---|---|---|---|
| ❌ | Simile | 0 of 25 | 19 of 30 |
| ✅ | Metaphor | 1 of 26 | 3 of 32 |
| ❌ | Hyperbole | 1 of 32 | 14 of 31 |
| ❌ | Personification | 0 of 32 | 13 of 32 |
| ❌ | Allusion | 0 of 31 | 5 of 31 |

A child who did it right is almost never sent back, but a sentence without the skill often
counts. The fix is planned in `tasks/skill-judge-plan.md`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any question's words, any rule | No file outside `eval/`, the scripts, tests and the workflow's list | Yes |
| The other sets' reports | Their tests pass unchanged | Yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | The plan, fresh agent | 4 / 3 / 1 | **Fixed:** the set doubled (16 sentences proved little); the skill's own answer is scored, by group too; every sentence is checked to reach the models. The older: this set's report leaves out "is someone else hurt?" |

## The owner's OKs

- Go: "Test the five skills" (Dec 29, in the session). Its plan goes ahead under the standing
  permission (Dec 17).
