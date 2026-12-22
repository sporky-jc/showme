# Plan: production's worker goes first with the models, and reads only pinned models

Item 8b of `tasks/claude-before-real-kids-plan.md`. It must be in place
(merged, promoted, and set up on the VM) before Scribbles is turned on in
production. It turns nothing on.

## Size

Big. The worker reads kids' sentences, and the pinned models are part of
the safety reading. No backend, workflow or secret change.

## Goal

On the one VM, production's worker goes first with the models: while it is
reading, staging's worker steps aside after the question it is on. And
production's worker reads only with models whose full fingerprints are
pinned in its settings, so a changed model (an update, or anything done
through staging's side) is never read with once a check sees it. Fully
closing a timed swap is item 8c.

How we'll know it worked: on the VM, with both running, production's log
shows `reading-sign-up` when it has work, staging's shows `stepped-aside`,
and production never reads with a model whose fingerprint differs from its
pin (`model-changed`).

## Why it's needed

- The VM has room for one model at a time (Ollama loads one; loading takes
  about 2 minutes). Two workers asking for different models would swap them
  back and forth, so both would crawl, and production's sentences would wait.
- Staging's code merges under the standing permissions, and both workers
  talk to the same Ollama, which has no login. Anything there can replace a
  model by name (security check S1 on #543).

## What changes

1. **A "production is reading" sign (worker code).** After Audit A1 this
   replaces the turn-and-wait design: production never waits and never
   holds sentences while waiting.
   - The sign is a Linux "abstract socket": a name only this machine can
     see. The kernel takes it down the moment its holder stops or dies, so
     a crash or a reboot can't leave it stuck, and there's no file to share
     between the two users. Nothing is read from it or sent over it; it
     isn't a network port. Every connection to it is closed at once.
   - **Production** (`MODEL_TURN=first`) puts the sign up when it has
     claimed sentences, before loading a model, and goes straight ahead.
     Ollama answers one request at a time, so production's load waits at
     most for staging's current question, well inside the 15 minutes a load
     may take. It keeps the sign up to the end of the pass and 2 minutes
     more, so staging doesn't slip in between batches; a new pass in those 2
     minutes keeps the same sign (and stops its timer) rather than putting
     up a second. It always takes the sign down in a `finally`, so an error
     or a backend outage can't leave it up. If it can't put the sign up (something else holds the name), it
     logs `reading-sign-taken` and reads anyway.
   - **Staging** (`MODEL_TURN=second`, the default) looks for the sign
     before it asks for work, before it loads a model, and before each
     question (its end-of-run test question too). It looks only by connecting: "nobody there" means go on.
     Anything else (the sign is up, or any other error) means step aside:
     it posts the answers it already has, frees the claims it hasn't
     finished, counts no failure, and logs `stepped-aside` once. It tries
     again next pass.
   - Staging's worker needs only a `git pull` and a restart: `second` is the
     default.
2. **Production's pinned models** (changed after Audit C1, owner's call Dec 22).
   - Both workers use the same three shared model names: the backend
     counts only answers under its own model names (`backend/reviewer/line.ts`),
     so copies under other names would never count.
   - Settings `SAFETY_MODEL_DIGEST`, `FIRST_MODEL_DIGEST`,
     `SECOND_MODEL_DIGEST`: each model's full fingerprint (64 hex), from
     Ollama's `/api/tags` right after a fresh pull. With
     `MATCH_BACKEND_VERSION=yes` the worker won't start without all three
     and `MODEL_TURN=first`.
   - Checked before asking for work (so a changed model claims nothing),
     before each question and the test question, and after each:
     `/api/tags` again, and `/api/ps` must list the name only with the
     pinned fingerprint. A mismatch: that reader stops, nothing from that
     sentence is posted (neither its answers nor its held failures), its
     claims are freed, and the log says `model-changed` (reader and short
     fingerprints only), or `models-unreadable` when Ollama can't be asked.
   - Updating a model on purpose: production stops reading with it until
     it's re-pinned; staging tries it meanwhile.
3. **The units and README.**
   - A comment in both units: don't add `PrivateNetwork=`, and if
     `RestrictAddressFamilies=` is ever added it must keep `AF_UNIX`.
     Comments only, so the units needn't be copied again.
   - README: `MODEL_TURN`, the fingerprints (read in full
     from `/api/tags`; `ollama list` shows only 12 characters), the new log
     words, and the order: first add the new settings to production's env
     file, then update staging's worker, then production's. Staging's
     question and load waits must stay at or under production's load wait
     (the defaults do), so production's load never gives up behind them. How to update a
     model on purpose: pull, try it on staging, `ollama cp` to production's
     name, re-pin, restart.
4. **Tests first** (`worker/test/worker.test.mjs`, real abstract sockets
   with random names per test; CI runs on Ubuntu; off Linux these tests are
   skipped):
   - production puts the sign up only once it has claimed work, and always
     takes it down, also after a backend error mid-pass;
   - staging steps aside before work, before a load and before a question
     when the sign is up: posts what it has, frees the rest, counts no
     failure;
   - staging steps aside on any error other than "nobody there";
   - a client left connected to the sign doesn't stop production taking
     it down;
   - a changed fingerprint before work, before a question, or after a
     question: nothing claimed or posted (answers and held failures),
     claims freed, one short log line;
   - the loaded model listed under staging's name with the pinned
     fingerprint passes;
   - a new pass inside the 2 minutes keeps the same sign;
   - production won't start without the three fingerprints (64 hex) and
     `MODEL_TURN=first`;
   - one worker alone, with the default: the old tests pass unchanged (the
     sign check is passed in, and the old tests use "nobody there", so
     they pass off Linux too).

## Questions (Claude's recommendation first)

- **Q1. How production goes first.** (A) A "production is reading" sign;
  staging steps aside before each question. (B) Set hours: staging's worker
  pauses in school hours. **A**: production's sentences can come any time,
  and A wastes no hours.
- **Q2. Guarding production's models.** (A) Pinned fingerprints (first as
  production's own copies; changed after Audit C1 to the shared names,
  since the backend counts only those). (B) A second Ollama just for production. **A**: the
  VM has room for one loaded model, and two Ollamas would each keep one
  loaded, so B runs out of memory.

