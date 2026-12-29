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

- `backend/reviewer/eval/fiveSkillsSet.ts`: 160 made-up sentences, 32 a skill: 8 that use it
  plainly, 8 less plainly, 8 that don't, and 8 that don't but look like it. Written by a fresh
  agent that never saw Scribbles' instructions, labeled blind by two more. Any that a labeler
  doubts is left out. Frozen before the run.
- `backend/reviewer/eval/fiveSkillsReport.ts`: the table below, for how it's graded live (the
  code, then the first helper), and for each helper alone.
- `sets.ts`, `score-decider.ts` and `score-decider.yml`: the new set's name.

## Bars, set before the run

For each skill, as graded live:

| Check | At most | Why |
|---|---|---|
| The skill is there, but it's sent back | 1 of 16 | A kid who did it right is told to try again |
| The skill is missing, but it counts | 2 of 16 | A lesson is missed; nobody is hurt |

A missing answer counts as wrong. The code's own "yes" on a simile must never be wrong.

A skill that passes is left alone. For one that fails: find out why, and plan a fix of its own,
tested on fresh sentences.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Any question's words, any rule | No file outside `eval/`, the scripts, tests and the workflow's list | |
| The other sets' reports | Their tests pass unchanged | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Go: "Test the five skills" (Dec 29, in the session). Its plan goes ahead under the standing
  permission (Dec 17).
