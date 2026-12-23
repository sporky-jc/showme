# Plan: the worker needs a Node that can use the sign (Node 24)

## Size

Normal: the worker refuses to start in one new case. No change to how it
reads or when it steps aside.

## The problem

Item 8b's "production is reading" sign is a Linux abstract socket. The VM
had Ubuntu 24.04's own Node (18.19.1, built with libuv 1.48.0), and that
build can't use one: looking gives `EINVAL`, and the sign can't be put up.
Staging took the error as "production is reading", stepped aside every time
and read nothing. Production's sign would never have gone up. The README
said "18 or newer", and the tests ran only on newer versions.

On December 22 the owner put Node 24 on the VM (only the worker uses Node
there), and staging read ten test sentences.

## Goal

A Node that can't use the sign is found at start-up, with a clear message,
never by quietly not reading. New VMs get Node 24, the version CI uses.

How we'll know after merge: staging's worker, updated on the VM, logs
`started`.

## What changes

1. **`worker/sign.mjs`:** `works()` puts up a sign with a made-up name,
   checks that it's seen and that another name isn't, and takes it down.
   On a Mac, where there's no sign, it says yes.
2. **`worker/main.mjs`:** after the settings checks, if `works()` says no,
   say why ("this Node can't use the sign", its version, "install Node 24,
   see README.md") and exit with 1. For both workers. systemd tries again
   every 30 seconds and logs the message each time. So production's worker
   stops with a loud message on such a Node, instead of reading with no
   sign: its sentences wait until Node is fixed.
3. **`worker/package.json`:** `engines` says 24 or newer.
4. **`worker/README.md`:** step 1 installs Node 24 from NodeSource (and
   stops if its list can't be added); step 3 checks `/usr/bin/node`, the one
   the services run; a short how-to for updating Node that stops both workers
   and restarts the gate; the new message explained; and the gate's step 1
   removes any `OLLAMA_URL` from staging's settings (systemd lets the
   settings file win over the lock's line, so staging would look for Ollama
   where it's blocked).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Reading, stepping aside, the real sign's name | `worker.mjs` untouched; existing tests unchanged | Yes |
| The settings checks and their messages | They run first; existing tests unchanged | Yes |
| The start-up check never touches the real sign, on any Node that passes it | A made-up name each time; a test records every name the check uses | Yes |
| A dropped start-up check fails CI | A test starts `main.mjs` with sockets that fail as on the bad Node, and expects the refusal | Yes |
| The gate and the lock | Not touched, and they run from their own checkout | Yes |

Also run on Ubuntu's Node 18.19.1: the worker refuses, exit 1.

## Not doing

- The socket-file sign (planned, audited, not built): Node 24 fixes it
  without changing the sign.
- A CI run on Ubuntu's old Node: the worker now refuses it.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| C2 | code-reviewer, fixes only | 0 / 0 / 0 | Approved. |
| C1 | code-reviewer, medium | 1 / 5 / 0 | I1: a test that the check never uses the real sign's name. Nits: the same test counts the take-down (2); the refusal tests can't reach a network (3); "Update Node" in separate blocks, with what may be removed (4); production's worker is started only if it's enabled, here and in the gate's step 6 (5); the section's right name (6). |
| A1 | code-reviewer, plan | 2 / 6 / 1 | I1: workers on different Nodes can't see each other's sign, so the how-to stops both and restarts all. I2: a CI test for the refusal itself. Nits: remove `OLLAMA_URL`, not only look for it (1); no Ubuntu Node if NodeSource fails (2); "on any Node that passes" (3); check `/usr/bin/node` (4); production stops loudly, said above (5); a line on updating Node (6). Older: `stepped-aside` doesn't log which error it saw; left for a follow-up. |

## The owner's OKs

- "Build the Node 24 PR", Dec 23, after the change was described in chat.
