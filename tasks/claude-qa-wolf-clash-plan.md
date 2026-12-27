# Plan: two QA Wolf runs at once stop tripping over each other

## Size

Big, because it touches the test login (`backend/controllers`,
`backend/middlewares`) and a workflow. The change itself is small.

## The problem

A pull request's preview uses staging's backend. So its QA Wolf run and
staging's own run share one database, the same test students, and one limit
of 60 test logins a minute.

Example: the preview run signs in as "student-pagination" and saves four
sentences. Twenty seconds later staging's run signs in as the same student
and asks for a clean start, which deletes them. The first run looks for its
sentence and fails.

What the runs from Dec 18 to 26 show (staging's runs, and the newest 40 pull
request previews):

- Three times a preview run overlapped staging's run (Dec 19, 21 and 26).
- Dec 19 and 26 had 21 failed tries between them. The ten from Dec 26 were
  all read: one was the login limit (429); the other nine lost or never got
  their sentence, as when another run starts the same student over.
- Every run still ended green, by trying again. But on Dec 19 one flow used
  up all three tries, in a staging run that a newer one then replaced. So a
  clash can turn a good change red.
- Three times a pull request also overlapped itself (two pushes, or a push
  and the label, seconds apart). QA Wolf lets the older run finish.
- Once two different pull requests overlapped (Dec 18, 40 seconds): one
  failed try, not looked into.
- Bigger failures on other days (Dec 20, 21 and 23) had no overlap. This
  plan doesn't fix those.

## Goal

A run that the preview workflow starts, and staging's own run, never share a
test student, test teacher, test parent or login limit.

How we'll know it worked after merge: the next time a preview run overlaps
staging's, neither has a failed first try that lost its sentence or met a
429.

## What changes

Previews get test accounts of their own: a second set of the same students,
teachers and parents. The preview workflow's pass says which set it is for.
The pass is signed, so that can't be changed. No QA Wolf flow changes: a flow
still asks for "student-pagination", and the server picks that student from
the pass's set.

PR 1, the backend (it must be live on staging before PR 2):

- `backend/utils/testPass.ts`: a second kind of pass,
  `v2.<expiry>.<signature of 'v2.<expiry>'>`, for the preview set. A `v1`
  pass works as today and means the main set. `isValidTestPass` still
  answers true or false; a function of its own reads the set.
- `backend/controllers/testLogin.ts`: the door keeps the pass's set on
  `res.locals`; for the preview set the login puts `pr-` in the account's id
  and email (`test-pr-student-approve`). The main set keeps today's ids.
  Every rule about test accounts goes by the id's `test-` start, so all of
  them still hold.
- `backend/middlewares/rateLimit.ts`: the 60 a minute is counted per set.
- Tests in `testPass.test.ts`, `testlogin.test.ts` and
  `testAccountLimits.test.ts`, written first.

PR 2, the script (first check that staging's backend `/version` is PR 1's
commit or later: the preview workflow itself only waits for the site):

- `.github/scripts/test-login-pass.mjs`: `output` makes a `v2` pass when it
  is given `APPROVED_PREVIEW_URL`, which only the preview workflow sends.
  Without it, and for `save`, `v1` as today. So staging's own fallback pass
  stays in the main set. No workflow file changes.

From then on staging's backend must not go back to before PR 1, or every
preview login is refused (401). To undo: PR 2 first, then PR 1 at least 75
minutes later, when the last preview job has ended and the last `v2` pass has
run out. After that, don't re-run an older preview job: it would make a `v2`
pass again. In the same way, re-running a preview job from before PR 2 still
uses the main set: push, or take the label off and on, instead.

## Left alone, on purpose

- Two previews at once, or a pull request overlapping itself, share the
  preview set, as they share everything today. In these nine days two
  different pull requests overlapped once, with one failed try. More sets would cover it, but each one
  leaves more old test sentences behind.
- A preview run without the workflow's pass (started by hand or by the QA
  Wolf AI, or if the key is missing) uses the pass copied from staging: the
  main set, as today.
