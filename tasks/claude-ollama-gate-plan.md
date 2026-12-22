# Plan: staging's worker reaches the models only through a gate (item 8c)

## Size

Big: it guards production's safety reading (kids' safety), and it changes
how the VM is set up.

## Goal

Nothing running in staging's worker can change, copy, pull or delete
Ollama's models, or stand in for Ollama, while production's worker reads.
Staging's worker can still list the three models, load them and ask
questions, through a small gate that allows only those calls.

This closes the gap that item 8b's pins leave open: a model changed for
just one question.

How we'll know it worked: on the VM, after the owner's steps:
- staging's service starts. Its own start-up check proves, from inside the
  service, that Ollama can't be reached directly.
- Its log then reads as before: `started`, then answers.
- The README's checks pass: through the gate, a model-changing call is
  refused (403), and `/api/tags` answers.

**Not tied to production.** None of this needs production's worker. If its
service is already set up, the steps change one line in its settings
first; that's a settings change, not a promote. Its code is untouched.

## What changes

1. **The gate** (`worker/gate.mjs`, new, about 120 lines, no packages).
   - **Where:** it listens on `127.0.0.2:435`. A port under 1024 can only
     be opened by root or a service given that right, so nothing else can
     stand in for it.
   - **What it passes on:** exactly four calls, the ones the worker makes:
     `GET /api/tags`, `GET /api/ps`, `POST /api/generate` and
     `POST /v1/chat/completions`.
   - **What it refuses**, with 403 and a fixed word in its log:
     - every other method or path, matched exactly as sent (no tidying);
     - a full address in the request line, upgrades and CONNECT;
     - a body whose `model` isn't one of the three names the gate is set
       up with;
     - a body over 1 MB, counted as it arrives, not by its stated length;
     - a body with more than one key that reads `model` in any case
       (Ollama matches keys without minding case).
   - **What it sends on** is the body it checked, written out again
     (`JSON.stringify`), so Ollama reads exactly what the gate read.
   - **How it passes calls on:**
     - It builds a fresh request to Ollama, to a fixed path from its own
       table, never the incoming path.
     - Only `Content-Type` and the body go through, with its own `Host`.
     - Answers stream back unchanged.
     - If staging hangs up, the call to Ollama is stopped too.
   - **One call at a time**, so staging can't queue a pile of calls ahead
     of production in Ollama's single slot. A second call while one is
     running waits up to a second for it to end, then gets 429 (the
     worker already reads that as "busy, try later"). The short wait is
     there because the worker can send its next call just as an answer
     finishes (found while building). It adds no wait of its own: the worker's own waits (5 and 15
     minutes) still apply.
   - **Its log** holds only the method, the path, and passed or refused,
     never a body.
   - **Its own unit** (`worker/scribbles-ollama-gate.service`):
     - it runs as its own user, `ollama-gate`, with the same lockdown as
       the workers;
     - it has only the right to open a low port (`CAP_NET_BIND_SERVICE`),
       and only port 435 (`SocketBindAllow=tcp:435`, `SocketBindDeny=any`),
       so it can't take Ollama's port either;
     - it can reach only Ollama's address (`IPAddressDeny=any`,
       `IPAddressAllow=127.0.0.1`).
2. **Ollama on a port under 1024** (`127.0.0.1:434`, not 11434).
   - While Ollama restarts, no other user can listen on its port and
     stand in for it. (Ports from 1024 up, 11434 included, can be opened
     by anyone.) The README checks that
     `net.ipv4.ip_unprivileged_port_start` is 1024.
   - The container is made again with the same image and the same
     `ollama` volume, so the models stay. The full names and fingerprints
     from `/api/tags` are compared before and after.