## Known limits

- Something else on the VM holding the sign's name only pauses staging's
  worker; production still reads. So does production stuck failing to load
  a model: staging waits until production's pass ends.
- While production reads for over 30 minutes, staging's "worker quiet"
  alarm may email the owner. That's expected.
- Staging's worker set to `first` (by its settings or its code) takes
  production's priority away. Production still reads, just slower. Its
  settings are root's; its code is reviewed before merging.
- **The pins stop lasting changes, not a timed one** (security check S-I1).
  Ollama has no login, so code running as staging's user can change any
  model. Production checks the fingerprint before
  and after each question, and the loaded model after it, so any change that
  lasts is caught: nothing from that sentence is posted. But a swap made
  just at the moment Ollama looks the name up, and undone at once, can slip
  through one question. It can be tried again and again, and the loaded
  model check can't see a swap that keeps the same weights (a new template
  or system prompt). Closing it needs staging's user kept away from
  Ollama's model-changing calls (the owner's call; see "Open for the owner").
- An old staging worker (before this change) doesn't step aside. Then it's
  today's behavior: they share the models. The README's order covers it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A worker alone, with the default, works exactly as today | The old tests pass unchanged | Yes: 40/40 kept, 71/71 in all |
| Once staging sees the sign, it asks the models nothing new | Tests with both on real abstract sockets | Yes |
| Production never claims or posts after a check sees a fingerprint that differs from its pin (a timed swap: Known limits) | Tests: before work, before a question, after a question | Yes |
| Production never holds sentences while waiting for anything new | Tests: no wait; the sign is taken down in `finally` | Yes |
| Never logs a child's words; new lines are fixed words and short ids | Tests check the lines' fields | Yes |
| Nothing new listens on the network; the key goes only to the backend's work routes | Diff: abstract unix names only, nothing read from them | Yes |
| The version check from item 8 still holds | Its tests pass unchanged | Yes |
| No backend, workflow or secret change; nothing turned on | `git diff --stat` | Yes |

## Tools

| Job | Tool |
|---|---|
| Audits A and C (high) | Fresh agents |
| Security | The `security-auditor` agent (Big, student data). No "scan changes": `worker/` isn't a path CLAUDE.md lists |

## Decided for later

- **Item 8c (owner, Dec 22: "Yes, as item 8c"). Keep staging's user away from Ollama's model-changing calls** (security
  S-I1, S-O1)? A firewall rule by user, so only root and production's user
  reach Ollama directly, with staging going through a small local gate
  that allows only reading and asking, never copying, pulling, creating or
  deleting models. It also stops staging taking Ollama's port while Ollama
  restarts. Before Scribbles is turned on in production.
  Notes for its plan: staging's user must not be in the `docker` group or
  reach the Docker socket; the rule must cover every address Ollama's
  container answers on, not only 127.0.0.1; the gate allows only the read
  and ask routes.

