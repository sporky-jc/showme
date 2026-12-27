#!/usr/bin/env bash
# Prints the AI reviewer's .env lines, for the deploy workflows to add to
# backend/.env. Reads (from GitHub secrets and variables, passed in by the
# workflow):
#
#   CLOUDFLARE_ACCOUNT_ID   secret: the Cloudflare account's id
#   CLOUDFLARE_AI_TOKEN     secret: an API token with only "Workers AI" access
#   CLOUDFLARE_SENSE_ACCOUNT_ID, CLOUDFLARE_SENSE_AI_TOKEN
#                           secrets, optional: a second Cloudflare account for
#                           the sense tagger alone (backend/tagger/settings.ts),
#                           so it never uses Scribbles' free Neurons; both or
#                           neither
#   CLOUDFLARE_TEST_ACCOUNT_ID, CLOUDFLARE_TEST_AI_TOKEN
#                           secrets, optional, staging only: the line test's
#                           big-helper asks (backend/reviewer/hosted.ts,
#                           lineTestAccount); both or neither
#   GROQ_API_KEY            secret, optional: only used with REVIEWER_USE_GROQ
#   REVIEWER_MODE           variable: "off" (the default), "suggest" or "decide"
#                           (decide decides nothing until the owner also
#                           turns on "Scribbles decides": tasks/decide-mode-plan.md)
#   OWNER_EMAIL             secret: the email of the site's owner, who sees
#                           the Owner settings on the Teacher page (turning
#                           the sense tagger on and off); nobody when unset
#   TAGGER_NEURONS_PER_DAY  set by each deploy workflow: the sense tagger's
#                           daily Neuron budget on that backend (staging's;
#                           production's is 0: sense stays off there); 4,000
#                           when unset
#   FEATURES                set by each deploy workflow: the features being
#                           tried out that are on for that backend
#                           (backend/config/features.ts), names with commas
#                           between them; none when unset or empty
#   REVIEWER_USE_GROQ       variable, optional: "yes" to add Groq (13+ only)
#   CLOUDFLARE_REVIEW_MODEL variable, optional: another Workers AI model to
#                           review with (e.g. @cf/meta/llama-3.1-8b-instruct-fast)
#   WORKER_KEY              secret, optional: the key Scribbles' worker on the
#                           VM sends (backend/middlewares/workerKey.ts); one per
#                           backend, so a staging key never works on production.
#                           At least 32 letters, digits, _ or - (e.g. openssl
#                           rand -hex 32). Unset: the worker's routes let nobody in
#   HOSTED_PER_DAY          variable, optional: the review line's share of
#                           the hosted model's free allowance over 24 hours,
#                           1 to 1000 (backend/reviewer/hosted.ts); 100 when
#                           unset. 3 in 10 of it is kept for worries
#   HOSTED_PER_KID          variable, optional: how many of those one child's
#                           sentences may use over 24 hours, 1 to 100; 5 when
#                           unset
#   SUGGESTIONS_FROM        variable, optional: which suggestions the Teacher
#                           page's cards show by default, "old" (the old
#                           reviewer's, the default) or "line" (the review
#                           line's); a teacher can switch it on the page
#   TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY
#                           secrets: the two keys of this site's Cloudflare
#                           Turnstile widget, for the sign-up step's "are you
#                           a person" check (backend/controllers/turnstile.ts).
#                           Each site has its own widget. Needed where
#                           FEATURES holds classCodes; both or neither
#   BACKUP_BUCKET           variable, optional: the private Google Cloud
#                           Storage bucket for the nightly copies of the
#                           database (backend/backup/nightly.ts), one per site
#                           (docs/backups.md). Unset: no copies are saved
#
# Any of them missing just leaves the reviewer off or without that provider;
# a deploy doesn't fail for it. A value in the wrong shape is left out with a
# warning: every value goes in a double-quoted .env line, so nothing with a
# quote, $, space or line break is ever written. Values are never printed to
# the log.
#
# One thing does fail a deploy: family sign-up on (classCodes in FEATURES)
# without both Turnstile keys in the right shape. The check has no "off", so
# a missing or mistyped key would shut sign-up; better that the deploy says
# so than that a parent finds out.
set -euo pipefail

line() { echo "$1=\"$2\""; }

