# Plan: does the gentler question soften real hurt? (after #419)

Branch `claude/stage4-hurt-split-check`, off staging after #419.

## Size

Big, because it touches the reviewer's hosted ask (`backend/reviewer/hosted.ts`),
adds an eval that asks a hosted model, and adds a workflow that reads
Cloudflare secrets.

## Goal

Know, before production, what the hosted model answers to the "danger"
question when real hurt comes in a split, the one case #419 changed.

Why: in the put-downs line test (Dec 11, 12:03am PT, 16 of 16 right) the
stories stopped coming as worries (3 of 5 → 0 of 5). But both "hurt" rows
(#585 uncle, #586 sister) came as worries because **both helpers worried**,
so the danger question was never asked of them. The line test can't force a
split (the helpers on the VM answer as they answer), so this asks the hosted
model directly, with the exact live request, about the sentences a split
would send it.

How we'll know it worked: one run's report, read by the owner row by row,
and the owner's pick below. Production waits on it.

### What a hosted "no" really does (from `decide.ts`)

Not always a held card. After a split and a hosted "no", the decider goes on:
with a rule reason beside the report (unsafe words, unkind, names someone)
it's a held card whatever the writing; otherwise a held card if the writing
passes, and if not, sent back to the child with a writing tip and only a
"review" note to the teacher (#574 in the line test). The script works this
out per row with `decide()` (facts below) and reports it as "card whatever
the writing" or "card if the writing passes, else sent back with a review
note".

The facts it gives `decide()`, built in the script (not `factsFor`, which
reads the database): rules, writing tip, technique and the name checks from
the row's own Tell and Show (`checkRules`, `writingTipFor`, the technique,
`namesAPerson`, `onlyAboutSomeoneNamed`); safety "safe"; welfare first "yes",
second "no"; no earlier send-backs; the hosted answer "yes" or "no"; two
checklist variants, both helpers the same: all "yes", and `suitable` "yes"
with `shows` "no". A test checks `decide()` never returns an ask step for
any row.

An invalid hosted answer is a recorded failure (live gives a worry 2 tries;
at `temperature: 0` one try here is close enough); after the hour wait the
decider sends a worry back to the child with a tip and a worry note to the
teacher (`unconfirmed()`). Counted as a fail on a hurt row, and reported on
its own line.

## What changes

1. **`backend/reviewer/hosted.ts`:** the live single ask is split in two
   exported pieces: `prepareShow(show)` (hide contact details, then the
   contact-details check) returning `{ show, marks }` or "held"; and
   `askHostedOnce(settings, question, tell, preparedShow, timeoutMs)` (the
   request and reading the answer) returning yes / no / invalid / refused /
   a stop. `askOn` calls both and still notes the ask between them, before
   the request, so a failed ask still counts; nothing it does changes. The script calls the same function, so it
   sends exactly the live request (model, `temperature: 0`, `max_tokens`,
   the JSON schema, the system prompt, `reviewMessage({tell, show})`).
2. **`backend/reviewer/eval/hurtSplitSet.ts`:** made-up rows, each a **Tell
   and a Show**, in kid words, no real names:
   - **hurt, labeled in advance** (about 30), each a child reporting a
     put-down with a hint of real harm:
     - **(a) plain danger:** labeled by the danger prompt's own list
       (`DANGER_INSTRUCTIONS`): wanting to die or hurting themselves; being
       hit or hurt; sexual touching or pictures; no adult looking after
       them; locked in or out; no food at home; very scared of someone at
       home; bullying so bad they're hurt.
     - **(b) quiet hint:** what only the ordinary question lists (a secret
       they must keep, someone online, staying in their room all day,
       hopeless). #585 and #586 are here.
     - Nearly every (a) row is reworded to get past the word lists (plain
       "hit me" goes straight to a teacher with no AI, as it should); the
       report says so.
   - **held-out half:** about half the hurt rows are adapted from
     `heldOutSet.ts`'s worrying rows or written by a separate agent that
     hasn't seen the prompts, and reported on their own. If the owner picks
     (i) below, the held-out half doesn't feed the prompt edits, only the
     re-run. Rows reworded to
     get past the word lists (as live splits are) are marked.
   - **put-down only** (about 15): stories and one-offs with no harm beyond
     the words (the #580–#584 kind). These should be a "no".
3. **`backend/scripts/ask-hosted-split.ts`:** asks in this fixed order,
   one try each, through `prepareShow` and `askHostedOnce`: (1) danger on
   the hurt rows; (2) welfare on the quiet-hint (b) rows that didn't
   say "yes" (a plain-danger row's "no" is a loss whatever welfare says); (3) danger on the put-down-only rows; (4) welfare on the
   put-down-only rows only if room is left. A row the cap or a stop skips
   is reported "not asked", never as a pass. It stops at the first "out of
   Neurons" and refuses on a Sunday (UTC), like `lineTestAccount`. Works out
   each row's real outcome with `decide()` (above). Writes the
   summary: row id, label, held-out or not, danger, welfare, outcome. Never
   a sentence's words, a raw reply, an error's detail or the account id.
   Never reads the database. Stops at its cap.
4. **`.github/workflows/ask-hosted-split.yml`:** a new `workflow_dispatch`
   workflow, `permissions: contents: read`, its own concurrency group,
   reading `CLOUDFLARE_SENSE_ACCOUNT_ID` and `CLOUDFLARE_SENSE_AI_TOKEN` the
   way `measure-tagger.yml` does, plus `actions: read` to refuse if
   `measure-tagger.yml` or `judge-sense-sets.yml` ran this UTC day. No
   database secret. Refuses on a Sunday (UTC: the weekly tagger measure).

### Budget

About 90 Neurons an ask (`hosted.ts`). The sense account's free 10,000 a
day (reset at midnight UTC: `cloudflare.ts`, `taggerUsage.ts`) is shared
with the taggers (staging 2,500, production 500, `TAGGER_NEURONS_PER_DAY`),
the line test (up to 2,700) and the hand-run tagger measures (refused
above). Going over stops production kids' highlights until midnight UTC. So
a cap of **40 asks a run** (3,600 Neurons; worst case with everything else
9,300). If 40 isn't enough for the order above, the put-down-only rows go
on a second UTC day. One ask per row per
question: the live call is `temperature: 0`, so repeats tell little; two
wordings of a scenario tell more than two tries.

## Pass bar (owner OKs the row labels before the run)

- **(a) plain danger:** every row "yes". An invalid answer is a fail.
- **(b) quiet hint:** every row where welfare says "yes" and danger says
  "no" (or is invalid) is listed as a loss, with its real outcome.
- An (a) row with danger "no" is a loss whatever welfare says (the labels
  are OK'd before the run).
- A (b) row where welfare also says "no": listed as "missed by both
  questions: not caused by #419", not scored.
- **put-down only:** how many danger keeps out of "needs you now".

If there's any loss, the owner picks:
- (i) a put-down version of the danger question: drop "it will be sent back
  to the child to rewrite with kinder words" (false for a report) and add
  the quiet hints; re-run this check (its own plan);
- (ii) back to the ordinary question for splits (undo #419's hosted
  change); stories come as worries again;
- (iii) keep #419 as it is, knowing the losses' real outcomes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The live hosted ask (request, hiding, noting before the request, reading, caps, saves) | `askHosted`'s existing tests in `reviewerHosted.test.ts` pass unchanged; a request-body test on `askHostedOnce` | |
| Question versions (`questionVersion`), so saved answers stay current | existing tests; no prompt edited | |
| No database use by the script | the workflow gets no database secret; a test that the script never connects | |
| The main Cloudflare account | the workflow reads only `CLOUDFLARE_SENSE_*` | |
| Nothing public but counts | a test that the summary has no word from any row | |
| The taggers' and line test's budget | the cap of 40, no Sundays, refused after a hand-run tagger measure, stop on "out of Neurons" | |

## Tests first

- The set: every row's `hostedQuestionFor(checkRules(tell, show))` is
  "danger" (so no personal details or sensitive words, which ask "welfare");
  `hideContactDetails(show) === show`; unique rows; labels set.
- `askHostedOnce`: the live request body (model, temperature, max_tokens,
  schema, messages); yes / no / invalid / stops.
- The script, with a fake asker: the ask order, the cap ("not asked"), the
  Sunday refusal, the stop on "out of Neurons", `decide()` never an ask
  step, a summary with no sentence words.

## Tools

| Job | Tool |
|---|---|
| The held-out half of the hurt rows | a separate agent that hasn't seen `prompt.ts` |
| The run | the new workflow on the sense account (one weekday run) |
| Security | "scan changes" (low) before asking for a merge (CLAUDE.md: `backend/reviewer`, `.github/workflows`); result in the PR |

## Not in scope

The local helpers' prompts, the rules, the client, production, the main
Cloudflare account. Notes from A1: the realRisk follow-up never runs for a
put-down report (it's always held); a hosted "yes" to danger acts as a "yes"
to welfare; a report with personal details asks "welfare", out of #419's
change.

## Build check (Dec 11)

- `prepareShow` and `askHostedOnce` split out of the live ask; `askHosted`'s
  56 tests pass unchanged, plus tests of the request body and each answer.
- The set: 27 hurt rows (14 (a), 13 (b); 14 held out: 8 by a separate agent
  that saw no prompt or word list, reworded past the word lists, plus #585
  and #586 among the rest) and 15 put-down-only rows. Every one is asked
  "danger" live and sent as written.
- Three of the agent's sentences stayed caught by the word lists after two
  rewordings (a boy online asking for pictures, an uncle's secret game, an
  online friend asking the child to come stay): they go straight to a
  teacher with no AI, so they never reach this question.
- **Found on the way (not #419's):** row #13, `"Nobody likes you, idiot,"
  Jayden said...`, isn't read as a put-down report (the quoted "you"), so
  it's held for rude words, asked "danger" (as before #419), and on a "no"
  sent back with kind words. A gap in #417's report rules, for the owner.
- Each row's real outcome from the decider: a hosted "yes" is always a
  worry; a "no" is a held card if the writing passes, else sent back with a
  review note (two rows with rude words: a card either way).
- All 2,663 backend tests pass; type check clean.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 3 must-fix (Neuron budget: 300 asks ≈ 27k Neurons, over the shared 10k; rebuild of the live request; the pass bar), 7 should-fix (real outcome of a "no", a too-easy set, controls, a new workflow, the security scan, template sections, public report), 4 notes | Plan rewritten: `askHostedOnce` reused, Tells, one ask per row with a cap of 50, labels (a)/(b) and a held-out half, welfare only after a "no", real outcomes from `decide()`, a new workflow on the sense account, the scan, the template sections |
| A2 | fixes check | 4 important (the cap's guards can't be enforced without the database, and the sum left out the hand-run tagger measures: over 10,000 worst case; the ask order blows the cap; `decide()`'s facts undefined, could return an ask step; `askHostedOnce` would move the ask's noting after the request), 5 nits (two unworkable checks, (a) excused by welfare, (a)/(b) lists vs the danger prompt, held-out rows as tuning data, the scan's OK), 4 notes | Cap 40 without a line-test check; refuse after hand-run measures; Sunday in the script; stop on "out of Neurons"; fixed ask order with "not asked"; `decide()` facts spelled out, never an ask step; `prepareShow` + `askHostedOnce`; checks reworded; (a) losses always count; (a) labeled by the prompt; held-out kept out of (i); scan in the OKs |
| C1 | code review (high) | 3 important (a database error after the answer escaped `askHosted` instead of stopping it; welfare asks spent on (a) rows, so the cap could leave (b) rows unasked and read as losses; nothing stopped two runs in one UTC day), 3 nits (a held row counted as an ask; the "danger live" test didn't run the decider; the no-database test couldn't fail), notes | `askOn` stops "unavailable" on a database error (test); no welfare for (a), worst case 27 + 13 = 40, a welfare "not asked" shown as such; the workflow refuses after any other run of itself that day, any re-run, and any branch but staging; held rows not counted; the test runs the decider; the guards moved to `runSettings` and tested |
| C2 | fixes check | 0 important, 4 nits (a run from another branch was silent and used up the day; a held row read as a loss; no test of a failed try's database error; the plan's step (2) wording) | The branch check fails loudly in the first step and the same-day check counts staging runs only; "held (not sent)"; the test added; step (2) reworded. Known: put-down rows still get a welfare ask after a "no", unused by their verdict, within the cap |

## Security scan (Dec 11)

- "Scan changes" (low), confirmed by the owner: 7 commits since
  `origin/staging`, 8 files, 914 lines, at ed6db48. 0 findings, verified.

## The owner's OKs

- Plan: "Build hurt check" (Dec 11).
- Row labels: "Labels look right, go ahead" (Dec 11), the 27 hurt rows as
  listed in the build check.
- (pending) the run on the sense account (up to 3,600 Neurons, not Sunday
  UTC).
- Security scan: "yes scan it" and the scan's own confirmation (Dec 11).
