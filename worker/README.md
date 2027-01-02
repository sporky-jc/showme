# Scribbles' worker

A small Node program that runs on the owner's VM next to the local models
(Ollama). It asks the Show ME backend for sentences to read, sends each
request to the local model, and posts the model's reply back. It only
connects out: no port is opened on the VM, and nothing connects in.

- It writes no prompt and reads no answer: the backend sends each exact
  request and checks every reply (`backend/reviewer/asks.ts`).
- It is never told who wrote a sentence, and it logs ids and outcomes only,
  never a child's words.
- It runs one model over everything waiting, then the next, so only one
  model is loaded at a time.
- If it stops, or the VM goes down, sentences just wait. When it's stopped
  on purpose, it gives back what it was reading, so that's handed out again
  at once. If the VM just goes down, it's handed out again after 15 minutes.

Nothing here runs until the owner runs these commands on the VM. Turning
Scribbles on ("suggest" or "decide") is a separate step, the owner's call.

## Let the VM read the code

The VM gets this repository's code with a key of its own that can only read
this one repository. It works while the repository is public, and it's the
only way once it's private. Do this once, before anything below. Root keeps
the key in `/root/.ssh`, which the workers can't open: never put it in
`/opt/showme`.

**1. Make the key, and tell root's git when to use it**

```sh
sudo install -d -m 0700 /root/.ssh
sudo test -f /root/.ssh/showme_read || sudo ssh-keygen -q -t ed25519 -N '' -C showme-vm-read-only -f /root/.ssh/showme_read
# GitHub's own key, from its docs ("GitHub's SSH key fingerprints")
echo 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl' | sudo tee /root/.ssh/showme_known_hosts >/dev/null
sudo grep -qs '^Host github-showme$' /root/.ssh/config || sudo tee -a /root/.ssh/config >/dev/null <<'CONFIG'

Host github-showme
  HostName github.com
  HostKeyAlias github.com
  User git
  IdentityFile /root/.ssh/showme_read
  IdentitiesOnly yes
  UserKnownHostsFile /root/.ssh/showme_known_hosts
  StrictHostKeyChecking yes
CONFIG
sudo chmod 600 /root/.ssh/config
sudo cat /root/.ssh/showme_read.pub   # the public half: safe to copy
```

**2. Give it to GitHub.** The repository → **Settings** → **Deploy keys** →
**Add deploy key**. Title: `showme VM, read only`. Paste the line from step 1.
Leave **Allow write access** off. **Add key**.

**3. Try it** (on a new VM, `sudo apt-get install -y git` first)

```sh
sudo git ls-remote github-showme:sporky-jc/showme refs/heads/main   # one line: a commit, then refs/heads/main
```

**4. If the VM was set up before this**, point the folders it already has at
the new address. It skips any that aren't there, and changes no file the
workers use:

```sh
for folder in /opt/showme /opt/showme-production /opt/ollama-gate; do
  sudo test -d "$folder/.git" || continue
  sudo git -C "$folder" remote set-url origin github-showme:sporky-jc/showme
  sudo git -C "$folder" fetch --quiet --dry-run origin && echo "$folder OK"
done
```

Each folder should say `OK`. To undo it, run the same loop with
`https://github.com/sporky-jc/showme` as the address (only works while the
repository is public).

## Set up (Ubuntu 24.04, ARM)

Run these on the VM as a user who can use `sudo`. They don't touch the
VM's other app. Ollama gets at most 9 GB of memory, so the other app keeps
the rest.

**1. Ollama, reachable from this machine only (no open port), on a port
only root can open (434)**

```sh
sudo apt-get update && sudo apt-get install -y curl gnupg docker.io git
# Node 24, from NodeSource (Ubuntu 24.04's own Node 18 can't run the worker)
curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | sudo gpg --dearmor --yes -o /usr/share/keyrings/nodesource.gpg
echo "deb [signed-by=/usr/share/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" | sudo tee /etc/apt/sources.list.d/nodesource.list
sudo apt-get update && apt-cache policy nodejs | grep 'Candidate: 24' && sudo apt-get install -y nodejs
sudo docker run -d --name ollama --restart unless-stopped \
  -p 127.0.0.1:434:11434 \
  -e OLLAMA_MAX_LOADED_MODELS=1 -e OLLAMA_NUM_PARALLEL=1 \
  --memory 9g --cpu-shares 256 \
  -v ollama:/root/.ollama ollama/ollama:0.40.14
```

