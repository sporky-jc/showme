# Plan: the soften check keeps no token on disk

Branch `claude/soften-checkout-no-persist-credentials`, off staging at
a5ba063 (#474). The owner's ask (Dec 15): "fix the ask-hosted-soften
checkout too". The same fix as #459, #462, #464, #466 and #475, for the
one workflow Audit C on #475 found still keeping the token without needing
it (apart from `sense-words` and `promote-production`, which push with
git): the soften check added by #470.

## Size

Big, because it changes a file in `.github/workflows`.

## Goal

The `actions/checkout` step in `ask-hosted-soften.yml` stops keeping the
job's `GITHUB_TOKEN` on disk, so no later step (`npm ci` install scripts,
the built code, the step that holds the test account's Cloudflare keys)
can read it there.

| Workflow, job | Runs | Checkouts | Secrets later | The token can |
|---|---|---|---|---|
| `ask-hosted-soften.yml`, `ask` | by hand only, from staging | 1 | `CLOUDFLARE_TEST_ACCOUNT_ID`, `CLOUDFLARE_TEST_AI_TOKEN` (last step only) | read code, **read Actions** (other runs and their artifacts) |

Fix: `persist-credentials: false` under the checkout, with a one-line
comment above the step, as in #459 to #475.

Checked before planning (on staging at a5ba063):
- No step after the checkout runs `git`. The only token uses are the guard
  step before the checkout (`GH_TOKEN: ${{ github.token }}` for `gh api`,
  which reads it from `env`, not git) and `download-artifact`'s
  `github-token: ${{ github.token }}` input, which reads it from the
  expression, not from git's stored login.
- `ask-hosted-soften.js` doesn't start `git` or any other program.
- No git dependencies in `backend/package-lock.json`.

How we'll know it worked: the workflow only runs by hand from staging (no
`pull_request` trigger), so this PR can't run it, and we don't start it by
hand (it spends the test account's Neurons and its one turn a day). The
proof until then is the test (red before, green after), which checks the
file's text, not a run. The owner's next hand run from staging should get
through "Get the answers" (it downloads from another run) and "Check the
part and the answers" as before.

## What changes

- `ask-hosted-soften.yml` (1 checkout): a comment above the step, then
  `with:` and `persist-credentials: false`. `actions/checkout@v7` and
  everything else stay.
- `backend/tests/checkoutsKeepNoToken.test.ts`: the file joins its list,
  test first (red before the change), after `line-test.yml` (the other
  hand-run checks) so it doesn't touch the lines #475 changes. No
  script-only checkout. The header already says "hold secrets", which is
  true here.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Same code per checkout (no `ref`/`fetch-depth`; `@v7` kept) | Diff; test | ✅ diff (+3 lines, comment and setting only); test: 1 checkout, sparse 0 |
| The guard step before the checkout, step names and order, inputs, triggers, concurrency, permissions, timeouts | Diff touches only the checkout step | ✅ `git diff`; Audit C read every line |
| The answers still download from the chosen run | `github-token` input untouched (`download-artifact` takes the token from it, not from git); the owner's next hand run | ✅ input untouched (Audit C); the hand run is the owner's |
| Which secrets each step holds | No `env:` touched | ✅ no `env:` touched |
| Every other file in the test still passes; `SPARSE` unchanged (this file: 0) | Full test run | ✅ 12/12 (red on this file first) |
| Lands cleanly with #475 (no clash in the test file) | Merge #475's branch into a scratch copy | ✅ merged clean; the list holds all three files |
| Backend tests and typecheck | Full run; this PR's CI | ✅ 3012/3012, typecheck clean, YAML loads; CI on the PR |

## Tools

| Job | Tool |
|---|---|
| Plan audit (Audit A) | A fresh agent with the `doubt-driven-development` brief |
| Build | Test first, `ponytail` at `lite` |
| Code review (Audit C) | A fresh agent with the `code-review` skill, high |
| Security scan | `claude-security` "scan changes", `low` effort, with the owner's words, before asking for a merge; the result goes in the PR (CLAUDE.md) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit C (fresh agent, `code-review`, high) | 0 important / 0 nits / 2 older | Nothing to change. Older, for the owner: (1) the guard checks the Score-the-decider run's path, event and result but not its branch, so a hand run from any branch would be accepted (`ask-hosted-soften.yml:84`); (2) the three workflows missing from the test's list, as above |
| 1 | Audit A (fresh agent, `doubt-driven-development`) | 0 important / 4 nits / 1 older | All 4 taken: (1) the proof says the test checks text, and names the steps the owner's run should get through; (2) why the header doesn't name this plan; (3) two must-not-change rows added (other files, #475 clash); (4) the opening names the two workflows that keep the token on purpose. Older, for later: `ask-hosted-split`, `check-cloudflare-keys` and `scan-plugins` already set it but aren't in the test's list |

## The owner's OKs

- Plan: Dec 15, 2026, in the chat ("OK plan and scan").
- Scan: Dec 15, 2026, in the chat ("OK plan and scan").