- The test teachers of both sets see one queue of all test sentences, as all
  runs do today. Flows find their own sentence by the time in its words.
- Leftovers: up to twice as many test sentences wait in the test queue and
  show in staging's Gallery. A preview set's leftovers go at the next preview
  run that signs in as that student with a clean start. Families can also be left paused, which every
  test teacher sees, but no QA Wolf flow pauses one today.

## Other ways looked at

- **Do nothing, and space runs by hand.** Free. But several sessions work at
  once and none sees the others' runs.
- **Make runs wait for each other.** Needs both workflows to ask QA Wolf
  what is running. A preview run only appears some time after QA Wolf is
  told, so two can still slip through; and it holds up every overlap by
  minutes.
- **Four preview sets.** Covers two previews at once too, for more leftovers
  and more code. The first draft; dropped after Audit A.
- **Raise the login limit.** Fixes one failure in ten.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The door stays shut (404) on production and without a key | Today's tests, and one with a `v2` pass | PR 1: `testPass.test.ts`, `testlogin.test.ts` |
| A wrong, expired, too long or altered pass is refused (401), and so is a `v1` signature on a `v2` pass, or the other way round | New tests | PR 1: `testPass.test.ts`, "a preview's pass" |
| A `v1` pass logs in to the same accounts as today | Today's tests, unchanged | PR 1: today's login tests pass, not one changed |
| `fresh: true` in one set never touches the other set's sentences, likes, kids or families | New test | PR 1: `testlogin.test.ts`, both ways round |
| Every preview id starts with `test-`, and no two accounts share an id or email | New test over every role | PR 1: `testlogin.test.ts`, over every role |
| Wrong passes don't use up a limit; one set at its 60 doesn't stop the other | Today's test, and a new one | PR 1: `testAccountLimits.test.ts` |
| The pass stays hidden in GitHub's logs, and lasts 1 hour for previews | New tests: `output` (`v1` and `v2`) and `save` print the mask on GitHub (no test does today) | PR 2: `testPass.test.ts`, both modes, both sets |
| Staging's saved pass and its fallback pass stay `v1` | Script tests | PR 2: `testPass.test.ts` |
| Flow names, screens, production | No client change | PR 1 and 2: no file in `client/` changed |
| All preview flows pass with the preview set | PR 2's own QA Wolf run, every flow tagged "PR preview" | |

## Tools

| Job | Tool |
|---|---|
| Security | Low "scan changes" on PR 1; `security-auditor` on PR 2 (a script a workflow runs) |
| The rest | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | the plan (fresh agent, doubt-driven) | 2 / 6 / 1 | All taken but the re-run nit, which goes with the four sets. Importants: the goal promised too much (runs started by hand still use the main set); leftovers in four sets could pile up. Now one preview set, as a nit suggested, and the goal and "Left alone" say what stays. Rollout order, the version check, the limit's own test and the older-branches claim fixed. Older: test teachers can act on any test sentence; left |
| A2 | the fixes (fresh agent) | 0 / 4 / 0 | All taken: tests for the hidden pass, how to undo and re-run, when leftovers go, `isValidTestPass` keeps its answer |
| C1 | PR 1 (`code-reviewer`, high; broke the code nine ways, a test caught each) | 0 / 2 / 0 | Both taken: two comments (one had come loose from its tests, one said the limit is shared by all) |
| Scan | PR 1 (Claude Security, scan changes, low) | 0 | Nothing to do |
| C2 | PR 2 (`code-reviewer`, high; broke the script ten ways, a test caught each) | 0 / 2 / 0 | Both taken: a comment's line breaks, a spare value in a test |
| Security | PR 2 (`security-auditor`) | 1 / 1 / 1 | The important one is the rollout, not the code: wait until staging's backend is on PR 1, as planned. Undo steps now say 75 minutes. Older: a preview job runs the branch's own script with the key, so push access is trusted; left |

## The owner's OKs

- Plan: Dec 26, in the chat ("Plan OK, scan OK")
- Mockup: none, no screen changes
