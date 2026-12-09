#!/usr/bin/env bash
# Prints "quiet" on weekdays from 8:30am to 5:30pm Pacific time, else "open".
# No QA Wolf pull request run starts in quiet hours (CLAUDE.md); the pull
# request preview workflow asks this just before it tells QA Wolf.
# 8:30am is quiet, 5:30pm is open. America/Los_Angeles knows summer time.
# NOW (seconds since 1970) is only for the tests (backend/tests/quietHours.test.ts).
set -euo pipefail
now=${NOW:-$(date +%s)}
# Without the zone's file, date would quietly use UTC: stop instead
case "$(TZ=America/Los_Angeles date -d "@$now" +%Z)" in
  PST | PDT) ;;
  *) echo "quiet-hours.sh: no Pacific time on this machine" >&2; exit 1 ;;
esac
day=$(TZ=America/Los_Angeles date -d "@$now" +%u) # 1 = Monday ... 7 = Sunday
time=$(TZ=America/Los_Angeles date -d "@$now" +%H%M)
# Compared as text ("0830"), never as numbers: bash reads 0830 as bad octal
if [ "$day" -le 5 ] && [[ ! "$time" < "0830" ]] && [[ "$time" < "1730" ]]; then
  echo quiet
else
  echo open
fi