**2. The three models** (about 20 GB of disk, once)

```sh
for model in llama-guard3:8b gemma4:e4b qwen3.5:9b; do
  sudo docker exec ollama ollama pull "$model"
done
```

**3. The worker's own user, and the code**

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin scribbles
sudo git clone --depth 1 --filter=blob:none --sparse github-showme:sporky-jc/showme /opt/showme
sudo git -C /opt/showme sparse-checkout set worker
/usr/bin/node --version   # v24 or newer (the services run this one)
```

**4. The key and settings, readable only by the worker's user**

The key is the one in the GitHub secret `STAGING_WORKER_KEY` (staging first).
`read -s` keeps it out of the screen and the shell history.

```sh
sudo mkdir -p /etc/scribbles-worker
read -rs -p "Worker key: " KEY && echo "$KEY" | sudo tee /etc/scribbles-worker/key >/dev/null && unset KEY
sudo tee /etc/scribbles-worker/env >/dev/null <<'SETTINGS'
BACKEND_URL=https://<the staging backend's address>
WORKER_KEY_FILE=/etc/scribbles-worker/key
WORKER_NAME=vm
SETTINGS
sudo chown -R root:scribbles /etc/scribbles-worker
sudo chmod 0750 /etc/scribbles-worker && sudo chmod 0440 /etc/scribbles-worker/key /etc/scribbles-worker/env
```

**5. Start it.** First set up the gate ("The gate" below, steps 3 to 5):
staging's worker reaches the models only through it. Then:

```sh
sudo cp /opt/ollama-gate/worker/scribbles-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now scribbles-worker
```

## Check on it

```sh
systemctl status scribbles-worker
journalctl -u scribbles-worker -n 50     # ids and outcomes only
```

`model-missing` means a model isn't in Ollama (step 2). `model-not-loading`
means Ollama couldn't load a model within 15 minutes: check memory with
`free -h` and `sudo docker logs --tail 30 ollama`. `model-not-answering`
means a model stopped answering partway (Ollama stopped or restarting):
no sentence is blamed, and it's tried again on the next pass. A sentence
counts a failed try (`"failed":true`) only once the model has answered
something after it. A reply that comes but can't be read is checked by the
backend: it counts only if that model has read another sentence since this
one's last try (or in the 5 minutes before a first try), unless a
worry was already seen on the sentence. `backend-error`
means the backend couldn't be reached or refused the key; the worker waits
longer after each one, up to 10 minutes, and carries on by itself.

`can't use the "production is reading" sign` means this Node is a build that
can't do what the two workers need to take turns. The worker won't start,
and tries again every 30 seconds: see "Update Node".

## Update it

```sh
sudo git -C /opt/showme pull && sudo systemctl restart scribbles-worker
```

This updates only its code. Its unit, the lock and the gate come from the
fixed checkout in `/opt/ollama-gate`, never from `/opt/showme`: see "The
gate".

## Update Node

The worker runs on Node 24, from NodeSource. Ubuntu's own updates may not
cover it, so update it by hand now and then. Stop both workers first and
start them after: a worker keeps its old Node until it restarts, and
workers on different Nodes may not see each other's sign.

