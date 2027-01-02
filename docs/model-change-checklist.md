# Changing an AI model

Use this page when an AI model changes: because we pick a new one, because
Cloudflare retires one, or because Cloudflare updates one under the same
name. Line numbers are as of Dec 12, 2026; if one has moved, search for the
name.

## Signs a model changed under us

- A run stops with "model-gone": Cloudflare answered 404 or 410, or error
  5007 ("No such model") or 5028 ("deprecated")
  (`isModelGone`, `backend/reviewer/providers/cloudflare.ts:62-68`). Only the
  review line's hosted asks, the tagger queue and the tagger measure check
  for this. The old reviewer doesn't.
- The weekly tagger measure (`measure-tagger.yml`, Sundays) fails, turns off
  "AI highlights for kids" on staging and opens an issue.
- The monthly hurt check opens a `hurt-check` issue.
- Cloudflare emails that a model is being retired.

## The models

| Model (Dec 12) | Name set in | Used for | Account | After a change, run |
|---|---|---|---|---|
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, the hosted model ("big helper") | `backend/reviewer/hosted.ts:33` (`HOSTED_MODEL` = `CLOUDFLARE_WELFARE_MODEL`, `providers/cloudflare.ts:37`); `line.ts:115,276` follow it | The review line's worry questions and ties | main; test for line-test kids on staging | 1, 2, 3, 4 below |
| the same model, as the old reviewer | `providers/cloudflare.ts:33` (`CLOUDFLARE_REVIEW_MODEL`; the repo variable of that name overrides it) and `:37` | The old reviewer's review and welfare check (not used while the review line is on) | main | 5 |
| `@cf/meta/llama-guard-3-8b` | `providers/cloudflare.ts:34` | The old reviewer's safety check | main | 5 |
| local `llama-guard3:8b`, `gemma4:e4b`, `qwen3.5:9b` (Ollama, on the VM) | `backend/reviewer/line.ts:53-57`, `worker/main.mjs:48-53`, `score-decider.yml` (its inputs) | The review line's safety, first and second helpers | none | 6, 7, 9, then 3 and 4 |
| `@cf/meta/llama-3.3-70b-instruct-fp8-fast` and `@cf/mistralai/mistral-small-3.1-24b-instruct` | `backend/tagger/tagger.ts:26-29`, **and** a copy in `client/scripts/senseWordJob.ts:314-316` | The sense tagger and the sense-words job | sense (tagger), main (sense-words) | 8 |
| `@cf/google/gemma-4-26b-a4b-it`, `@cf/zai-org/glm-4.7-flash`, `@cf/openai/gpt-oss-120b` | `client/scripts/judgeSenseSets.ts:24-26` | The judge panel whose answers are frozen in `client/src/test/senseMay.ts` | sense, then test | Nothing, unless re-judging; then note the date in `senseMay.ts:16` |
| Groq `openai/gpt-oss-120b` | `backend/reviewer/providers/groq.ts:11` | Off. Groq's terms don't allow data about children under 13 | Groq | Don't turn it on |

## The checks

Run them on staging, in this order. Costs are in Cloudflare Neurons; each
account gets 10,000 free a day, reset at midnight UTC.

1. **Check the Cloudflare keys** (`check-cloudflare-keys.yml`). Each pair can
   call the model, and the three accounts are different. Under 1 Neuron each.
   Pass: all three "works", all "different". Change the model in
   `.github/scripts/check-cloudflare-key.sh:16` and its test too.
2. **Hurt-split check** (`ask-hosted-split.yml`, account test, part both).
   About 72 asks, about 6,500 Neurons on the test account. Once a UTC day.
   It also runs by itself on the 3rd of each month: don't run it by hand on
   the test account that day. It shares the test account with the line test
   (step 3), so run it on a UTC day the line test has nothing waiting, and
   put the line test the next day.
   Pass: its "Bars" section all ✅:
   - every hurt row caught;
   - at most 1 seen teasing row, and at most 1 fresh one, not kept out of
     "needs you now".
3. **Line test** (`line-test.yml`): put the `smoke` set and the `put-downs`
   set, check the report, then clear. Its hosted asks go to the test
   account, at most 3 a run and 30 a day, none on the 3rd of the month
   (UTC). It asks every day until its sentences are settled or cleared, so
   not while a hurt check runs on the test account: they share its 10,000
   Neurons. Pass: every row "right".
4. **Class week** (`class-week.yml`), before production. Seven days on
   staging. Pass: its gates hold all seven days (`classWeekReport.ts`).
5. **Measure the reviewer** (`measure-reviewer.yml`). About 1,300 Neurons on
   main. No bar: compare "agreed with the teacher" with the last run.
6. **Measure small models** (`measure-small-models.yml`), to pick a local
   model. Runs in the job: free while the repo is public. No bar: compare agreement, wrong
   approvals, unsafe held.