3. **Staging's worker can't reach Ollama directly** (a systemd drop-in,
   `worker/10-staging-no-ollama.conf`, for
   `/etc/systemd/system/scribbles-worker.service.d/`).
   - **The lists start empty.** It opens with empty `IPAddressAllow=`,
     `IPAddressDeny=` and `ExecStartPre=` lines, which clear anything set
     earlier, so a wrongly copied main unit can't loosen it.
   - **Denied:**
     - `localhost`, `link-local` (which also closes the cloud's metadata
       address) and `multicast`;
     - the private ranges (10/8, 172.16/12, 192.168/16, 100.64/10,
       fc00::/7);
     - the VM's own address, in a second, small drop-in the owner writes
       (`20-vm-address.conf`, one line, no empty lines: an empty line
       there would clear the first file's lists, and the README says so).
       systemd reads drop-ins in name order, so `10-` comes first and
       `20-` adds to it. The README's `systemctl show -p IPAddressDeny`
       check looks for the VM's address.
       The checkout's file is never edited by hand.
   - **Allowed:** only the gate (`127.0.0.2`) and name lookups
     (`127.0.0.53`).
   - **Not affected:** the backend is on the public internet, so staging
     still reaches it. The sign isn't an IP address (it's an abstract
     socket), so the drop-in doesn't touch it.
   - **It covers the whole service.** systemd applies it to every process
     the service starts, so nothing inside can undo it.
   - **It isn't a firewall rule by user.** It covers staging's service, not
     every program that runs as staging's user. Q1 says why that's enough.
   - **It checks itself.** `ExecStartPre=` runs `worker/no-ollama-check.mjs`
     as staging's user, inside the service.
     - It sends one small UDP packet to fixed addresses the machine can
       route to: 127.0.0.1, ::1, Docker's gateway (172.17.0.1), and one
       address each in 10/8, 192.168/16 and 100.64/10. No IPv6 private
       address: a VM with no IPv6 route would fail that send before the
       filter sees it.
     - The filter drops it, and the send fails at once with "not
       permitted". Without the filter, the send works.
     - So the service starts only if every send is refused. That doesn't
       depend on Ollama being up, and a down address can't pass for a
       blocked one.
     - As an extra, it tries TCP to Ollama's port for at most 2 seconds:
       a connection, or "connection refused", means the filter is off,
       and it stops. A timeout fits the filter being on (the UDP result
       decides).
     - If systemd can't filter on some kernel, staging doesn't start.
     - The owner confirms once on the VM that the check passes with the
       lock on and fails with it off (a README step).
     - (Round 2 found why: TCP alone would hang rather than fail, because
       the filter drops packets instead of refusing the connection.)
   - It also sets `OLLAMA_URL=http://127.0.0.2:435`. A different
     `OLLAMA_URL` in staging's settings file would win, but it can only
     fail, since nothing else can be reached.
4. **Every unit staging depends on comes from a fixed, root-owned
   checkout** (`/opt/ollama-gate`, at a full commit hash, moved forward
   only by the owner, on purpose).
   - That's the gate's code and unit, the drop-in, the check, and staging's
     own unit.
   - Staging's own unit is in the list because it controls its user, groups
     and start-up lines. A change merged into staging's code must not reach
     the machine through it.
   - "Update it" in the README stops copying staging's unit from
     `/opt/showme`: only its code comes from there. So does every other
     step: production's setup (step 4) and staging's first setup (step 5)
     now copy staging's unit from `/opt/ollama-gate`, and the same
     `systemctl show` check follows each.
   - The README checks the result with `systemctl show -p User -p
     SupplementaryGroups -p IPAddressAllow -p IPAddressDeny
     scribbles-worker`, and `rev-parse HEAD` and ownership for the
     checkout.
   - The owner reads the gate's code once (about 120 lines) before
     pinning it.
5. **Production's worker** (`worker/main.mjs`, small):
   - with `MATCH_BACKEND_VERSION=yes`, it won't start without an explicit
     `OLLAMA_URL`, so it never falls back to the old, now-free 11434. This
     reaches production at a promote.
   - README: `OLLAMA_URL=http://127.0.0.1:434` goes in production's settings
     block, and step 2's fingerprint command uses that address.
6. **README** (`worker/README.md`): a new "The gate" section, in this order:
   0. check whether production's worker is set up. If it is, add its
      `OLLAMA_URL` and restart it;
   1. stop staging's worker;
   2. make Ollama again on 434 (compare `/api/tags` before and after);
   3. the gate's checkout, user and unit;
   4. the drop-in, with the VM's own address;
   5. staging's unit from the checkout;
   6. start staging;
   7. the checks.
   - **The checks:**
     - staging's user is not in the `docker` group (`id scribbles`);
     - Docker's networks are IPv4 inside the denied ranges, with no IPv6
       (`docker network inspect bridge`);
     - list the programs listening on all addresses (`ss -ltnp`). Any of
       them can be reached at 127.0.0.2, so the README names what to look
       for.
   - **Taking it off:** only the gate and the lock go. Ollama stays on 434,
     since production's worker refuses a port anyone can open. Only while
     Scribbles is off in production.
   - Setup for new VMs: step 1 puts Ollama on 434, and the fixed checkout
     is cloned before staging's unit is copied from it.
