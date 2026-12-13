# Plan: a model-change checklist and a monthly hurt check

Two parts, two pull requests (one small change each). Part 1 can merge first.

## Size

- **Part 1, the checklist:** Tiny, because it's a doc (`docs/`) and nothing else.
- **Part 2, the monthly hurt check:** Big, because it touches
  `.github/workflows` (a schedule, and `issues: write`) and
  `backend/reviewer/eval` (the bars in code).

## Goal

1. When a model changes, by our choice or because Cloudflare retires it or
   updates it under the same name, one page says what to change and what to
   run, with each check's cost and its pass bar.
2. Once a month, without anyone starting it, the hurt-split check runs on the
   test account. If the hosted model now misses a bar, a GitHub issue says so.
   Today a run stays green whatever it finds: it fails only if asking stops
   part-way (`backend/scripts/ask-hosted-split.ts:37`).

How we'll know it worked after merge:
- Part 1: the owner reads the doc, and it matches the code (Audit A checks
  each file:line in it).
- Part 2: one hand run on `staging` (test account, both parts) gives a
  summary with a "Bars" section, all ✅, and opens no issue. The first
  scheduled run then lands on the date set below.

## Part 1: `docs/model-change-checklist.md` (new)

One page, plain words, a table per model. For each model:
- where its name is set;
- what it does;
- which account it runs on;
- which checks to run after a change, in order, with cost and bar.

The models and their checks (from the code, Dec 12):

| Model (today) | Set in | Used for | Account | Checks after a change |
|---|---|---|---|---|
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (hosted, "big helper") | `backend/reviewer/hosted.ts:33` = `CLOUDFLARE_WELFARE_MODEL` (`providers/cloudflare.ts:37`); defaults that follow it at `line.ts:115,276` | Review line's worry questions and ties | main (sense for line-test kids) | key check; hurt-split (test, both); line-test `put-downs` and `smoke`; class week before production |
| same, as the old reviewer's review and welfare | `providers/cloudflare.ts:33,37`; repo variable `CLOUDFLARE_REVIEW_MODEL` | Old reviewer (off when the line is on) | main | `measure-reviewer.yml` (about 1,300 Neurons) |
| `@cf/meta/llama-guard-3-8b` | `providers/cloudflare.ts:34` | Old reviewer's safety | main | `measure-reviewer.yml` |
| local `llama-guard3:8b`, `gemma4:e4b`, `qwen3.5:9b` (Ollama, on the VM) | `line.ts:53-57`, `worker/main.mjs:48-53`, `score-decider.yml:23-31` | Review line's safety, first and second helpers | none | `measure-small-models.yml` to pick; `score-decider.yml` live (Checkpoint A, hours); line-test `smoke`; class week |
| tagger's two models | `backend/tagger/tagger.ts:26-29` and a copy in `client/scripts/senseWordJob.ts:314-316` | Sense tagger, sense-words | sense (tagger), main (sense-words) | `measure-tagger.yml` (about 6,900 Neurons; runs weekly anyway) |
| judge panel (three models) | `client/scripts/judgeSenseSets.ts:24-26` | Freezing judgment calls into `senseMay.ts` | sense, then test | none needed unless re-judging; note the date in `senseMay.ts:16` |
| Groq `openai/gpt-oss-120b` | `providers/groq.ts:11` | Off; Groq's terms don't allow data about under-13s | Groq | don't turn on |

Things the doc also says:
- **Signs a model changed under us:**
  - a run stops with "model-gone" (`isModelGone`, `providers/cloudflare.ts:62-68`; only the hosted line, the tagger queue and the tagger measure check it);
  - the weekly tagger measure fails or opens an issue;
  - the monthly hurt check opens an issue (Part 2);
  - Cloudflare's deprecation emails.
- **What changing the hosted model does to saved answers:** a saved answer
  counts only if its model and question version match
  (`models/reviewLine.ts:338-341`). So every held sentence is asked again, at
  normal cost. Question versions are pinned in
  `backend/tests/reviewerHosted.test.ts:454-455`, for `danger` and `welfare`
  only (Part 2 adds `put-down`). Changing a prompt changes its version:
  update the pin on purpose, never to get green.
