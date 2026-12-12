# Plan: check the three Cloudflare key pairs with one tiny call each

## Size

Big, because it adds a workflow in `.github/workflows` that reads secrets
(the main, sense and test Cloudflare pairs).

## Goal

The owner changed the three Cloudflare key pairs in GitHub on Dec 12, after
the hurt-split check's guard found the test account ID was the same as the
sense one (run 49001696406, `TEST_IS_SENSE: true`). They want to know each
pair works, and that the three are different accounts, without a full job.

How we'll know it worked after merge: run it once from `staging`. Its summary
says, for each pair, "works", "not set" or "fails" (with Cloudflare's error
code), and whether each two account IDs are the same or different.

## What changes

- `.github/scripts/check-cloudflare-key.sh` (new): given one pair in its
  environment (`CF_ACCOUNT_ID`, `CF_AI_TOKEN`) and a name, makes one call to
  Workers AI: the reviewer's model (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`),
  the words "Say OK.", `max_tokens: 1`. Prints one line:
  `<name>: works`, `<name>: works (out of Neurons today)` (error 3036,
  at any HTTP status; another 429 is "fails"), `<name>: not set`, `<name>: not in the right shape`, or
  `<name>: fails (HTTP <n>, error <codes>)`. Only Cloudflare's numeric error
  codes, never its messages, the ID or the token. Exits 0 on the two "works",
  1 otherwise.
  - The URL (holding the ID) and the token both go to curl through
    `--config -` (stdin), never the command line. curl gets no `--retry`.
  - The shapes are checked before any call, as `reviewer-env.sh` does: the
    ID `^[0-9a-f]{32}$`, the token `^[A-Za-z0-9_-]{20,200}$`. So neither can
    break out of the config text or the URL.
  - The answer goes to a temp file, never to stdout; `python3` (on the
    runner and on dev machines) reads `success` and the error codes from it.
- `.github/workflows/check-cloudflare-keys.yml` (new):
  - `workflow_dispatch` only, no inputs; `permissions: contents: read`
    (as every workflow here that checks out); a concurrency group;
    `timeout-minutes: 5`.
  - One job. Its first step is the guard (`id: guard`): the ref is
    `staging` and it's the first attempt (same as the hurt-split check); no
    secrets. Every later step has
    `if: ${{ !cancelled() && steps.guard.outcome == 'success' }}`. (Changed
    from a separate guard job while building: "re-run failed jobs" would
    re-run only the check job and keep the guard job's old pass, so a re-run
    would skip it. A guard step runs again in every attempt.)
  - A compare step that gets only "true"/"false" from
    `secrets.X == secrets.Y` (main/sense, main/test, sense/test) and from
    `secrets.X != ''`. For each two it prints "same" or "different", or
    "can't tell (not set)" unless both are set (two unset secrets compare
    equal).
  - Three steps, "Main pair", "Sense pair", "Test pair". Each has only its
    own pair in its own `env:`, and runs the script from a sparse checkout of
    `.github/scripts` (as `refresh-qawolf-test-pass.yml` does). Each runs even
    if the one before failed (`if: ${{ !cancelled() }}`), so one run tells all three.
  - The job ends red if any pair fails, is not set, or matches another.
  - Results go into the job summary, as lines like the ones above.
- `backend/tests/checkCloudflareKey.test.ts` (new), like `quietHours.test.ts`:
  runs the script with a fake `curl` first on `PATH`, for works, not set,
  a bad ID, a bad token, HTTP 401, 3036 (out of Neurons) and a 200 with
  `success: false`. Each checks the token and the ID are in neither the
  printed line nor curl's arguments.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No other workflow or script changes | `git diff --stat origin/staging` lists only the 4 new files | |
