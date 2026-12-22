# Plan: staging's worker reaches the models only through a gate (item 8c)

## Size

Big: it guards production's safety reading (kids' safety), and it changes
how the VM is set up.

## Goal

Nothing running as staging's worker can change, copy, pull or delete
Ollama's models, or stand in for Ollama, while production's worker reads.
Staging's worker can still list the models, load them and ask questions,
through a small gate that allows only those calls.

This closes the gap that item 8b's pins leave open: a model changed for
just one question.

How we'll know it worked: on the VM, after the owner's steps, staging's log
reads as before (`started`, then answers), and the README's three checks
pass:
- run as staging's user, a call straight to Ollama is refused;
- through the gate, a model-changing call is refused (403);
- through the gate, `/api/tags` answers.

**Not tied to production.** None of this needs production's worker. It
works the same whether or not production's worker is set up, and the owner
can run it on the VM when they choose. Production's worker, when it's set
up later, just needs one more setting (`OLLAMA_URL`, below).

## What changes

1. **The gate** (`worker/gate.mjs`, new, about 80 lines, no packages).
   - A small proxy for staging's worker. It listens on `127.0.0.2:11435`, an
     address only programs on this machine can reach.
   - It passes on exactly four calls, the ones the worker makes, and
     refuses everything else with 403 and a fixed word in its log:
     `GET /api/tags`, `GET /api/ps`, `POST /api/generate` and
     `POST /v1/chat/completions`.
     - Nothing else, whatever the path's case, extra slashes or query.
     - It refuses any body over 1 MB.
   - Answers stream back unchanged. It adds no wait of its own, so the
     worker's own waits (5 and 15 minutes) still apply.
   - It logs only the method, the path, and passed or refused, never a
     body.
   - Its own systemd unit (`worker/scribbles-ollama-gate.service`) runs it
     as its own user, `ollama-gate`, with the same lockdown as the workers.
2. **Staging's worker can't reach Ollama directly** (a systemd drop-in,
   `worker/staging-no-ollama.conf`).
   - The drop-in goes to
     `/etc/systemd/system/scribbles-worker.service.d/`, so copying staging's
     own unit again never removes it.
   - `IPAddressDeny=` covers this machine's own addresses (127.0.0.0/8,
     ::1) and the private ranges Docker uses for containers.
   - `IPAddressAllow=` lets through only the gate (127.0.0.2) and the
     machine's name lookups (127.0.0.53).
   - The backend is on the public internet, so staging still reaches it.
   - systemd applies this to every process in the service, so it can't be
     undone from inside.
   - The drop-in also sets `OLLAMA_URL=http://127.0.0.2:11435`, so staging's
     own settings file doesn't need changing.
3. **Ollama on a port only root can open** (`127.0.0.1:1434`, not 11434).
   - While Ollama restarts, no other user can listen on its port and stand
     in for it.
   - The container is made again with the models kept: they live in the
     `ollama` volume.
   - Production's settings get `OLLAMA_URL=http://127.0.0.1:1434`, in the
     README for when its worker is set up, and the gate uses the same
     address.
4. **The gate's code comes from a fixed commit, not from staging's
   checkout.**
   - It lives in `/opt/ollama-gate`, owned by root, cloned at the merge
     commit of this PR, and moved forward only by the owner, on purpose.
   - Staging's code changes often, and if the gate ran from staging's
     checkout, a change to staging's code could change the gate.
5. **README** (`worker/README.md`):
   - a new "The gate" section, with the steps in order:
     1. make Ollama again on port 1434;
     2. the gate's user, code and unit;
     3. the drop-in for staging;
     4. restart staging's worker;
     5. the three checks.
   - Setup step 1 updated for new VMs.
   - `OLLAMA_URL` in production's settings.
   - A note that the VM's own user (the one with `sudo`) and the `docker`
     group can still change models, and that staging's user must never be
     added to the `docker` group (the README's check: `id scribbles`).
   - Taking it all off again.
6. **Tests** (`worker/test/gate.test.mjs`): the gate against a fake Ollama on
   a random port.
   - The four allowed calls pass, and their answers stream back unchanged.
   - These are refused: every other route Ollama has that changes models
     (create, copy, pull, push, delete, blobs), lookalike paths (case,
     `//`, `%2F`, `..`, a query string), other methods, and a body over the
     limit.
   - A refused call never reaches the fake.
   - The log holds no body.

The workers' own code doesn't change.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Staging's worker reads as before through the gate | Test: the worker's own fake-backend run with `OLLAMA_URL` pointed at the gate, in front of a fake Ollama | |
| Production's worker talks to Ollama directly, with no gate in its way | README: production's `OLLAMA_URL` is Ollama's own address; its unit unchanged | |
| The sign still works (staging steps aside) | The drop-in only filters IP traffic; abstract sockets aren't IP. The README check: `stepped-aside` still shows while production reads (when both run) | |
| Staging still reaches its backend | The drop-in blocks only this machine's own and private addresses; the README check is that `started` is followed by answers, not `backend-error` | |
| The models stay; nothing is pulled again | The steps keep the `ollama` volume; `ollama list` before and after | |
| No secret or child's words in the gate's log | Test | |
| The 70 worker tests pass unchanged | `npm test` | |

## Questions for the owner

- **Q1. How staging is kept away from Ollama.** (A) A systemd drop-in on
  staging's service (`IPAddressDeny`), plus the gate. (B) A firewall rule by
  user (nftables), plus the gate. **A**: it's three lines next to the
  service, can't be lost by copying the unit again, covers every process
  the service starts, and doesn't fight with Docker's own firewall rules.
- **Q2. Ollama's port.** (A) Move it to 1434, which only root can open. (B)
  Keep 11434 and rely on the drop-in alone. **A**: the drop-in stops
  staging's worker from standing in for Ollama, but any other non-root
  program on the VM could still do it on 11434. The cost is making the
  container again, about a minute, with no new download.
- **Q3. Where the gate's code comes from.** (A) Its own root-owned checkout
  at a fixed commit. (B) Production's checkout (`main`). **A**: B waits on
  a promote and on production's worker being set up, which the owner can't
  do yet. A works now.

## Known limits

- **Who can still change models.** The VM's own admin user and anyone in
  the `docker` group can still change models. That's on purpose: it's how
  the owner updates them.
- **The VM's other app** keeps whatever access it has today. This change
  only limits staging's worker.
- **The gate doesn't limit which model staging asks for.** Staging can
  still load any model Ollama has, and that unloads production's model.
  Production then logs `model-unloaded` and tries again: a delay, not a
  wrong answer.
- **A request can't change its model for the next one.** A request can
  carry its own instructions (a system prompt or template), but Ollama uses
  them for that request only. They never change the stored model, so they
  can't reach production's questions.
- **When the gate is down**, staging's worker sees Ollama as unreachable
  (`model-missing`) and waits. Production carries on.

## Tools

| Job | Tool |
|---|---|
| Security | The `security-auditor` agent. There's no "scan changes": `worker/` isn't a path CLAUDE.md lists |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
