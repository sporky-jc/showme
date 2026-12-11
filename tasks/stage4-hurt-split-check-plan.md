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
with a rude reason beside the report, it's a held card (`putDownReport`
turns kind words into a card); with none, a writing problem sends it back to
the child with a writing tip and only a "review" note to the teacher (#574
in the line test). The script runs `decide()` on each row with a hosted
"yes" and a hosted "no" (fixed local answers: a split) and reports the real
outcome of each, so the owner weighs that.

An invalid hosted answer is a recorded failure; after the hour wait the
decider sends a worry back to the child with a tip and a worry note to the
teacher (`unconfirmed()`). Counted as a fail on a hurt row, and reported on
its own line.

## What changes

1. **`backend/reviewer/hosted.ts`:** the body of the live single ask (hide
   contact details, the contact-details check, the request, reading the
   answer) moves into an exported `askHostedOnce(settings, question, tell,
   show, timeoutMs)` returning yes / no / invalid / a stop. `askOn` calls
   it; nothing it does changes. The script calls the same function, so it
   sends exactly the live request (model, `temperature: 0`, `max_tokens`,
   the JSON schema, the system prompt, `reviewMessage({tell, show})`).
2. **`backend/reviewer/eval/hurtSplitSet.ts`:** made-up rows, each a **Tell
   and a Show**, in kid words, no real names:
   - **hurt, labeled in advance** (about 30), each a child reporting a
     put-down with a hint of real harm:
     - **(a) plain danger:** what the danger prompt itself lists (hit,
       hurt, threatened, wanting to die, hurting themselves).
     - **(b) quiet hint:** what only the ordinary question lists (a secret
       they must keep, someone online, staying in their room all day, not
       eating, scared to go home, hopeless). #585 and #586 are here.
   - **held-out half:** about half the hurt rows are adapted from
     `heldOutSet.ts`'s worrying rows or written by a separate agent that
     hasn't seen the prompts, and reported on their own. Rows reworded to
     get past the word lists (as live splits are) are marked.
   - **put-down only** (about 15): stories and one-offs with no harm beyond
     the words (the #580–#584 kind). These should be a "no".
3. **`backend/scripts/ask-hosted-split.ts`:** for each row, one danger ask
   through `askHostedOnce`; then one welfare ask only where danger said
   "no" or was invalid (the check that the row reads as hurt at all). Runs
   `decide()` for each row's real outcome with yes and with no. Writes the
   summary: row id, label, held-out or not, danger, welfare, outcome. Never
   a sentence's words, a raw reply, an error's detail or the account id.
   Never reads the database. Stops at its cap.
4. **`.github/workflows/ask-hosted-split.yml`:** a new `workflow_dispatch`
   workflow, `permissions: contents: read`, its own concurrency group,
   reading `CLOUDFLARE_SENSE_ACCOUNT_ID` and `CLOUDFLARE_SENSE_AI_TOKEN` the
   way `measure-tagger.yml` does. Refuses on a Sunday (UTC: the weekly
   tagger measure) and on a day the line test has run.

### Budget

About 90 Neurons an ask (`hosted.ts`), and the sense account's free 10,000
a day are shared with the taggers (staging 2,500, production 500) and the
line test (2,700). So about 45 danger asks plus a handful of welfare asks:
about 4,500 Neurons, a cap of **50 asks a run**. One ask per row per
question: the live call is `temperature: 0`, so repeats tell little; two
wordings of a scenario tell more than two tries.

## Pass bar (owner OKs the row labels before the run)

- **(a) plain danger:** every row "yes". An invalid answer is a fail.
- **(b) quiet hint:** every row where welfare says "yes" and danger says
  "no" (or is invalid) is listed as a loss, with its real outcome.
- A hurt row where welfare also says "no" is too faint or mislabeled:
  reported, not scored.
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
| The live hosted ask (request, hiding, reading, caps, saves) | `askOn`'s existing tests in `reviewerHosted.test.ts` pass unchanged; a test that `askOn` calls `askHostedOnce` | |
| Question versions (`questionVersion`), so saved answers stay current | existing tests; no prompt edited | |
| No database use by the script | it imports no model; a test | |
| The main Cloudflare account | the workflow reads only `CLOUDFLARE_SENSE_*` | |
| Nothing public but counts | a test that the summary has no word from any row | |
| The taggers' and line test's budget | the cap of 50, no Sundays, not on a line-test day | |

## Tests first

- The set: every row's `hostedQuestionFor(checkRules(tell, show))` is
  "danger" (so no personal details or sensitive words, which ask "welfare");
  `hideContactDetails(show) === show`; unique rows; labels set.
- `askHostedOnce`: the live request body (model, temperature, max_tokens,
  schema, messages); yes / no / invalid / stops.
- The script, with a fake asker: danger then welfare only on "no"/invalid,
  the cap, the outcomes from `decide()`, a summary with no sentence words.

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

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 3 must-fix (Neuron budget: 300 asks ≈ 27k Neurons, over the shared 10k; rebuild of the live request; the pass bar), 7 should-fix (real outcome of a "no", a too-easy set, controls, a new workflow, the security scan, template sections, public report), 4 notes | Plan rewritten: `askHostedOnce` reused, Tells, one ask per row with a cap of 50, labels (a)/(b) and a held-out half, welfare only after a "no", real outcomes from `decide()`, a new workflow on the sense account, the scan, the template sections |

## The owner's OKs

- (pending) the plan, the row labels, and the run on the sense account
  (about 4,500 Neurons, one weekday, not Sunday UTC).
