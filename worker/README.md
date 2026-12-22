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

## Set up (Ubuntu 24.04, ARM)

Run these on the VM as a user who can use `sudo`. They don't touch the
VM's other app. Ollama gets at most 9 GB of memory, so the other app keeps
the rest.

**1. Ollama, reachable from this machine only (no open port)**

```sh
sudo apt-get update && sudo apt-get install -y docker.io nodejs git
sudo docker run -d --name ollama --restart unless-stopped \
  -p 127.0.0.1:11434:11434 \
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
sudo git clone --depth 1 --filter=blob:none --sparse https://github.com/sporky-jc/showme /opt/showme
sudo git -C /opt/showme sparse-checkout set worker
node --version   # 18 or newer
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
sudo chown -R scribbles:scribbles /etc/scribbles-worker
sudo chmod 0700 /etc/scribbles-worker && sudo chmod 0400 /etc/scribbles-worker/key /etc/scribbles-worker/env
```

**5. Start it**

```sh
sudo cp /opt/showme/worker/scribbles-worker.service /etc/systemd/system/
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

## Update it

```sh
sudo git -C /opt/showme pull && sudo systemctl restart scribbles-worker
```

If you copy `scribbles-worker.service` again after an update, run
`sudo systemctl daemon-reload` and restart it.

## Stop it, or take it all off

```sh
sudo systemctl disable --now scribbles-worker          # stop
sudo rm /etc/systemd/system/scribbles-worker.service && sudo systemctl daemon-reload
sudo rm -rf /etc/scribbles-worker /opt/showme
sudo userdel scribbles
sudo docker rm -f ollama && sudo docker volume rm ollama   # the models too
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
sudo git clone --depth 1 --branch main --filter=blob:none --sparse https://github.com/sporky-jc/showme /opt/showme-production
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
node -e 'fetch("http://127.0.0.1:11434/api/tags").then((r) => r.json()).then(({ models }) => {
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
SETTINGS
```

Root owns them, so the worker can read its key but can't change its own
settings; systemd reads the settings as root.

With `MATCH_BACKEND_VERSION=yes` the worker won't start unless
`BACKEND_URL` is production's (`showme-backend-789`): right after a promote
staging runs the same commit, so the version check alone can't tell them
apart. It also won't start without `MODEL_TURN=first` and all three full
fingerprints.

Keep staging's `QUESTION_TIMEOUT_MINUTES` and `LOAD_TIMEOUT_MINUTES` at or
under production's `LOAD_TIMEOUT_MINUTES`: production's first load can
wait behind staging's question or load. The defaults are equal, which works
because a real load takes about 2 minutes, not 15.

**4. Both services, kept apart.** Staging's service gets a line that hides
production's key and code from it, so copy it again too.

```sh
sudo git -C /opt/showme pull
sudo cp /opt/showme/worker/scribbles-worker.service /opt/showme-production/worker/scribbles-worker-production.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl restart scribbles-worker && systemctl is-active scribbles-worker
sudo systemctl enable --now scribbles-worker-production
systemctl show -p InaccessiblePaths scribbles-worker scribbles-worker-production
sleep 10 && sudo journalctl -u scribbles-worker-production -n 20   # "started", then "version-match"
```

`is-active` should say `active`. The `InaccessiblePaths` lines should name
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

## Settings

| Name | What | Default |
| --- | --- | --- |
| `BACKEND_URL` | The backend's address (https only) | (needed) |
| `WORKER_KEY_FILE` | A file holding only the worker's key | (needed) |
| `WORKER_NAME` | A name for this worker, for its claims | `vm` |
| `OLLAMA_URL` | Where Ollama is | `http://127.0.0.1:11434` |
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
