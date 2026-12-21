# Plan: a production worker, on the same machine, with production's version

Item 8 of `tasks/claude-before-real-kids-plan.md`. The owner chose a second
service on the same machine, kept apart from class weeks (Dec 17,
`production-readiness-plan.md`, Q2).

## Size

Big: the worker reads kids' sentences (student data), and it changes how
the worker is set up. No backend, workflow or secret change: production's
worker key is already passed to production (`PRODUCTION_WORKER_KEY`).

## Split (after Audit A1)

- **8a, this pull request:** the version check and the second service.
- **8b, later, before the owner turns Scribbles on in production:** the
  two workers take turns with the one set of models, production first.
  Until Scribbles is on in production, the production worker has no work,
  so it can't fight the staging worker. This holds only if production has
  no work left over from before; the README asks about that first (Audit A2, N1).
  An idle worker asks Ollama only for its model list, which loads no model. Item 8b goes on the before-real-kids
  list ahead of the "suggest" week (item 14), with Audit A1's lock findings
  (where the lock lives, stale locks after a reboot, a takeover race,
  production first, no claim while waiting) as its starting list.

## Goal (8a)

A second worker on the VM serves production, and it only ever works with
the same version as production's backend. It can't read the staging
worker's key, nor the reverse.

How we'll know it worked: the owner sets it up from the README; its log
says `started`, then `version-match`; after a promote it says
`version-mismatch` until it's updated (one command), then carries on.

## What changes (8a)

1. **The version check (worker code, opt-in).**
   - A new setting `MATCH_BACKEND_VERSION=yes`. Only the production service
     sets it; staging's worker works as today.
   - At **start**, the worker reads the commit it was started from (the code
     Node loaded), from its checkout's `.git` directly (no `git` command, so
     no "dubious ownership"): `HEAD` is either a commit id, or `ref: X`, then
     `.git/X`, falling back to `.git/packed-refs`. If it can't read one, it
     logs `version-unknown` and claims nothing.
   - **Before each batch** it asks the backend's `GET /version` (no key sent).
     Full 40-character ids must match. Different, `"local"`, a 404, not JSON
     or no answer: it claims nothing, logs `version-mismatch` (both short
     ids only) and waits, as it does when idle. A pull without a restart
     still mismatches, because the start commit is what counts.
   - Logs `version-match` once when it starts matching, so the log shows it.
2. **The second service (a unit file and the README).**
   - `worker/scribbles-worker-production.service`: its own checkout
     (`/opt/showme-production`, cloned with `--branch main`: `main` always
     points at what production runs), its own settings
     (`/etc/scribbles-worker-production`), `MATCH_BACKEND_VERSION=yes`, its
     own claim name. `InaccessiblePaths=-/etc/scribbles-worker -/opt/showme`,
     so it can't read staging's key or code. (The `-` lets the unit start
     when a path isn't there.)
   - The staging unit gains `InaccessiblePaths=-/etc/scribbles-worker-production
     -/opt/showme-production`. The README says to re-copy it,
     `daemon-reload`, restart, and check `systemctl is-active scribbles-worker`.
   - Its own user, `scribbles-production`, so file rights keep the keys
     apart too.
   - Before turning the production service on, the README asks: if
     production ever had Scribbles on with a worker key, ask Claude to check
     for leftover work first (production's watch line only runs while
     Scribbles is on there, so it can't show this). Leftover work would
     otherwise be read before 8b exists.
   - README, a new part "Production's worker":
     - set up, with production's backend address spelled out (pointed at
       staging by mistake, it could still match right after a promote);
     - the key: `PRODUCTION_WORKER_KEY`'s value. GitHub can't show a secret
       again: if it wasn't kept, make a new key, save it in GitHub and on
       the VM, and it reaches production at the next promote;
     - **after every promote or rollback:**
       `fetch --depth 1 origin main`, `reset --hard FETCH_HEAD`, restart
       (works after a rollback's force-push, where `pull` fails);
     - `journalctl -u scribbles-worker-production` for its log;
     - a rollback to a version from before this change has no version check.
3. **Tests first** (`worker/test/worker.test.mjs`): the three `.git` layouts
   (a ref, packed refs, a bare commit id); unreadable → no claims; match →
   works; mismatch, `"local"`, 404, not JSON, no answer → no claims and one
   short log line; the checkout changing after start still mismatches;
   `/version` is asked before each batch, without the key; setting off →
   exactly today's behavior.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The staging worker without the new setting works exactly as today | Existing worker tests pass unchanged; a test with the setting off | |
| Never claims a sentence while the version doesn't match | Tests | |
| The worker never logs a child's words; new lines hold only short ids and outcomes | Tests check the lines' fields | |
| The worker still only connects out; nothing new listens | Diff: one outbound GET `/version` | |
| The key goes only to the backend's work routes, over https | Test: no key on `/version`; `main.mjs` https check unchanged | |
| Neither service can read the other's key | The units' `InaccessiblePaths`; README check with `systemctl show -p InaccessiblePaths` | |
| No backend, workflow or secret change | `git diff --stat` | |

## Tools

| Job | Tool |
|---|---|
| Audits A and C (high) | Fresh agents |
| Security | The `security-auditor` agent (Big, student data). No "scan changes": no path CLAUDE.md lists |

## Later

- 8b, the turn-taking (above).
- The watch alarm's text names the staging worker's log
  (`backend/reviewer/watch.ts`); a later backend change can name both.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A2 | Same agent | 1 / 1 / 0 | Split sound; 1, 2, 3, 7, 8 fixed. R2-1: a missing path in `InaccessiblePaths` stops a unit from starting; fixed with `-` in both units and an `is-active` check. N1: leftover production work; the premise is stated and the README checks for 0 waiting before turning it on. Audit C checks both. |
| A1 | Fresh agent | 8 / 5 / 0 | Split: the turn lock (findings 4, 5, 6 and nit 12) moves to 8b, before Scribbles is on in production. Fixed here: the start commit, not the current one (1); clone `main`, update with fetch and reset (2); read `.git` directly, all three layouts, full ids (3); `InaccessiblePaths` both ways, production URL spelled out (7); security-auditor in Tools (8). Nits taken: check before each batch, no key on `/version` (9); the alarm text noted for later (10); the key note (11); tests (13). |

## The owner's OKs

- Plan: under the standing permissions, part of "Build the no-email
  items", Dec 20 PT. The machine setup is the owner's. The split into 8a
  and 8b is Claude's (it builds less now; nothing runs in production until
  the owner turns Scribbles on).