On an older Node (such as Ubuntu's own 18), first add NodeSource's key and
list: the `curl … gpg` and `echo … tee` lines in step 1 of "Set up" (not the
rest of that step). Check that nothing else on the VM uses Node.

```sh
sudo systemctl stop scribbles-worker
systemctl cat scribbles-worker-production >/dev/null 2>&1 && sudo systemctl stop scribbles-worker-production
sudo apt-get update && sudo apt-get install nodejs
```

It asks before it removes anything: only `node-…`, `libnode…` and
`nodejs-doc` packages should go. Then go on only if this says v24 or newer:

```sh
/usr/bin/node --version
```

```sh
sudo systemctl restart scribbles-ollama-gate
sudo systemctl start scribbles-worker
systemctl is-enabled --quiet scribbles-worker-production 2>/dev/null && sudo systemctl start scribbles-worker-production
```

Each worker's log should then say `started`.

## Stop it, or take it all off

(Take the gate off first: "The gate", "To take it off".)

```sh
sudo systemctl disable --now scribbles-worker          # stop
sudo rm /etc/systemd/system/scribbles-worker.service && sudo systemctl daemon-reload
sudo rm -rf /etc/scribbles-worker /opt/showme
sudo userdel scribbles
sudo docker rm -f ollama && sudo docker volume rm ollama   # the models too
```

If production's worker and the gate are gone too, nothing needs the key that
reads the code. On GitHub, delete it (**Settings** → **Deploy keys**), then
here delete it and its `Host github-showme` lines in `/root/.ssh/config`:

```sh
sudo rm -f /root/.ssh/showme_read /root/.ssh/showme_read.pub /root/.ssh/showme_known_hosts
```

## Production's worker

A second service on the same VM reads for production. It has its own user,
its own code and its own key, and it reads only while production's backend
runs the same commit as its code. After a promote it waits (`version-mismatch`
in its log) until it's updated, then carries on.

Until Scribbles is turned on in production, it has nothing to read.

**Production goes first.** While production's worker reads, it puts up a
"production is reading" sign that only programs on this machine (not
containers with their own network) can see (`MODEL_TURN=first`).
Staging's worker (`MODEL_TURN=second`, the default) looks for it before each
question and steps aside: it keeps the answers it has, gives its sentences
back, and tries again later. So the two never swap models back and forth.

**Production reads only pinned models.** Both workers use the same three
models, and production's settings pin each one's full fingerprint. If a
model ever changes on the VM (an update, or anything else), production reads
nothing with it (`model-changed`) until its fingerprint matches its pin
again. A change made and undone within one question can still slip
through: item 8c closes that.
Staging carries on with the new model. (The backend only counts answers
under these three names, so production can't use copies with other names.)

**Before you start it:** if production ever had Scribbles on ("suggest" or
"decide") with a worker key, sentences from then may still be waiting. Ask
Claude to check first, and leave this service off until then.

**1. Its own user and code** (`main` is always what production runs)

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin scribbles-production
sudo git clone --depth 1 --branch main --filter=blob:none --sparse github-showme:sporky-jc/showme /opt/showme-production
sudo git -C /opt/showme-production sparse-checkout set worker
```

**2. The models' fingerprints.** This pulls each model again, so it's the
registry's model and not whatever is on the VM now (staging's side can
change that), then prints the three settings that pin them. Run it again
whenever you update the models on purpose (below).

Stop staging's worker while you do this, so nothing changes the models
between the pull and the read; step 4 starts it again.

```sh
sudo systemctl stop scribbles-worker
MODELS=$(umask 077; mktemp)
for model in llama-guard3:8b gemma4:e4b qwen3.5:9b; do sudo docker exec ollama ollama pull "$model"; done
node -e 'fetch("http://127.0.0.1:434/api/tags").then((r) => r.json()).then(({ models }) => {
  for (const [setting, name] of [["SAFETY", "llama-guard3:8b"], ["FIRST", "gemma4:e4b"], ["SECOND", "qwen3.5:9b"]]) {
    const digest = String(models.find((m) => m.name === name)?.digest ?? "").replace(/^sha256:/, "");
    console.log(`${setting}_MODEL_DIGEST=${/^[0-9a-f]{64}$/.test(digest) ? digest : "missing"}`);
  }
})' > "$MODELS"
cat "$MODELS"   # three lines; each is 64 letters and digits, never "missing"
```

`ollama list` shows only the first 12 characters of a fingerprint; the
worker needs all 64, so use these lines.

**3. Its key and settings.** The key is the value of the GitHub secret
`PRODUCTION_WORKER_KEY`. GitHub can't show a secret again: if you didn't
keep it, make a new key (for example `openssl rand -hex 32`), save it in
GitHub as `PRODUCTION_WORKER_KEY` and here. Production gets a new key at its
next promote; until then the worker's calls are refused (`backend-error`).

```sh
sudo install -d -m 0750 -o root -g scribbles-production /etc/scribbles-worker-production
read -rs -p "Production worker key: " KEY && printf '%s\n' "$KEY" | sudo install -m 0440 -o root -g scribbles-production /dev/stdin /etc/scribbles-worker-production/key && unset KEY
test -s "$MODELS" && { cat <<'SETTINGS'; cat "$MODELS"; } | sudo install -m 0600 -o root -g root /dev/stdin /etc/scribbles-worker-production/env && rm "$MODELS"
BACKEND_URL=https://us-central1-showme-backend-789.cloudfunctions.net/apiv2
WORKER_KEY_FILE=/etc/scribbles-worker-production/key
WORKER_NAME=vm-production
MATCH_BACKEND_VERSION=yes
MODEL_TURN=first
OLLAMA_URL=http://127.0.0.1:434
SETTINGS
```

Root owns them, so the worker can read its key but can't change its own
settings; systemd reads the settings as root.

With `MATCH_BACKEND_VERSION=yes` the worker won't start unless
`BACKEND_URL` is production's (`showme-backend-789`): right after a promote
staging runs the same commit, so the version check alone can't tell them
apart. It also won't start without `MODEL_TURN=first` and all three full
fingerprints, or without `OLLAMA_URL` (so it never uses the old 11434,
which anyone could open).

Keep staging's `QUESTION_TIMEOUT_MINUTES` and `LOAD_TIMEOUT_MINUTES` at or
under production's `LOAD_TIMEOUT_MINUTES`: production's first load can
wait behind staging's question or load. The defaults are equal, which works
because a real load takes about 2 minutes, not 15.

**4. Both services, kept apart.** Staging's unit comes from the gate's
fixed checkout ("The gate"), never from `/opt/showme`.

```sh
sudo git -C /opt/showme pull
sudo cp /opt/ollama-gate/worker/scribbles-worker.service /opt/showme-production/worker/scribbles-worker-production.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl restart scribbles-worker && systemctl is-active scribbles-worker
sudo systemctl enable --now scribbles-worker-production
systemctl show -p InaccessiblePaths scribbles-worker scribbles-worker-production
systemctl show -p User -p SupplementaryGroups -p IPAddressAllow -p IPAddressDeny scribbles-worker
sleep 10 && sudo journalctl -u scribbles-worker-production -n 20   # "started", then "version-match"
```

`is-active` should say `active`. The last line should show `User=scribbles`,
no groups, and the lists from "The gate". The `InaccessiblePaths` lines should name
production's two folders for `scribbles-worker`, and staging's two
(`/etc/scribbles-worker`, `/opt/showme`) for `scribbles-worker-production`.

**After every promote or rollback** (a rollback rewrites `main`, so this
fetches it fresh rather than `git pull`):

```sh
sudo git -C /opt/showme-production fetch --depth 1 origin main
sudo git -C /opt/showme-production reset --hard FETCH_HEAD
sudo systemctl restart scribbles-worker-production
```

Its log: `sudo journalctl -u scribbles-worker-production -n 50`.
`version-match` means it reads. `version-mismatch` means production runs
another commit (update it as above, or production's backend is away:
`backend` shows `none`). `version-unknown` means it can't read its own
commit: clone it again as in step 1. A rollback to a version from before
this check reads with no check: update it right away.

`reading-sign-up` means production is reading and staging is stepping aside
(staging's log says `stepped-aside`). `reading-sign-taken` means something
else on the VM holds the sign's name: production reads anyway, but staging
may not step aside. `model-changed` means a model's fingerprint isn't its
pin: production reads nothing with it. First find out why (did someone
update it?). Then run step 2, which pulls the registry's model again, and
compare: if the fingerprint is back to the pinned one, restart production's
worker; if it's a new one you meant to take, put the new line in its
settings (below). `model-unloaded` means the model was taken out of memory
mid-question (something else loaded one): production tries again later.
`models-unreadable` means production couldn't ask Ollama
for its list: check that Ollama is up.

While production reads for a long time, staging's "worker quiet" alarm may
email you: that's expected.

**Updating the models on purpose:** pull the new model; production stops
reading with it (`model-changed`) while staging tries it. Note its full
fingerprint then: run step 2 (it stops staging's worker; start it again
with `sudo systemctl start scribbles-worker`) and keep its output. When you're happy with it, run step 2 and check the line
matches the one you noted, put the new `_MODEL_DIGEST` lines in
`/etc/scribbles-worker-production/env` (`sudoedit
/etc/scribbles-worker-production/env`), and restart production's worker.

**If production's worker was set up before it took turns:** first run step
2 and add its three lines and `MODEL_TURN=first` to its settings, then update staging's worker (`git pull`, restart), then update
production's after the next promote. Its old code ignores the new lines;
its new code won't start without them.

To take it off: `sudo systemctl disable --now scribbles-worker-production`,
then remove its unit, `/etc/scribbles-worker-production`,
`/opt/showme-production` and the `scribbles-production` user.

## The gate

Staging's code is merged with less review than production's, and Ollama
has no login. So staging's worker reaches the models only through a small
gate (`gate.mjs`). The gate lets it list the three models, load them and
ask questions, and nothing else: no copying, pulling, creating or deleting
models. A lock on staging's service (`10-staging-no-ollama.conf`) stops it
reaching Ollama any other way. The service checks that lock each time it
starts, and won't start if it can reach Ollama directly. Ollama moves to
port 434, which only root can open, so nothing else can stand in for it
while it restarts. Production's worker talks to Ollama directly, as before.

The gate, the lock and staging's unit come from their own checkout in
`/opt/ollama-gate`, owned by root and fixed at one commit. A change merged
into staging's code doesn't reach them until you move that checkout on
purpose.

None of this needs production's worker. Run the steps in this order.

**0. Production's worker, if it's set up.** Point it at Ollama's new
address first, so it never uses the old port:

```sh
if systemctl cat scribbles-worker-production >/dev/null 2>&1; then
  sudo systemctl stop scribbles-worker-production
  sudo sed -i '/^OLLAMA_URL=/d' /etc/scribbles-worker-production/env
  echo 'OLLAMA_URL=http://127.0.0.1:434' | sudo tee -a /etc/scribbles-worker-production/env >/dev/null
  sudo grep '^OLLAMA_URL=' /etc/scribbles-worker-production/env   # exactly one line: http://127.0.0.1:434