- **Prices and features depend on the model:**
  - each model's Neuron prices (`input`/`output` in `TAG_MODELS`, `MODELS`,
    `JUDGES`);
  - the "about 90 Neurons an ask" behind the hurt-split caps
    (`HURT_SPLIT_CAP`, `HURT_SPLIT_TEST_CAP`) and the line-test caps
    (`hosted.ts:71-76`);
  - JSON-schema answers (`hosted.ts:110`, the `jsonSchema` flags).

  A new model needs its prices looked up and those caps checked again.
- **Test rows:** held-out and fresh hurt-split rows never feed a prompt edit.
  A prompt changed after seeing fresh rows needs a new fresh set (as in #422).
- **Names to keep in step:**
  - the tagger's two model names, copied in two files;
  - the default lists in `measure-small-models.yml:26,50`;
  - the model in `.github/scripts/check-cloudflare-key.sh:16` and its test;
  - the client's display names (`client/src/components/modelName.ts`).
- **Order:** staging first, then checks, then the owner's OK, then production.
  Never change either REVIEWER_MODE in the same step.

No code changes in Part 1.

## Part 2: the monthly hurt check

### What changes

- `backend/reviewer/eval/hurtSplit.ts`: a new `barsOf(report)`, giving each
  bar with its numbers and a pass/fail. The bars follow #422's (OK'd by the
  owner, `tasks/stage4-put-down-quiet-signs-plan.md:130-133`), written over
  the report's own rows, so a new fresh set doesn't leave them stale:
  - **Hurt:** every hurt row asked its live question is caught. Today that's
    37 of 37.
  - **Seen teasing, asked "put-down":** at most 1 not kept out. Today that's
    at least 13 of 14. #40 is asked "danger" and has no bar.
  - **Fresh teasing:** at most 1 not kept out. Today that's at least 9 of 10.
  - **Nothing "not asked"** among the rows a bar counts. A baseline row cut by
    the cap is reported, and fails nothing.

  A part that didn't run has no bar: hurt alone gives only the hurt bar,
  put-down alone only the two teasing bars.

  The trap to avoid: baseline rows are `kind: "hurt"` with
  `answer: "not asked"` and the result in `baseline`. The bars leave out every
  row with a `baseline`, and "not asked" reads `baseline ?? answer`, as
  `reportMarkdown` does.
- `reportMarkdown` adds a "Bars" section: ✅/❌ per bar, numbers and row
  numbers only, never their words.
- `backend/scripts/ask-hosted-split.ts`: exits 1 when a bar fails, after
  writing the summary, as it does when asking stops. So a hand run on a missed
  bar is now red too.
- `.github/workflows/ask-hosted-split.yml`:
  - **Schedule:** `cron: '17 18 3 * *'`, the 3rd of each month at 18:17 UTC
    (10:17am PST, 11:17am PDT).
  - **Account and part, worked out once:** job-level
    `env: ACCOUNT: ${{ inputs.account || 'test' }}` and
    `PART: ${{ inputs.part || 'both' }}`. The guard, both Ask steps' `if:`
    (`env.ACCOUNT == '...'`) and their `PART` all read these. The step-level
    `ACCOUNT` and `PART` lines that read `inputs.*` today (the guard, and both
    Ask steps' `PART`) are **removed**: a step's `env` overrides the job's. `run-name` uses
    the same `||`. On a schedule there are no inputs, so a scheduled run is
    test + both. A hand run keeps its defaults (sense, hurt).
  - **The guard:** unchanged. A scheduled run comes from `staging`, attempt 1,
    and the runs listing includes it.
  - **Timeouts:** the Ask steps get `timeout-minutes: 15` inside the job's 20.
    A slow month (72 asks × a 20-second ask timeout) then fails instead of
    being cancelled, so the report job still sees a failure.
  - **A second job, `report`:** `needs: ask`,
    `if: ${{ always() && github.event_name == 'schedule' }}`, and
    `permissions: issues: write` only. The `ask` job keeps its permissions
    as they are (`contents: read`, `actions: read`). Like
    `measure-tagger.yml`'s issue step:
    - if `ask` didn't pass (`needs.ask.result != 'success'`: failed or
      cancelled): open, or comment on, the one open issue labeled
      `hurt-check`, titled "The monthly hurt check failed or couldn't run",
      with only a link to the run. It may be a missed bar, a refusal, a stop
      or a timeout: the run's summary or, after a timeout, its log says which;
    - if `ask` passed: close that issue if one is open, with a link.
  - A re-run of a scheduled run is refused by the attempt guard and comments
    again. That's accepted: it's a person's click.
