# The work path

One path for every task in this repo. Fresh auditors look for holes right
after the plan and the mockup, not only at the end. CLAUDE.md's house rules
always win over this file.

Why: audits that only ran at the end kept finding new things, because
nothing said up front what must not change, and every edge case looked like
a must-fix. The goal is no **important** finding at merge, not zero
findings.

## 1. Size the task first

Say the size in one line at the start. It comes from what the change
touches, not from a feeling. When unsure, take the bigger one.

| Size | What makes it this size |
|---|---|
| Run | No code change: questions, reports, ticks, looking things up |
| Tiny | Comments, tests only, docs, or wording kids see that no QA Wolf flow uses |
| Normal | Any behavior change; any value that changes timing, limits or what a model does; any name a QA Wolf flow uses (headings, buttons, labels) |
| Big | Anything in `backend/controllers`, `backend/middlewares`, `backend/config`, `backend/reviewer`, `.github/workflows` or student data; kids' safety; a new screen or flow; over about 300 changed lines |

## 2. The stops for each size

| Stop | Run | Tiny | Normal | Big |
|---|---|---|---|---|
| Understand (ask if unclear) | yes | yes | yes | yes |
| Plan file | | | yes | yes |
| Audit A: the plan | | | yes | yes |
| The owner OKs the plan | | | yes | yes |
| Mockup, Audit B, the owner picks one | | | if a screen changes | if a screen changes |
| Build, tests first | | yes | yes | yes |
| Check: tests, the "must not change" list, a look at the page | | yes | yes | yes |
| Audit C: code review | | | medium | high |
| Security scan | | | only the paths CLAUDE.md lists, with the owner's words | same |
| After merge: the deploy, then the check the plan names | | yes | yes | yes |

- **Plan:** fill in `tasks/<branch>-plan.md` from `tasks/plan-template.md`.
  The "must not change" list is the heart of it: each item says how it's
  checked.
- **Mockup:** 2 or 3 options as a design page, with the colors in
  `client/src/theme/paper.css` and the house rules (dark ink on coral, 44px
  targets, reduced motion, plain words).
- **Build:** tests first, small steps, `ponytail` at `lite`.
- **Check:** every item on the "must not change" list, ticked with its
  proof. For a screen, look at the page. For reviewer changes, numbers
  before and after: "Score the decider" only starts by hand, so run it on
  the branch if the change touches the files named at the top of
  `score-decider.yml`.
- **Audit C** also runs the accessibility auditor on a built screen, and
  checks that QA Wolf names are unchanged (or listed in the PR).
- **PR:** into `staging`, with the plan file's size, list, audit log and the
  owner's choices.

## 3. Auditors

- Every audit is a **separate agent** (the Agent tool), never a skill run in
  the builder's own context. It gets the plan file, the mockup or the diff,
  CLAUDE.md and the "must not change" list. Never the builder's reasoning.
- If the builder is itself a subagent, it can't start auditors: it returns
  "audit needed" to whoever started it.
- Auditors don't edit. The builder fixes.
- Every finding needs a concrete failure and one label. Whatever words an
  auditor's own instructions use (Critical, Required, High...), it answers
  in these:
  - **important**: a real bug, or it breaks the "must not change" list or a
    house rule. Fixed (or the plan changed) before moving on.
  - **nit**: listed for the owner to choose.
  - **older**: there before this change. Listed for the owner.
- **Round 2 only checks the fixes:** it gets round 1's findings and the fix,
  and asks whether each is fixed and whether a fix broke the list. Anything
  new is a nit. After 2 rounds, it's the owner's call.
- Write each round in the plan file's audit log.

## 4. Jobs, with one default tool each

Use the default. If a newly added plugin fits a job better, suggest the swap
in a PR; the owner OKs it and this table changes. Nothing becomes an auditor
or builder without the owner's OK. House rules beat the table:
`claude-security` for scans, Lemo Opuscar only for films. For anything not
listed, `using-agent-skills` maps jobs to skills.

| Job | Default |
|---|---|
| Understand an unclear ask | `interview-me` |
| Plan | `planning-and-task-breakdown`, written to the plan file |
| Audit A: the plan | A fresh agent given the `doubt-driven-development` brief |
| Mockup | A design page (the Design artifact type) |
| Audit B, and a built screen | `accessibility-auditor` agent |
| Build | `test-driven-development`, with `ponytail` at `lite` |
| Audit C: code | `code-review`, run by a fresh agent (medium for Normal, high for Big) |
| Security | `claude-security` "scan changes", low, for the CLAUDE.md paths; other Big work: the `security-auditor` agent |
| Check a screen | the `run` skill and a screenshot; QA Wolf flows outside quiet hours |
| Explain | an artifact page |

Show this table in the plan file for Normal and Big tasks only.

## Standing permissions

`CLAUDE.md`'s "Standing permissions" replace "the owner OKs the plan" and
the owner's ask to merge, except for changes that make Scribbles less
strict about a worry. The audits and checks don't change.

## 5. When the owner is away

- Don't wait in a loop. Put the plan up (in the plan file, and a draft PR
  if that helps), say what's needed, and end the turn. The owner's OK can
  come in the chat, a PR comment or the plan file; any later session
  finds it there.
- Scheduled tasks only do Run work. They may open a draft PR and stop, but
  never build past the plan.
- A check that has to wait for QA Wolf's quiet hours to end is scheduled as
  a one-time reminder for after 5:30pm PT. No sleeping or polling.

## 6. Starting or resuming a session

Read `tasks/<branch>-plan.md` first, if there is one. It holds the size,
what's done, the audit rounds and the owner's OKs, so a fresh or
summarized session picks up where the last one stopped.

## 7. The trial

For the first 5 tasks on this path, add one line per PR to
`tasks/playbook-log.md`: size, what each audit found (important or nit),
anything found after merge. It's working if important findings move to
Audit A and none turn up after merge. Then decide on a hook that checks the
size against the changed paths, and on making the general parts a plugin
(each repo keeps its own Big paths and checks in its CLAUDE.md).
