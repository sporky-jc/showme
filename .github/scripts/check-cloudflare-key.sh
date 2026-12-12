#!/usr/bin/env bash
# Checks one Cloudflare key pair with one tiny Workers AI call (the reviewer's
# model, 1 token out: well under 1 Neuron). Used by check-cloudflare-keys.yml.
#
#   CF_ACCOUNT_ID, CF_AI_TOKEN  the pair, from the step's own env
#   $1                          its name, for the line printed
#
# Prints one line, never the ID, the token or the answer:
#   <name>: works | works (out of Neurons today) | not set
#         | not in the right shape | fails (HTTP <n>, error <codes>)
# Exits 0 on the two "works", 1 otherwise.
set -u
name="$1"
id="${CF_ACCOUNT_ID:-}"
token="${CF_AI_TOKEN:-}"
model="@cf/meta/llama-3.3-70b-instruct-fp8-fast"

if [ -z "$id" ] || [ -z "$token" ]; then
  echo "$name: not set"
  exit 1
fi
# The shapes reviewer-env.sh checks. They also keep both from breaking out of
# the config text or the URL below.
if ! [[ "$id" =~ ^[0-9a-f]{32}$ ]] || ! [[ "$token" =~ ^[A-Za-z0-9_-]{20,200}$ ]]; then
  echo "$name: not in the right shape"
  exit 1
fi

body="$(mktemp)"
trap 'rm -f "$body"' EXIT
# The URL and the token go in through stdin, never the command line. No retry.
status="$(curl --silent --max-time 60 --output "$body" --write-out '%{http_code}' --config - <<EOF
url = "https://api.cloudflare.com/client/v4/accounts/$id/ai/run/$model"
request = "POST"
header = "Authorization: Bearer $token"
header = "Content-Type: application/json"
data = "{\"messages\":[{\"role\":\"user\",\"content\":\"Say OK.\"}],\"max_tokens\":1}"
EOF
)"

# "<success> <codes>", read from the saved answer; "false none" if it isn't JSON
read -r success codes < <(python3 -I -c '
import json, sys
try:
    d = json.load(open(sys.argv[1]))
except Exception:
    d = None
if not isinstance(d, dict):
    print("false none"); sys.exit()
errors = d.get("errors") if isinstance(d.get("errors"), list) else []
codes = [str(e.get("code")) for e in errors if isinstance(e, dict) and isinstance(e.get("code"), int)]
print("true" if d.get("success") is True else "false", ",".join(codes) or "none")
' "$body")

if [ "$status" = "200" ] && [ "$success" = "true" ]; then
  echo "$name: works"
  exit 0
fi
# Out of the day's free Neurons (error 3036): the key itself was taken
if [[ ",$codes," == *",3036,"* ]]; then
  echo "$name: works (out of Neurons today)"
  exit 0
fi
echo "$name: fails (HTTP ${status:-000}, error $codes)"
exit 1