7. **Tests:**
   - **`worker/test/gate.test.mjs`**, the gate against a fake Ollama on a
     random port.
     - The four calls pass, and answers stream back unchanged.
     - These are refused, and never reach the fake:
       - every route that changes models (create, copy, pull, push,
         delete, blobs);
       - lookalike paths (case, `//`, `%2F`, `..`, a query string, a full
         address);
       - other methods, upgrades and CONNECT;
       - a model name not on its list;
       - a body over the limit, whatever length it claims;
       - a refused call sent right after an allowed one on the same
         connection.
     - A second call during the first gets 429 and never reaches the fake;
       after the first ends or is cancelled, the next call passes.
     - A hang-up stops the call to Ollama.
     - No body reaches the log.
   - **The start-up check's own tests:** with a fake sender, every send
     refused with "not permitted" passes; one UDP send that works fails;
     any other UDP error fails; a TCP connection or "connection refused"
     fails; a TCP timeout passes.
   - **Tests that change:** none. The `OLLAMA_URL` check comes after the
     other start-up checks, so the existing cases still fail where they
     did; one new case is added.
   - **`main.test.mjs`:** production without `OLLAMA_URL` is refused.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Staging's worker reads as before through the gate | Test: the worker's fake-backend run with `OLLAMA_URL` at the gate, in front of a fake Ollama | Yes: same answers posted, direct and through the gate |
| Production's worker talks to Ollama directly, with no gate in its way | Test: production refuses to start without an explicit `OLLAMA_URL`. README step 0 and its settings block. Its unit is unchanged | Yes |
| Staging still reaches its backend | The drop-in blocks only this machine's own and private addresses. The README check: `started` is followed by answers, not `backend-error` | On the VM (README step 6) |
| The sign still works | The IP filter doesn't touch abstract sockets. The live check (`stepped-aside` while production reads) waits until production's worker runs | Reasoned; live check later |
| The models stay; nothing is pulled again | Same image and volume; full names and fingerprints from `/api/tags` compared before and after | On the VM (README steps 1 and 2) |
| No secret or child's words in the gate's log | Test | Yes |
| The 70 worker tests pass, unchanged apart from `OLLAMA_URL` added to production's start-up tests | `npm test`; the diff of `test/` | Yes: 123/123; no existing test changed, one start-up case added |

## Questions for the owner

- **Q1. How staging is kept away from Ollama.**
  - (A) A lock on staging's service: a few lines next to it (a drop-in),
    plus the gate.
  - (B) A firewall rule by user (nftables), plus the gate. This is what
    the list said on Dec 22.
  - **A.** It covers everything staging's service runs, and checks itself
    each time it starts. It can't be lost by copying a unit again, and it
    doesn't fight Docker's own firewall rules.
  - What A doesn't cover: a program run as staging's user outside its
    service. Only an admin can start one, and an admin can change models
    anyway.
- **Q2. Ollama's port.**
  - (A) Move it to 434. A port under 1024 can only be opened by root.
  - (B) Keep 11434 and rely on the lock alone.
  - **A.** The lock stops staging's worker from standing in for Ollama, but
    any other non-root program on the VM could still do it on 11434. The
    cost is making the container again, about a minute, with no new
    download.
- **Q3. Where the gate and staging's units come from.**
  - (A) Their own root-owned checkout at a fixed commit.
  - (B) Production's checkout (`main`).
  - **A.** B waits on a promote and on production's worker being set up,
    and you can't do those yet. A works now.
- **Q4. The gate's program.**
  - (A) Node, in this repo, with tests.
  - (B) nginx with exact-match rules.
  - **A.** Node needs nothing new installed on the VM, and its tests run in
    CI. B is shorter, but it's a new package, and its rules can't check
    the model name in the body.

## Known limits

- **Who can still change models.** The VM's admin user and the `docker`
  group still can. That's on purpose: it's how the owner updates them.
- **The VM's other app** keeps whatever access it has today.
- **Programs listening on all addresses** (sshd, say) can be reached by
  staging at 127.0.0.2. The README lists them, but this change doesn't
  close them.
- **Per-request settings.** A request can carry its own settings, such as
  a system prompt, a template or runner options like the context size.
  - Prompts and templates are used for that request only.
  - Ollama loads the model again when runner options differ, so they don't
    carry over to production's next question. The owner should check this
    once on the VM (a README step).
  - Either way, nothing a request carries changes the stored model.
- **The gate's "only port 435" rule** (`SocketBindAllow=`) needs a systemd
  built with its BPF framework. Ubuntu 24.04's may not have it: then
  systemd skips the rule and logs it. The gate's own code still opens only
  435. The README checks which it is.
- **Per-request settings can still slow things down.** Staging can ask
  for very long answers or large runner settings, and that can delay
  production. It can't change a model. The gate refuses only odd
  `keep_alive` values (more than 15 minutes, or forever).
