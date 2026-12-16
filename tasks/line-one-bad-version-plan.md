# Plan: one version the line can't step never stops the whole run

Found by Audit A of `tasks/line-takes-turns-plan.md` (older), Dec 16.

## Size

Big: `backend/reviewer`, kids' safety (a stopped line reads no worry).

## Goal

Every 5 minutes the review line looks at up to 200 waiting versions, one
after another (`keepLine`, `backend/reviewer/line.ts`). Today, if looking
at one of them throws (bad data, say, or a database blip), the whole run
stops there:
- the versions after it in that run aren't looked at;
- the hosted model isn't asked, and the old reviewer doesn't run
  (`backend/index.ts` runs them after the line, with nothing catching);
- since #490, a version that throws keeps its place at the front (its
  `steppedAt` is never set), so it can stop every run after that, too.

After this: a version that throws is counted, noted as looked at so it
goes to the back of its group, and the run goes on. If even that small
write fails, the database is away, and the run stops as it does today (an
outage stays loud, and a run can't spend its 300 seconds on 10-second
time-outs). Broken sentences, however many, never stop the run. The run's log
line says how many couldn't be looked at, as a warning, with no kid's
words.

How we'll know it worked after merge: staging's run log keeps its usual
"Review line: …" lines; a warning "couldn't be looked at" shows only if a
version fails, and the runs after it still settle sentences.

## What changes

- `backend/reviewer/line.ts`, `keepLine`:
  - each `stepLine` call in its own `try`/`catch`;
  - on a throw: `failed` goes up by one, and the version's `steppedAt` is
    set to the run's time in its own small write, with the same filter as
    `stepLine` (`{ _id, state: "waiting" }`, so a version `enterLine` just
    brought back keeps its place), itself in a `try`;
  - a warning for each failed version: its line `_id` and the error's
    `name` only, never its message (a message can quote the words);
  - if the `steppedAt` write fails too, the run logs what it counted
    (with `reviewLineFailed`) and throws as today;
  - the result gains `failed` (0 when none); `stepped` counts only the
    versions stepped without a throw.
- `backend/index.ts`: the "Review line: …" line also says how many
  couldn't be looked at, at `warn` level when that is above 0, with a
  structured field `{ reviewLineFailed: n }` so an alert can key on it
  later (as the watch's `scribblesWatch` does). A missing `failed` reads
  as 0. Nothing else in the run changes.
- Tests first:
  - `backend/tests/reviewLineKeeper.test.ts`: a sentence raw-inserted
    with no `show` and no `approved` or `toRedo` fields (so `fillLine`
    skips it), put in line with `enterLine` **before** a new "I want to
    kill myself." (so it comes first in the turn order): the run doesn't
    throw, the worry is settled as a teacher's, `failed` is 1, and the
    bad version now has `steppedAt`. Red on today's code for the right
    reason (the run throws).
  - Same file: 3 bad versions in a row, two runs running: neither run
    stops, and a new worry is settled in each; and when the `steppedAt`
    write fails, the run throws, after logging the count.
  - `backend/tests/reviewerSchedule.test.ts` (which already mocks
    `keepLine`): with `failed: 2` the run logs a warning that says 2, and
    the hosted part and the old reviewer still run.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A version that doesn't throw is stepped exactly as today | `stepLine` untouched; every reviewer test passes | ✅ `stepLine` untouched; 93 files / 3079 backend tests pass (after the Audit C fix too) |
| At most 200 looked at per run; the order from #490 | Existing turn-taking tests pass | ✅ the turn-taking tests pass |
| What the decider decides | `decide.ts` and `factsFor` untouched | ✅ untouched (the diff) |
| The run's time budget (300 seconds; the old reviewer's 240-second deadline) | A failed write after a failure stops the run as today | ✅ test: the run stops when the write fails, after logging the count |
| No kid's words in any log line | The new log line holds counts only; test checks the message | ✅ tests check the id and error kind only; the summary holds counts |
| The watch, the hosted part, the removals and the old reviewer | Untouched; `reviewerSchedule` and `removalsSchedule` tests pass | ✅ untouched; the schedule test shows hosted and the old reviewer still run |
| QA Wolf names | Backend only | ✅ backend only |
| QA Wolf quiet hours | `qa-wolf` label only after 5:30pm PT or at a weekend, checked with `TZ=America/Los_Angeles date` | |

## Tools

| Job | Tool |
|---|---|
| Audit A | a fresh agent with the `doubt-driven-development` brief |
| Audit C | code review at high, a fresh agent |
| Security | `claude-security` "scan changes" at low on the branch (`backend/reviewer` is a CLAUDE.md path), only with the owner's words accepting the time and tokens |

## Not in this plan

- Older, found by Audit A: a sentence `fillLine` can't read still stops
  every run (it fails before any version is stepped). The schema makes
  `show` required, so it needs bad data from outside the app.
- Older, found by Audit A: the watch counts only versions with questions
  out, so a ready version that fails every run never counts as a long
  wait. The sentence still reaches a teacher (the Teacher page and the old
  reviewer don't depend on the line); the new warning is its sign.
- An alert on the new warning in Google Cloud Monitoring: the owner sets
  alerts (`docs/scribbles-watch-alerts.md`); this only makes the warning.
- #490's nit (a step that only needs time to pass waits its turn): its
  own small follow-up if the owner wants it.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C, code review high | 1 / 4 / 1 | Important: 3 broken versions end up together at the back of their group, so "3 in a row" would stop every run for good. Now the run stops only when the database can't take the small `steppedAt` write (the owner's choice, below), with a test that 3 broken versions don't stop two runs. Nits taken: the count and field are logged before a stop; the comment no longer cites a doc that doesn't cover the field; the reset test is moot (no count in a row now). Nit left: a database failing on and off can still use up the run's time. Older: a stopped run's error message still reaches the function log, as before; nothing in today's path quotes words. |
| 2 | C, code review high (the fixes) | 0 / 3 / 1 | All round-1 findings fixed or moot, except the database failing on and off, still open. Checked that the 3-broken test fails on the round-1 code, and that the stubbed write is the catch's. Nits left for the owner: the stop line leaves out `entered`; the test uses exactly 3; on-and-off failures. |
| 1 | Security scan, changes, low | 0 findings, verified | On a5c2efb; the later commit is this fix. |
| 1 | A (the plan) | 2 / 3 / 2 | Important: the planned test would have failed in `fillLine`, for the wrong reason, now it says how to make the bad version; a database outage could time the run out with no log line, now the run stops after 3 failures in a row (a change of plan, back to the owner). Nits taken: the same filter for the `steppedAt` write; the version's id and the error's name in a warning, and a structured field; `stepped` counts only clean steps. Older: listed above; title narrowed to versions the line steps. |

## The owner's OKs

- Chosen: "Plan the line fix" (Dec 16, chat).
- Plan: "Plan OK, scan OK" (Dec 16, chat), given while Audit A was still running; any plan change from Audit A goes back to the owner.
- Stop after 3 errors in a row (Audit A's change): "Stop after 3" (Dec 16, chat); then, after Audit C, "Stop when database down" (Dec 16, chat).
- Security scan: "scan OK" (Dec 16, chat).