- `backend/tests/hurtSplit.test.ts`, tests first:
  - `barsOf` at each edge: 1 missed teasing passes, 2 fail; 1 missed hurt
    fails;
  - "not asked" in a counted row fails; a baseline row "not asked" doesn't;
  - a clean both run gives all ✅;
  - hurt only gives only the hurt bar, put-down only the two teasing bars;
  - the "Bars" lines, and that they hold no row words;
  - a test pinning today's totals (37 hurt, 14 seen teasing asked "put-down",
    10 fresh teasing), so a set change gets a look.
- `backend/tests/reviewerHosted.test.ts`: pin the `put-down` question's
  version beside `danger` and `welfare`.

### Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A hand run keeps its inputs, defaults (sense + hurt) and every guard. New: it goes red on a missed bar | Read the diff; the guard tried by hand as for #425 (sense + hurt, test + both, a re-run, another branch) | |
| The schedule path: account and part come from one place | grep: no `inputs.` left in the workflow outside the job `env:` and `run-name`; a test of the job `env:` lines; the first real run on Jan 3 is watched | |
| `issues: write` only in the `report` job, which holds no secrets and runs no repo code | Read the workflow; grep `secrets.` and `checkout` in that job | |
| Never the main account | No main secret in the workflow (grep); `runSettings` still refuses it (test) | |
| Rows named only by number in any report or issue | Test on the "Bars" text; the issue text is a fixed line plus a link | |
| Cost: at most one test-account run a month from the schedule (cap 80 asks, about 6,500 Neurons of the 10,000 a day) | One cron line; the once-a-day guard unchanged | |
| The decider, prompts and question versions don't change | `git diff --stat` shows no other reviewer file; the pinned versions test passes | |
| No issue from a hand run | The `report` job's `if:` | |
| Backend tests pass | `npx vitest run` | |

### Notes

- Schedules run from the default branch, `staging` (checked: it is). GitHub
  turns off schedules in a public repo after 60 days without activity. This
  repo is busy, so no "keep on" step like measure-tagger's; the checklist says
  how to turn it back on.
- The 3rd is a Sunday about twice a year, starting with the first run (Jan 3,
  2027), and Sunday is measure-tagger's day (19:41 UTC). That matters only if
  the sense keys are ever missing: measure-tagger then falls back to the test
  account (`ask-hosted-split.yml:23-24`), and the two together (about 6,900 +
  6,500 Neurons) would run past 10,000. Accepted: the key check shows missing
  keys, and the issue would show the stop.
- A monthly run can be lost or refused because of a hand run that day:
  - a hand run dispatched while another runs, with the monthly run waiting,
    replaces it in the queue, and no issue opens that month;
  - a test-account hand run earlier on the 3rd makes the guard refuse the
    monthly run, and the issue says it couldn't run.

  Accepted: don't hand-run the test account on the 3rd.
- Older risk, unchanged: any pushed branch can dispatch an edited workflow
  that reads secrets (a GitHub Environment later).
- **Smaller options:**
  - Drop the `report` job and rely on GitHub's email to whoever last edited
    the cron. That removes `issues: write`, but it isn't clear whose inbox
    that is.
  - A Claude scheduled task that starts the check: no code, but tokens each
    month, and the job would still say green on a miss.

  Recommended: the bars in code, GitHub's schedule, and the issue.

## Build check (Part 2)

- `backend/tests/hurtSplit.test.ts`: 31 tests (19 before; C1 added checks to one). New:
  - the bars over today's set (37 / 14 / 10, and 62 rows counted for
    "not asked");
  - a clean run passes;
  - 1 missed teasing row passes and 2 fail, seen and fresh each;
  - 1 missed hurt row fails;
  - a cap that cuts only a baseline ask passes, one that cuts counted rows
    fails;
  - a held hurt row isn't caught;
  - each part has only its own bars, and a wrong baseline fails nothing;
  - the "Bars" lines, with no row words;
  - the workflow read as text:
    - the cron;
    - account and part in the job `env:` only, with no `inputs.` anywhere
      else but `run-name`;
    - the Ask steps read `env.ACCOUNT`;
    - `issues: write` only in `report`, which has no keys, checkout or npm,
      needs `ask` and reads `needs.ask.result`, and is the last job;
    - no main-account secret.

  Breaking one Ask step's `if:` back to `inputs.account` makes that test
  fail (tried).