fi
```

It starts again in step 6.

**1. Stop staging's worker, and note the models.**

```sh
sudo systemctl stop scribbles-worker
sysctl net.ipv4.ip_unprivileged_port_start   # must say 1024
grep '^nameserver' /etc/resolv.conf          # must say 127.0.0.53 (the lock allows only that for name lookups)
systemctl --version | grep -o '[+-]BPF_FRAMEWORK'   # "+": the gate is held to port 435; "-": it isn't (its code still opens only 435)
sudo chown -R root:scribbles /etc/scribbles-worker && sudo chmod 0750 /etc/scribbles-worker && sudo chmod 0440 /etc/scribbles-worker/key /etc/scribbles-worker/env
sudo sed -i '/^OLLAMA_URL=/d' /etc/scribbles-worker/env   # a line here would win over the lock's, and point past the gate
curl -s 127.0.0.1:11434/api/tags | node -e 'let t="";process.stdin.on("data",(c)=>(t+=c)).on("end",()=>{for(const m of JSON.parse(t).models)console.log(m.name,m.digest)})' > ~/models-before
cat ~/models-before
```

**2. Make Ollama again on port 434.** Same image, same `ollama` volume:
the models stay, and nothing is downloaded again.

```sh
sudo docker rm -f ollama
sudo docker run -d --name ollama --restart unless-stopped \
  -p 127.0.0.1:434:11434 \
  -e OLLAMA_MAX_LOADED_MODELS=1 -e OLLAMA_NUM_PARALLEL=1 \
  --memory 9g --cpu-shares 256 \
  -v ollama:/root/.ollama ollama/ollama:0.40.14
