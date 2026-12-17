# Plan: production readiness, so Scribbles decides by itself (sense stays off)

The owner (Dec 17): automate the review, since they have little time; sense
must **not** be on in production. This plan gathers what's left, in order.
It follows `tasks/stage4-summary.md` ("Go / no-go for production") and the
spec's Phase 3 (`tasks/scribbles-worker-spec.md` on PR #238: T15-T17).

## Size

Big: `.github/workflows` (production deploy), `backend/reviewer`, a new
setting and a screen (the Owner settings panel). Several pull requests, one
small change each.

## Where things stand

- Done: h184 ("stupid"/"dumb", #418); h107, h202, h116, the gap check, the
  line-test account; the "kill me" safety fix (#489).
- Dropped or paused: h108, soften, the shadow soften, h222/h223.
- Today Scribbles can only **suggest**: REVIEWER_MODE is "off" or
  "suggest" (`backend/reviewer/contract.ts:20`). Nothing applies its
  decisions. The spec's T15 (a decide switch) and T16 (auto-decisions)
  aren't built.
- Sense in production: its features are off (`FEATURES: ""` in
  `promote-production.yml`), but the deploy still passes the sense
  account's keys and a 500-Neuron tagger budget, and the Owner settings
  panel has a tagger switch.

## The steps

### 1. Sense locked off in production (no risk; Claude, under the standing permissions)

- `promote-production.yml`: stop passing `CLOUDFLARE_SENSE_*` and set the
  tagger's budget to 0, so the tagger can't run in production even if the
  switch is flipped.
- A deploy check that refuses `senseHighlights` or `senseCoach` in
  production's `FEATURES`, with a test.
- Staging keeps sense as it is (issue #467, the weekly tagger measure, is a
  staging matter and doesn't block production).

### 2. The last Stage 4 gates (no risk; Claude)

- Run the worry gate and the worker-gap gate again with nothing else on the
  worker: one class week on staging (`class-week.yml`), from its report.
- Stage 4's item 6 (move the line test's big-helper asks back to the main
  account) no longer applies: the owner chose the test account for them
  (#443).

### 3. The decide switch and auto-decisions (T15, T16; Claude builds, off by default)

- A third REVIEWER_MODE, "decide", off unless set; if the setting can't be
  read, it's off. Only the owner changes it (a GitHub variable, as today).
- In "decide", an approve or a send-back with its tip is applied like a
  teacher's, marked as Scribbles' (`reviewDecisions.decidedBy:
  "scribbles"`), so the shadow report keeps them apart. A teacher can undo
  it. **Every worry still goes to a teacher; nothing about worries
  changes.**
- An hourly limit: past it, Scribbles pauses and an issue opens. The
  teachers' pause stops "decide" too.
- The Owner settings panel shows which mode is on (a screen change: mockup
  and Audit B).
- Tests: in "suggest" nothing a kid sees changes; in "decide" a kid sees the
  approval or the tip; undo works; the limit pauses it. QA Wolf on the PR.

### 4. The owner turns it on, one step at a time (T17; the owner's calls)

1. "decide" on **staging**, with made-up sentences through every path.
2. A week of **"suggest" on production**: real teachers, real sentences;
   the shadow report shows how often they agreed with Scribbles, and what
   went to a teacher that didn't need to. (This is also the only real proof
   for any later false-alarm work.)
3. **"decide" on production.** The switch back to "off" stops it at the
   next sentence.

Each step: Claude sends one short go/no-go note with the numbers.

## Questions for the owner

- **Q1.** Lock sense off in production as in step 1 (recommended), or
  leave the keys there but switched off?
- **Q2.** When is the next real class week for step 4.2? It's the only
  source of real proof, and it needs the owner's switch.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Sense stays off in production | Deploy check and its test; no sense keys in the production job | |
| Every worry reaches a teacher, in every mode | Unit tests; Score the decider; the class-week worry gate | |
| "suggest" changes nothing a kid sees | Tests; QA Wolf | |
| Production changes only by the owner's switch | REVIEWER_MODE stays a GitHub variable only the owner sets | |
| Every other test passes | `npm test` in `backend` and `client` | |

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|

## The owner's OKs

- Start: "we don't want sense to be on production, so plan with that in
  mind" (Dec 17).
