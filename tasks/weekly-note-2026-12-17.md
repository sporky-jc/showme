# Weekly note to the owner: Dec 17, 2026

This is the first note since the standing permissions (#505, Dec 17).

## Merged into staging

These are the merges from this session. Each one had green CI, Audit C with no
open important finding, a low "scan changes" with 0 findings, and its plan's
checks done. None makes Scribbles less strict about a worry.

- **#504** Score the decider: a job that runs out of time keeps every answer it
  already has. Its 5-job run passed, and the longest step took 4 h 26 min of
  its 320-minute limit.
- **#508** Soften check: it stops when a missing "is it real?" answer could
  hide a row.
- **#510** Soften check: it stops when a missing safety or welfare answer could
  hide a row.
- **#511** Soften check: it stops at part 1 (or at any later part) when the run
  can't finish, so no day's Neurons are spent on a run that can't be used.
- **#513** Soften check: every part has at most 60 rows, the last part too.
  Before this, the last part could hold 263 rows, about 4 days' Neurons.

Another session merged these, under its own plans:

- **#507** Sense stays off in production, locked in the code and in the deploy.
- **#509, #512** Decide mode, PRs 1 and 2. They add the guards and the code that
  applies the line's plain decisions. Nothing calls that code yet.
- **#506** Notes: shadow soften was stopped before building.

## Dropped, and why

- **Shadow soften** (#506, your call, Dec 17): there's no real way to prove it
  works before Scribbles is on in production. It's also too rare to matter:
  there were 3 crowded-house false alarms in 344 sentences.
- **Part 4 of the safe-save work**, a 30-second limit on the model-list request
  (your call, Dec 16): fetch already gives up after about 5 minutes with a
  plain line.
- **Soften, never drop** (#503, Dec 16): it failed its strict check. h222 and
  h223 stay paused.

## Safety calls waiting

1. **Decide mode, PR 2's audits:** its follow-up audit went past 2 rounds, and
   its plan leaves to you whether the code needs another look.
   *Recommended:* no extra look now. PR 2 does nothing until PR 3 adds the Owner
   switch, so give PR 3's Audit C the whole applier as well.
2. **Decide mode on staging** (your step 6.2): this changes REVIEWER_MODE, so
   only you can do it. It waits for all five decide-mode PRs.
   *Recommended:* wait for PR 5.

Nothing from the soften work is waiting on you.