for i in $(seq 1 30); do curl -sf 127.0.0.1:434/api/tags >/dev/null && break; sleep 2; done
curl -s 127.0.0.1:434/api/tags | node -e 'let t="";process.stdin.on("data",(c)=>(t+=c)).on("end",()=>{for(const m of JSON.parse(t).models)console.log(m.name,m.digest)})' | diff ~/models-before - && echo "models the same"
```

**3. The gate's own checkout, at a fixed commit.** Use the full commit hash
of the merged pull request that added the gate (on GitHub, the merge
commit's page), or a later one you've read.

```sh
GATE_COMMIT=<the full 40-character commit hash>
sudo git clone --filter=blob:none --no-checkout --sparse github-showme:sporky-jc/showme /opt/ollama-gate
sudo git -C /opt/ollama-gate sparse-checkout set worker
sudo git -C /opt/ollama-gate checkout --quiet "$GATE_COMMIT"
test "$(sudo git -C /opt/ollama-gate rev-parse HEAD)" = "$GATE_COMMIT" && echo "commit OK"
sudo chown -R root:root /opt/ollama-gate && sudo chmod -R go-w /opt/ollama-gate
# Read these once: the gate, the check, the lock and the units (about 300 lines in all)
less /opt/ollama-gate/worker/gate.mjs /opt/ollama-gate/worker/no-ollama-check.mjs /opt/ollama-gate/worker/*.conf /opt/ollama-gate/worker/scribbles-worker.service /opt/ollama-gate/worker/scribbles-ollama-gate.service
```

**4. The gate's user and service.**

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin ollama-gate
sudo cp /opt/ollama-gate/worker/scribbles-ollama-gate.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now scribbles-ollama-gate
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.2:435/api/tags        # 200
curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.2:435/api/pull  # 403
```

**5. The lock on staging's service, and staging's unit.** The second file
(two lines) holds the VM's own address. It must never have an empty
`IPAddressDeny=` line: that would clear the first file's lists. The `test`
stops it if the address wasn't found.

```sh
sudo install -d -m 0755 /etc/systemd/system/scribbles-worker.service.d
sudo cp /opt/ollama-gate/worker/10-staging-no-ollama.conf /etc/systemd/system/scribbles-worker.service.d/
VM_ADDRESS=$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p') && echo "$VM_ADDRESS"
test -n "$VM_ADDRESS" && printf '[Service]\nIPAddressDeny=%s\n' "$VM_ADDRESS" | sudo tee /etc/systemd/system/scribbles-worker.service.d/20-vm-address.conf >/dev/null
sudo cp /opt/ollama-gate/worker/scribbles-worker.service /etc/systemd/system/
sudo systemctl daemon-reload
```

**6. Start them again.**

```sh
sudo systemctl start scribbles-worker
systemctl is-enabled --quiet scribbles-worker-production 2>/dev/null && sudo systemctl start scribbles-worker-production
sleep 20 && sudo journalctl -u scribbles-worker -n 20   # "ollama-blocked", "started", then reading as before
```

**7. The checks.**

```sh
systemctl show -p User -p SupplementaryGroups -p IPAddressAllow -p IPAddressDeny scribbles-worker
id scribbles                         # no "docker" in the groups
sudo docker network inspect bridge --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}{{.EnableIPv6}}'
sudo ss -ltnp | grep -E '0\.0\.0\.0:|\[::\]:|\*:'
sudo ss -lunp | grep -E '0\.0\.0\.0:|\[::\]:|\*:'
ip -6 addr show scope global
```

- **The `show` line:** `User=scribbles`, no groups, `IPAddressAllow=`
  showing 127.0.0.2 and 127.0.0.53, and `IPAddressDeny=` showing the
  ranges and your VM's address.
- **`id`:** staging's user is never in the `docker` group. That group can
  change any model.
- **The Docker network:** the subnet starts with `172.` and IPv6 is
  `false`.
- **`ss`:** the programs listening on every address. Staging's worker can
  reach these at 127.0.0.2. Each one must be something that doesn't pass
  requests on (sshd is fine; a web server or proxy in front of this machine
  or Docker isn't).
- **`ip -6`:** if the VM has a public IPv6 address, add a second
  `IPAddressDeny=` line with it to `20-vm-address.conf`, the same way.

**Once only, to see the check tells the two apart:** inside the service
(with the lock) it said `ollama-blocked` in step 6. Run it by hand, outside
the service and so without the lock, and it must refuse:

```sh
sudo -u scribbles node /opt/ollama-gate/worker/no-ollama-check.mjs; echo "exit $?"   # "ollama-reachable", exit 1
```

Ollama loads a model again when a request asks for different runner
settings (the context size, say), so a request from staging can't leave
settings behind for production's next question. To see it once: after
staging has read, look at `sudo docker logs --tail 50 ollama` while
production reads, for a fresh load.

**Its log:** `sudo journalctl -u scribbles-ollama-gate -n 50`. You'll see
`gate-passed` and `gate-refused` lines, each with its method, path and
reason, and never a request's words. `why: "busy"` means a second call
came while one was running: staging's worker tries again later.

**Moving the gate on** (only when one of its files changes, and after
you've read the change in all of them):

```sh
GATE_COMMIT=<the new full commit hash>
OLD_COMMIT=$(sudo git -C /opt/ollama-gate rev-parse HEAD)
sudo git -C /opt/ollama-gate fetch --filter=blob:none origin "$GATE_COMMIT"
sudo git -C /opt/ollama-gate diff --stat "$OLD_COMMIT" "$GATE_COMMIT" -- worker/   # read any new file these five use, too
sudo git -C /opt/ollama-gate diff "$OLD_COMMIT" "$GATE_COMMIT" -- worker/gate.mjs worker/no-ollama-check.mjs worker/scribbles-worker.service worker/scribbles-ollama-gate.service worker/10-staging-no-ollama.conf
sudo git -C /opt/ollama-gate checkout --quiet "$GATE_COMMIT"
test "$(sudo git -C /opt/ollama-gate rev-parse HEAD)" = "$GATE_COMMIT" && echo "commit OK"
sudo chown -R root:root /opt/ollama-gate && sudo chmod -R go-w /opt/ollama-gate
sudo cp /opt/ollama-gate/worker/scribbles-ollama-gate.service /opt/ollama-gate/worker/scribbles-worker.service /etc/systemd/system/
sudo cp /opt/ollama-gate/worker/10-staging-no-ollama.conf /etc/systemd/system/scribbles-worker.service.d/
sudo systemctl daemon-reload && sudo systemctl restart scribbles-ollama-gate scribbles-worker
```

Then run the step 7 checks again, and look for `ollama-blocked` in
staging's log.

**To take it off:** leave Ollama on port 434, and production as it is
(production's worker won't start with Ollama on a port anyone can open).
Only the gate and the lock go, and staging talks to Ollama directly again:

```sh
sudo systemctl stop scribbles-worker
sudo rm -r /etc/systemd/system/scribbles-worker.service.d
sudo systemctl disable --now scribbles-ollama-gate
sudo rm /etc/systemd/system/scribbles-ollama-gate.service
sudo sed -i '/^OLLAMA_URL=/d' /etc/scribbles-worker/env
echo 'OLLAMA_URL=http://127.0.0.1:434' | sudo tee -a /etc/scribbles-worker/env >/dev/null
sudo systemctl daemon-reload && sudo systemctl start scribbles-worker
sudo rm -rf /opt/ollama-gate && sudo userdel ollama-gate
```

Do this only while Scribbles is off in production: without the gate,
staging's side can change the models again.

## Settings

| Name | What | Default |
| --- | --- | --- |
| `BACKEND_URL` | The backend's address (https only) | (needed) |
| `WORKER_KEY_FILE` | A file holding only the worker's key | (needed) |
| `WORKER_NAME` | A name for this worker, for its claims | `vm` |
| `OLLAMA_URL` | Where Ollama is: the gate for staging (set by its lock: while the lock is on, never put it in staging's settings file), Ollama itself (`http://127.0.0.1:434`) for production, where it's needed | `http://127.0.0.1:11434` |
| `SAFETY_MODEL`, `FIRST_MODEL`, `SECOND_MODEL` | The models | `llama-guard3:8b`, `gemma4:e4b`, `qwen3.5:9b` |
| `QUESTION_TIMEOUT_MINUTES` | How long to wait for one answer | `5` |
| `LOAD_TIMEOUT_MINUTES` | How long to wait for a model to load | `15` |
| `MATCH_BACKEND_VERSION` | `yes`: read only while the backend runs this code's commit (production) | `no` |
| `MODEL_TURN` | `first`: put up the "production is reading" sign while reading (production). `second`: step aside while it's up (staging) | `second` |
| `SAFETY_MODEL_DIGEST`, `FIRST_MODEL_DIGEST`, `SECOND_MODEL_DIGEST` | Each model's full fingerprint (64 characters); with them set, a model that doesn't match is never read with. Needed with `MATCH_BACKEND_VERSION=yes` | (none) |

## Tests

`npm test` (no packages to install): against a fake backend and fake
models, no network. The sign's own tests need Linux and are skipped
elsewhere.