- **When the gate is down**, staging's worker sees Ollama as unreachable
  (`model-missing`) and waits. Production carries on.

## Tools

| Job | Tool |
|---|---|
| Security | The `security-auditor` agent. There's no "scan changes": `worker/` isn't a path CLAUDE.md lists |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C2 | Same agent, round 2 | 0 / 3 / 0 | I1 closed (reproduced before, gone after). Nits: `keep_alive` checked in any case, one at most (1); taking it off keeps Ollama on 434, so production still starts (2); an empty `JoinsNamespaceOf=` did nothing, removed (3). |
| Security 2 | Same agent, round 2 | 0 / 3 / 0 | All earlier findings closed. Nits: `keep_alive` (1, as C2's); the lock also clears `PAMName=` and the other start and stop lines (2); moving on lists every changed file in `worker/` first (3). |
| C1 | code-reviewer, high | 1 / 9 / 0 | I1: a caller that hung up while waiting left the gate busy for good; the gate now drops a call whose caller is gone before taking the slot, the body reader ends on a hang-up, and a test covers it. Nits: a hang-up mid-body no longer stops the gate (1); the port rule's systemd need, checked in the README and in Known limits (2); no IPv6 counts as blocked for ::1 only (3); the check also tries the cloud's metadata address (4); an empty VM address stops at `test -n` (5); step 0 replaces the line with `sudo` (6); a name-lookup check (7); a 16-minute ceiling per call (8); step 2 waits for Ollama, moving on checks the commit again, and production's `OLLAMA_URL` must be this machine on a port under 1024 (9). |
| Security 1 | security-auditor | 0 / 8 / 1 | Nits: the gate survives a hang-up mid-body (1, as C1's); the lock now also sets how staging starts, its network and its rights, and the comment says the fixed checkout is the real guard (2); read all five files and diff them when moving on (3); step 0 replaces any old `OLLAMA_URL` and production refuses anything but a low port here (4); UDP listeners too, "nothing that passes requests on", and a public IPv6 address (5); odd `keep_alive` refused, the rest in Known limits (6); no IPv6 (7, as C1's); "take it off" points to the gate's (8). Older O1: staging's settings are now root-owned, readable by staging's user only (README setup and step 1). |
| A3 | Same agent, round 3 | 0 / 5 / 0 | I-a and I-b closed. Nits taken: drop-ins renamed `10-`/`20-` so the VM's address isn't cleared, and the check looks for it (1); the TCP extra has a 2-second limit and a timeout passes (2); only routable probe addresses, no IPv6 private one (3); the test says 429 (4); on a new VM the fixed checkout comes before staging's unit (5). |
| A2 | Same agent, round 2 | 2 / 7 / 0 | I1 and I4 closed. I-a: production's setup step still copied staging's unit from `/opt/showme`; every copy now comes from the fixed checkout, with the same check after it. I-b: a filtered TCP connect hangs rather than failing with "not permitted"; the check now sends UDP to fixed addresses (refused at once by the filter), TCP only as an extra, and the owner confirms it on and off once. Nits: the gate sends on the body it checked and refuses a second `model` key in any case (1); `ExecStartPre=` cleared too (2); the gate may open only port 435 (3); the VM's address in a second drop-in (4); the order for taking it off (5); which tests change (6); 429 rather than a queue (7). |
| A1 | security-auditor (fresh) | 4 / 9 / 1 | I1: 1434 isn't root-only (ports under 1024 are); Ollama goes to 434 and the gate to 435, with a sysctl check. I2: staging's own unit could undo the drop-in or skip the gate; every unit staging depends on now comes from the fixed checkout, the drop-in starts with empty lists, and "Update it" no longer copies staging's unit. I3: a check run as staging's user outside the service proves nothing; the service now checks itself at start, and doesn't start unless blocked. Q1 says this isn't a firewall rule by user. I4: production would fall back to the free 11434; step 0 sets its `OLLAMA_URL` first, and production won't start without one. Nits: wider deny list, with the VM's own address and an `ss` check (1); how the gate passes calls on, one at a time (2); a low port and an IP lock for the gate (3); only the three model names, and a VM check on runner options (4); full fingerprints compared (5); stop staging first; `EnvironmentFile` wins (6); exact commands for the fixed checkout, and read it once (7); a Docker network check (8); the sign's live check waits for production (9). Older O1 (cloud metadata reachable) is closed by `link-local`. The nginx option is Q4 |

## The owner's OKs

- Plan: "Plan OK build with A", Dec 22 (Q1 to Q4 all A).
