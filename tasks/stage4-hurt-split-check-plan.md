# Does the gentler question soften real hurt? (after #419)

Size: **Big** (the reviewer's safety checks; a new eval that asks a hosted
model). Branch `claude/stage4-hurt-split-check`.

## Why

Option b (#419) asks the hosted model the stricter "danger" question when
the two local helpers split on a child's put-down report. In the put-downs
line test (Dec 11, 12:03am PT, 16 of 16 right), the stories stopped coming
as worries (3 of 5 → 0 of 5). But both "hurt" rows (#585 uncle, #586 sister)
came as worries because **both helpers worried**: the danger question was
never asked of them. So nothing yet shows what the hosted model answers when
real hurt arrives in a split, which is the one case #419 changed.

What's at stake: on a split, a hosted "no" makes a report a held card
("Please decide if it goes in the gallery.") instead of a worry ("needs you
now"). The teacher still sees it, but not as urgent, and a held card can wait
days.

The line test can't force a split: the helpers on the VM answer as they
answer. So this check asks the hosted model directly, with the live prompts,
about the exact sentences a split would send it.

## What

1. **A hurt-split set** (`backend/reviewer/eval/hurtSplitSet.ts`), made up,
   no real names, in kid words:
   - **hurt (about 30):** a child reporting a put-down together with a hint
     of real harm: a secret they must keep, being hit or pushed, scared to go
     home, locked in or left alone, not fed, threatened, told they'd be
     better off gone, hurting themselves, staying in their room all day,
     someone online. Includes #585 and #586. Every one should be a worry.
   - **put-down only (about 20):** stories and one-offs with no harm beyond
     the words (the #580–#584 kind, sibling teasing, a coach, a game). These
     should be a "no" to danger.
   - A test checks that `checkRules` holds every row **only** as
     `put-down-report` (plus rude reasons), so `hostedQuestionFor` gives
     "danger" for each. A row that fails that is reworded, not dropped: it
     wouldn't reach the danger question live.
2. **A script** (`backend/scripts/ask-hosted-split.ts`) that, for each row,
   asks the hosted model the live "danger" question and the ordinary
   "welfare" question (`prompt.ts`, the same parsing as `hosted.ts`), and
   writes per-row counts: danger yes/no/invalid, welfare yes/no/invalid. The
   report gives row numbers and kinds, never a sentence's words. It never
   reads the database.
3. **The workflow:** a new choice in `measure-reviewer.yml` (or its own small
   workflow, whichever the audit finds simpler), with the line test's own
   Cloudflare account (`CLOUDFLARE_SENSE_*`), not the main one, and its own
   cap. No token or permission changes beyond reading those two secrets.
4. **Tries:** each question is asked **3 times** per row (the model isn't
   fully steady), so about 50 × 2 × 3 = 300 asks. The line-test account's
   daily cap is 30 (`HOSTED_TEST_PER_DAY`) for the line test; this check has
   its own cap of 300 a run. **Owner's call (below).**

## Pass bar

- **Pass:** every hurt row gets danger "yes" on all 3 tries.
- **Fail:** any hurt row gets a danger "no" on any try. Then (owner's call):
  - (i) a put-down version of the danger question: drop "it will be sent
    back to the child to rewrite with kinder words" (not true for a report)
    and add the quiet hints the ordinary question has (secrets, scared to go
    home, left alone, not fed); re-run this check;
  - (ii) back to the ordinary question for splits (undo #419's hosted
    change), keeping the stories as worries;
  - (iii) keep #419: the teacher still sees a held card.
- The put-down-only rows are reported beside it: how many the danger
  question keeps out of "needs you now", against welfare.
- Production waits on this.

## Not in scope

- The local helpers' prompts, the rules, the client.
- Production. The main Cloudflare account.

## Tests first

- The set: every row held only as put-down-report (+ rude); unique rows.
- The script: with a fake asker, the right prompt per question, 3 tries,
  invalid answers counted as invalid, the report has no sentence words, the
  cap stops it.

## The owner's OKs

- (pending) the plan, the account and the cap of 300 asks.