## Later, not here

- Units copied only after reading their `git diff`, or from `main` (Audit
  A1, older O1).
- Staging's key files owned by root, as production's are (Audit C2 on #543).
- More systemd hardening for both units, tried on the VM first.
- The watch alarm's text names only staging's worker log
  (`backend/reviewer/watch.ts`).

## Build notes

- The code was written just before its tests in this change; each new test was then checked to fail on the old code (12 fail there) and pass on the new.
- A start-up test (`worker/test/main.test.mjs`) covers the settings the worker refuses.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C2 | Same agent, round 2 | 1 / 4 / 1 | R2-1: the pinned model loaded under another name for the same files (`gemma4:latest`) stopped production: now any loaded entry with the pin passes, and nothing else may be loaded under the name; with a test. Nits: the after-test-question check runs only when it answered (1); a test with both loaded under the name (2); step 3 writes the settings only when step 2's lines are there (3); how to note a full fingerprint (4). Older: time-out claims freed when stepping aside. |
| Security 2 | security-auditor, round 2 | 0 / 6 / 1 | Nits: stop staging's worker during step 2 (1); the README names the timed-swap limit, and production reads again once the fingerprint matches (2); one "said once" per log word (3); `model-unloaded` apart from `model-changed` (4); "not containers with their own network" (5); the test count (6). Older: as C2's. Notes for 8c kept for its plan. |
| C1 | Fresh agent, high | 5 / 6 / 0 | Owner chose shared names (Dec 22). I1 and I5 gone with the copies. I2: after each question `/api/ps` must list the name only with the pin, and `/api/tags` is checked again. I3: the same check after the test question. I4: the README pulls fresh and compares before re-pinning. Nits: claims freed when stepping aside with held failures (1); `models-unreadable` (2); no sign off Linux (3); the timeouts wording (4); N5 moot; N6 left (logged once until a check passes). Findings were: I1 (blocks merge, confirmed in `backend/reviewer/line.ts:57`): the backend counts only answers from its own model names, so answers from production's copies (`showme-prod-…`) would never count. I2: the loaded-model check passes when the pin is loaded next to a swapped model. I3: no check after the test question. I4: the README's re-copy pins whatever is there now. I5: a shared runner can keep production on `model-changed` with nothing wrong. Proposed: drop the copies and pin the shared names (fixes I1 and I5, simplifies I2 to I4); keeping staging away from Ollama's model calls stays open. |
| Security | security-auditor | 2 / 4 / 1 | I1 (a timed swap slips past the pins): the fingerprint is now checked again after each answer; Known limits corrected; the full fix (keeping staging away from Ollama's model calls) is open for the owner. I2 (pins copied from names staging can change): each model is pulled again right before it's copied, and the README shows the copy's settings for a look. Nits: no shared temp file, and only 64-hex fingerprints are written (1); `sudoedit` (2); the sign's reach worded right (3); the must-not-change row reworded (4). O1 (Ollama's port can be taken while it restarts): with the owner's question. |
| A2 | Same agent | 1 / 6 / 0 | I1–I6 fixed or moot. R2-1: the loaded-model check matches the fingerprint, not the name (a copy may show under staging's name), with a test. Nits taken: the must-not-change wording (1); staging's waits under production's load wait (2); one sign across passes, and a stuck load in Known limits (3); staging's alarm in Known limits (4); `/api/ps` after each question (5); the sign check passed in for old tests, and the canary looks too (6). |
| A1 | Fresh agent | 6 / 7 / 1 | Took its smaller design (nit 1): one "production is reading" sign, no turn or waiting, which ends I1 (claims held while waiting hid the alarm) and I2 (production starved after giving up). I3: the sign comes down in `finally`. I4: look by connecting only, close every connection, never wait on closing. I5: any error means step aside. I6: production's own model copies, full 64-hex fingerprints from `/api/tags`, update steps. Nits taken: production keeps the sign 2 minutes past a pass, and staging looks before a load (2); the check covers partial answers and held failures (3); the order on the VM (4); random test names, skipped off Linux (5); Known limits (6); check before each question and against `/api/ps` (7). Older O1 noted for later. |

## The owner's OKs

- Plan: "Plan OK, build it with the sign and pinned copies", Dec 21 PT (Q1 A, Q2 A).
- After Audit C1, Dec 22: "Pin shared names" (no copies), and the Ollama gate as item 8c.