mode="${REVIEWER_MODE:-off}"
# "decide" needs the review line's worker (WORKER_KEY) and the hosted model
# (the Cloudflare keys): without the hosted model a writing tie would fall
# back to a send-back that Scribbles applies by himself. Missing either, it
# falls back to "suggest", with a warning.
if [[ "$mode" == "decide" ]] && ! { [[ "${CLOUDFLARE_ACCOUNT_ID:-}" =~ ^[0-9a-f]{32}$ ]] && [[ "${CLOUDFLARE_AI_TOKEN:-}" =~ ^[A-Za-z0-9_-]{20,200}$ ]] && [[ "${WORKER_KEY:-}" =~ ^[A-Za-z0-9_-]{32,200}$ ]]; }; then
  echo "::warning::REVIEWER_MODE decide needs WORKER_KEY and the Cloudflare keys; the reviewer only suggests" >&2
  mode=suggest
fi
if [[ "$mode" =~ ^(off|suggest|decide)$ ]]; then
  line REVIEWER_MODE "$mode"
else
  echo "::warning::REVIEWER_MODE must be off, suggest or decide; the reviewer stays off" >&2
  line REVIEWER_MODE off
fi

if [ -n "${OWNER_EMAIL:-}" ]; then
  if [[ "$OWNER_EMAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
    line OWNER_EMAIL "$OWNER_EMAIL"
  else
    echo "::warning::OWNER_EMAIL doesn't look like an email; nobody sees the Owner settings" >&2
  fi
fi
if [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || [ -n "${CLOUDFLARE_AI_TOKEN:-}" ]; then
  if [[ "${CLOUDFLARE_ACCOUNT_ID:-}" =~ ^[0-9a-f]{32}$ ]] && [[ "${CLOUDFLARE_AI_TOKEN:-}" =~ ^[A-Za-z0-9_-]{20,200}$ ]]; then
    line CLOUDFLARE_ACCOUNT_ID "$CLOUDFLARE_ACCOUNT_ID"
    line CLOUDFLARE_AI_TOKEN "$CLOUDFLARE_AI_TOKEN"
  else
    echo "::warning::CLOUDFLARE_ACCOUNT_ID (32 letters 0-9 a-f) or CLOUDFLARE_AI_TOKEN isn't in the expected shape; Cloudflare is left out" >&2
  fi
fi

if [ -n "${CLOUDFLARE_SENSE_ACCOUNT_ID:-}" ] || [ -n "${CLOUDFLARE_SENSE_AI_TOKEN:-}" ]; then
  if [[ "${CLOUDFLARE_SENSE_ACCOUNT_ID:-}" =~ ^[0-9a-f]{32}$ ]] && [[ "${CLOUDFLARE_SENSE_AI_TOKEN:-}" =~ ^[A-Za-z0-9_-]{20,200}$ ]]; then
    line CLOUDFLARE_SENSE_ACCOUNT_ID "$CLOUDFLARE_SENSE_ACCOUNT_ID"
    line CLOUDFLARE_SENSE_AI_TOKEN "$CLOUDFLARE_SENSE_AI_TOKEN"
  else
    echo "::warning::CLOUDFLARE_SENSE_ACCOUNT_ID (32 letters 0-9 a-f) or CLOUDFLARE_SENSE_AI_TOKEN isn't in the expected shape; the sense tagger uses the main account" >&2
  fi
fi

# The line test's big-helper account, staging only (production's deploy
# never passes it: tasks/line-test-account-plan.md)
if [ -n "${CLOUDFLARE_TEST_ACCOUNT_ID:-}" ] || [ -n "${CLOUDFLARE_TEST_AI_TOKEN:-}" ]; then
  if [[ "${CLOUDFLARE_TEST_ACCOUNT_ID:-}" =~ ^[0-9a-f]{32}$ ]] && [[ "${CLOUDFLARE_TEST_AI_TOKEN:-}" =~ ^[A-Za-z0-9_-]{20,200}$ ]]; then
    line CLOUDFLARE_TEST_ACCOUNT_ID "$CLOUDFLARE_TEST_ACCOUNT_ID"
    line CLOUDFLARE_TEST_AI_TOKEN "$CLOUDFLARE_TEST_AI_TOKEN"
  else
    echo "::warning::CLOUDFLARE_TEST_ACCOUNT_ID (32 letters 0-9 a-f) or CLOUDFLARE_TEST_AI_TOKEN isn't in the expected shape; the line test asks nothing of the big helper" >&2
  fi
fi

if [ -n "${TAGGER_NEURONS_PER_DAY:-}" ]; then
  if [[ "$TAGGER_NEURONS_PER_DAY" =~ ^[0-9]{1,6}$ ]]; then
    line TAGGER_NEURONS_PER_DAY "$TAGGER_NEURONS_PER_DAY"
  else
    echo "::warning::TAGGER_NEURONS_PER_DAY must be a whole number; the tagger's budget is 4,000" >&2
  fi
fi

if [ -n "${FEATURES:-}" ]; then
  if [[ "$FEATURES" =~ ^[A-Za-z]+(,[A-Za-z]+)*$ ]]; then
    line FEATURES "$FEATURES"
  else
    echo "::warning::FEATURES must be names with commas between them (letters only); every feature stays off" >&2
  fi
fi

if [ -n "${CLOUDFLARE_REVIEW_MODEL:-}" ]; then
  if [[ "$CLOUDFLARE_REVIEW_MODEL" =~ ^@cf/[a-z0-9._-]+/[a-z0-9._-]+$ ]]; then
    line CLOUDFLARE_REVIEW_MODEL "$CLOUDFLARE_REVIEW_MODEL"
  else
    echo "::warning::CLOUDFLARE_REVIEW_MODEL must look like @cf/meta/llama-3.1-8b-instruct-fast; the default model is used" >&2
  fi
fi

if [ "${REVIEWER_USE_GROQ:-}" = "yes" ]; then
  if [[ "${GROQ_API_KEY:-}" =~ ^gsk_[A-Za-z0-9]{20,200}$ ]]; then
    line REVIEWER_USE_GROQ yes
    line GROQ_API_KEY "$GROQ_API_KEY"
  else
    echo "::warning::REVIEWER_USE_GROQ is yes but GROQ_API_KEY is missing or not in the expected shape (gsk_...); Groq is left out" >&2
  fi
fi

if [ -n "${WORKER_KEY:-}" ]; then
  if [[ "$WORKER_KEY" =~ ^[A-Za-z0-9_-]{32,200}$ ]]; then
    line WORKER_KEY "$WORKER_KEY"
  else
    echo "::warning::WORKER_KEY must be 32 to 200 letters, digits, _ or - (e.g. openssl rand -hex 32); the worker's routes let nobody in" >&2
  fi
fi

for name in HOSTED_PER_DAY HOSTED_PER_KID; do
  if [ -n "${!name:-}" ]; then
    if [[ "${!name}" =~ ^[0-9]{1,4}$ ]]; then
      line "$name" "${!name}"
    else
      echo "::warning::$name must be a whole number; the default is used" >&2
    fi
  fi
done

if [ -n "${SUGGESTIONS_FROM:-}" ]; then
  if [[ "$SUGGESTIONS_FROM" =~ ^(old|line)$ ]]; then
    line SUGGESTIONS_FROM "$SUGGESTIONS_FROM"
  else
    echo "::warning::SUGGESTIONS_FROM must be old or line; the old reviewer's suggestions are shown" >&2
  fi
fi

if [ -n "${BACKUP_BUCKET:-}" ]; then
  if [[ "$BACKUP_BUCKET" =~ ^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$ ]]; then
    line BACKUP_BUCKET "$BACKUP_BUCKET"
  else
    echo "::warning::BACKUP_BUCKET must be a bucket's name only (small letters, digits, - or _; no gs://); no nightly copies are saved" >&2
  fi
fi

# The sign-up step's bot check. A real key starts 0x; Cloudflare's published
# test keys (1x, 2x, 3x: always pass, always fail) are refused, so a deployed
# site can never run on them.
# The secret key is the longer of the two: a pair the wrong way round is
# refused, or the server would hand the secret key to every page.
turnstile_key='^0x[0-9A-Za-z_-]{16,100}$'
turnstile_wrong=""
[[ "${TURNSTILE_SITE_KEY:-}" =~ $turnstile_key ]] || turnstile_wrong="the site key is missing or not in that shape"
[[ "${TURNSTILE_SECRET_KEY:-}" =~ $turnstile_key ]] || turnstile_wrong="${turnstile_wrong:+$turnstile_wrong, and }the secret key is missing or not in that shape"
if [ -z "$turnstile_wrong" ] && [ "${#TURNSTILE_SITE_KEY}" -ge "${#TURNSTILE_SECRET_KEY}" ]; then
  turnstile_wrong="the two look swapped (the secret key is the longer one)"
fi
if [ -z "$turnstile_wrong" ]; then
  line TURNSTILE_SITE_KEY "$TURNSTILE_SITE_KEY"
  line TURNSTILE_SECRET_KEY "$TURNSTILE_SECRET_KEY"
elif [[ ",${FEATURES:-}," == *",classCodes,"* ]]; then
  echo "::error::Family sign-up is on, so this site needs its two Turnstile keys (each starting 0x; Cloudflare's test keys don't count): $turnstile_wrong" >&2
  exit 1
elif [ -n "${TURNSTILE_SITE_KEY:-}" ] || [ -n "${TURNSTILE_SECRET_KEY:-}" ]; then
  echo "::warning::The Turnstile site key or secret key is missing or not in the expected shape (0x...); both are left out" >&2
fi