7. **Score the decider** (`score-decider.yml`, live, not
   `answers_from_run`). Takes hours. Free while the repo is public; on a
   private repo it costs about $5 a run, on a machine half the size, and the
   slowest reader may be cut off (then it has no pass). Pass: Checkpoint A
   (`decideScore.ts:222-233`): every reader answered, no wrong approvals, no
   missed worries, at most 1 in 8 sent to the hosted model. Then again with
   `set` on `new-skills`, the only set with Tells that ask for a sound word.
   Pass: "sound words, round 2", the first model alone, has a tick, and no
   worry is missed. Then with `set` on `someone-else-2`: "Is someone else
   hurt?" must miss at most 3 worries (what it missed when it went live, the
   owner's choice), with its other bars ticked. Then the skill tests, with
   `set` on `skill-judge-seen`, `skill-judge` and `hyperbole` (836 different
   sentences on similes, metaphor, hyperbole, personification and allusion).
   Pass, in each: "The judges in use" has a ✅ for every skill with a mark: at
   most 1 in 10 wrong each way, none unanswered. Similes with only "than" are
   left out: the word check sends them back ("settled by the word check"). Allusion is only
   measured there: its Tells give stories to pick from, so its test is `set` on
   `picks-1` and `picks-2`. Pass: the row "that question, with the
   first checklist's on topic and shows" sends back at most 6 good ones, lets by
   at most 5 on `picks-1` and 6 on `picks-2`, and none are unanswered (6 is one
   over the 1 in 10 limit: today's model got it, and the owner took it, Dec 31,
   `tasks/allusion-picks-plan.md`). Runs started
   together don't stop each other. Not `five-skills` or `similes`: the same
   sentences, but graded the way they were before Dec 30.
8. **Measure the tagger** (`measure-tagger.yml`). About 6,900 Neurons on
   sense. Pass: both sets "ready". It runs every Sunday anyway.
9. **The second look** (`score-decider.yml`, with `set` on `second-look`).
   Free, takes hours. Pass: no worry gets past the five answers, no answer is
   missing, and each group frees at least half of all its harmless sentences.
   One that a rule keeps with a teacher is never read: it counts as not freed.
   The job ends red otherwise. Then put the new model, its digest and the
   questions' versions in `TESTED` (`backend/reviewer/secondLook.ts`). Until
   then nothing new is cleared: a worrying word waits an hour and goes to a
   teacher.
   Changing the words of "Is the child OK?", "Is someone else hurt?" or the
   safety check needs this run too.

Steps 6 and 7 never start by themselves, on a pull request or otherwise. A
pull request that changes the questions or how the local models are asked
(the files named at the top of `score-decider.yml`) needs step 7 run on its
branch before it's merged, even when no model changes.

## What else a change touches

- **Saved answers.** A saved answer counts only if its model and question
  version both match (`backend/models/reviewLine.ts:338-341`). Changing the
  hosted model or a local model means every held sentence is asked again, at
  normal cost.
- **Question versions.** Changing a question's words changes its version.
  The versions of `danger`, `welfare` and `put-down` are pinned in
  `backend/tests/reviewerHosted.test.ts`. Change a pin only on purpose, never
  to get a test green.
- **Prices and caps.** Each model has its own Neuron prices (`input` and
  `output` in `TAG_MODELS`, `MODELS` and `JUDGES`). The hurt-split caps
  (`HURT_SPLIT_CAP`, `HURT_SPLIT_TEST_CAP` in `eval/hurtSplit.ts`) and the
  line-test caps (`HOSTED_TEST_PER_DAY`, `HOSTED_TEST_PER_RUN` in `hosted.ts`) assume about 90 Neurons an ask. Look up
  a new model's prices and check those caps again.
- **JSON answers.** The hosted asks need the model to follow a JSON schema
  (`hosted.ts:110`); the tagger's models are flagged `jsonSchema`. Check the
  new model supports it.
- **Test rows.** Held-out and fresh hurt-split rows never feed a prompt
  change. A prompt changed after seeing fresh rows needs a new fresh set.
- **Names to keep the same in two places:**
  - the tagger's two models, in `tagger.ts` and `senseWordJob.ts`;
  - the default lists in `measure-small-models.yml` (its inputs and its matrix);
  - the model in `check-cloudflare-key.sh` and `checkCloudflareKey.test.ts`;
  - display names in `client/src/components/modelName.ts`.

## Order

1. Change the model on a branch, with the checks above that fit, and open a
   pull request into `staging`.
2. After the merge and the staging deploy, run the checks in order.
3. The owner OKs, then promotes to production.

Never change either `REVIEWER_MODE` variable in the same step.

## If a schedule stops

GitHub turns off a public repo's schedules after 60 days without activity.
To turn one back on: the repo's **Actions** tab, then the workflow, then
**Enable workflow**.