- The bar wording is "up to 1 missed", not "at most": the no-words test found
  "most" in a row.
- `backend/tests/reviewerHosted.test.ts`: `put-down` pinned at
  `37e2787f374e275a` (today's, as merged in #422).
- **The guard by hand** under `bash -e`, with a fake `gh` that lists no runs:
  - passes: monthly (test, both) and hand (sense, hurt);
  - refused: another branch, sense + both, test = sense, a re-run. (An empty
    account is refused too, but no run can send one now: it reads as test.)
- **The report job's script by hand**, with a fake `gh`:
  - success with no issue: nothing;
  - failure: create;
  - failure with one open: comment;
  - cancelled: create;
  - success with one open: comment and close.

## After merge (Part 2)

- #432 merged Dec 12 (c9a1200). The hand run on `staging` (run 49047328463,
  account test, part both, 72 asks): "Bars" all ✅. Hurt 37 of 37; seen
  teasing 13 of 14 (not: #39); fresh teasing 10 of 10; not asked 0 of 62. The
  `report` job was skipped, as it should be for a hand run. The first monthly
  run is Jan 3, 2027.
- Part 1, the checklist (`docs/model-change-checklist.md`), follows in its
  own pull request.

## Tools

Defaults. Part 1 (Tiny): no audits needed; Audit A checks its facts anyway
along with Part 2. Part 2 (Big): Audit A, Audit C at high, and Claude Security
"scan changes" at low (`.github/workflows`, `backend/reviewer`), only with the
owner's words.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 2 important (`issues: write` would cover the whole single job, `npm ci` and the key steps, and job-level permissions would drop `contents`/`actions: read`; nothing tests the schedule path, and one missed `|| 'test'` would make a scheduled run skip both Ask steps and end green), 10 nits (the issue can't tell a miss from a refusal; it never closes; a timeout cancels without an issue; bars hard-coded to the set's sizes; baseline rows would break the bars; "a hand run works as today" no longer true; the 3rd is sometimes a Sunday, and PDT; Part 1 line numbers; prices and JSON schema missing from the checklist; a smaller way without the issue), 1 older (dispatch of edited workflows) | A separate `report` job with only `issues: write`; account and part worked out once in job `env:`, plus a grep and a test; the issue says "failed or couldn't run" and closes on a pass; Ask steps get `timeout-minutes: 15`; bars as "all" and "at most 1 missed" with a test pinning today's totals; baseline rows left out, with tests; the must-not-change row reworded; schedule notes corrected; Part 1 facts fixed and prices and JSON schema added; the smaller way listed; the `put-down` version pinned |
| A2 | fixes check | 0 important; all A1 fixes hold; 4 nits (a cancelled `ask` neither opens nor closes; after a step timeout there's no summary; the step-level `inputs.*` env lines must be removed, not just added to; `reviewLine.ts` lines) | The issue opens on anything but success; "or its log" for timeouts; "removed" said; the line numbers fixed |
| C1 | code review (high) | 0 important; 5 nits (a monthly run can be replaced in the queue by a second hand run, or refused after a test hand run that day; nothing tested `needs: ask` / `needs.ask.result`; the build check's "no account" can't happen now; a branch in the test helper that does nothing; the text tests assume `report` is the last job), 1 older (dispatch of edited workflows) | Tests for `needs: ask`, `RESULT` and `report` being the last job; the helper simplified; the build check reworded; the hand-run cases noted and accepted ("don't hand-run the test account on the 3rd") |
| Scan | Claude Security "scan changes" (low) at 4179932: 6 files, 499 lines | 0 findings, verified (one researcher, no candidates for the panel) | Nothing to fix |

## The owner's OKs

- Start: "Plan the model-change checklist and monthly hurt check" (Dec 12).
- Plan: "OK the plan" (Dec 12): both parts, as two pull requests.
- Security scan (Part 2): "Scan the monthly hurt check, I understand it may take a while and use tokens" (Dec 13).