| No secret value or account ID is printed or written anywhere (log or job summary) | Tests: the fake token and ID never in the output or curl's arguments; the compare step sees only true/false; review | |
| The token and ID never go on a command line | Test: the fake curl's arguments hold neither | |
| Each step sees only its own pair | Read the workflow: the `env:` per step; no `secrets.*` at job level | |
| Cost: one call per pair, 1 token out (well under 1 Neuron each) | Read the workflow and script: one curl per step, no retry | |
| No REVIEWER_MODE change, no repo write, no checkout of the backend | `permissions: contents: read`; sparse checkout of `.github/scripts` only, `persist-credentials: false` | |
| Runs only from `staging`, first attempt only; a failed guard runs nothing that sees a secret | The guard step, and `steps.guard.outcome == 'success'` on every later step (runs again in every attempt); its two refusals tried with `GITHUB_REF`/`GITHUB_RUN_ATTEMPT` set by hand | |
| The backend tests still pass | `npx vitest run` in `backend` | |

Notes:
- The main pair is what the AI reviewer uses on staging and production. One
  tiny call is all this makes; it changes nothing the reviewer does.
- Older risk, not changed here: any pushed branch can dispatch an edited copy
  of a workflow that reads repository secrets. A GitHub Environment limited
  to `staging` would fix that later.

## Build check

- `backend/tests/checkCloudflareKey.test.ts`: 18 tests (works; not set, three
  ways; the wrong shapes, four ways, with no call; 401 with code 10000; a 200
  with `success: false`; not JSON; no answer; 3036 at 429 and at 200; the
  answer never printed). Each checks the fake ID and token are in neither
  the output nor curl's arguments.
- Real curl against a local echo server (and, in C1, a local TLS server): the config sends the right path,
  the Bearer header and the JSON `{"messages":[...],"max_tokens":1}`.
- The workflow's steps run by hand under `bash -e`: the guard passes on
  staging attempt 1, refuses another branch and a re-run; the compare step
  prints different, same (red) and "can't tell (not set)"; a pair step with
  no keys prints "test: not set" to the log and the summary, and fails.

## Tools

Defaults (Big): Audit A by a fresh agent, Audit C `code-review` at high,
Claude Security "scan changes" at low with the owner's words.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 1 important (`if: !cancelled()` on the pair steps would also run them after a failed guard: a branch or re-run would send the secrets), 8 nits (two unset secrets compare "same"; no token shape check; the URL on curl's command line; tests should check the ID too; 3036 reported as "fails"; `permissions: {}` with checkout unproven; no fake gh needed; JSON parsing unspecified), 1 older (any pushed branch can dispatch an edited workflow that reads secrets) | The guard first, and every later step needs `steps.guard.outcome == 'success'` (first planned as its own job with `needs:`, changed while building: "re-run failed jobs" would keep the guard job's old pass); all 8 nits taken: "can't tell (not set)"; the token shape check from `reviewer-env.sh`; URL and token both through `--config -`; tests check the ID; "works (out of Neurons today)"; `contents: read`; the guard tried by hand; `python3` reads a temp file. The older one stays in Notes |
| C1 | code review (high) | 0 important; 7 nits (the plan said any 429 is "out of Neurons", the script only 3036; JSON that isn't an object crashed the parse, leaving "error " blank; the tests didn't check `--write-out`; pair steps ran after a failed checkout, leaving blank lines; stale plan rows; `persist-credentials` left on; GitHub's `==` ignores case and a pasted space shows "different"), 1 older (any pushed branch can dispatch an edited workflow) | The plan now says 3036 only; the parse prints "error none" for any odd shape (3 tests); a test checks `%{http_code}` is passed; pair steps also need `steps.checkout.outcome == 'success'`; plan rows fixed; `persist-credentials: false`. The `==` one left as is: the pair's own step says "not in the right shape" and the job goes red |
| C2 | fixes check | 0 important; all 6 fixes hold, the 7th left on purpose, nothing broke; 1 new nit (a JSON `true` as an error code prints "error True"; Cloudflare doesn't send that) | Left as is (for the owner) |
| Scan | Claude Security "scan changes" (low) at 8ca7696: 4 files, 444 lines | 0 findings, verified (one researcher, no candidates for the panel) | Nothing to fix |

## The owner's OKs

- Start: "Build key check" (Dec 12).
- Plan: "OK plan and scan" (Dec 12, a button; counts for the plan only).
- Security scan: "Scan the key check, I understand it may take a while and use tokens" (Dec 12).
