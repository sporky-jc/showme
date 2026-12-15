#!/usr/bin/env bash
# Checks the sense words file the weekly job's first job made, before the
# second job (the one with the push token) commits it. Used by
# sense-words.yml. The first job runs packages, so nothing it hands over is
# trusted: the file may hold only what scripts/senseWordJob.ts (addedFile)
# writes.
#
#   $1  the new file (client/src/senseWordsAdded.ts, from the artifact)
#   $2  staging's file, from the second job's own checkout
#
# The comment and import at its top must be exactly staging's. After them,
# every line must be one of the file's fixed lines, a sense, a list, or one
# lowercase word in quotes. Prints one line and exits 1 if not.
set -u
new="$1"
old="$2"
marker='export const ADDED_SENSE_WORDS: Record<'

fail() {
  echo "The sense words file isn't in the shape the job writes: $1"
  exit 1
}

{ [ -f "$new" ] && [ ! -L "$new" ]; } || fail "not a plain file"
[ "$(wc -c < "$new")" -le 200000 ] || fail "too big"
[ "$(grep -cxF "$marker" "$new")" = 1 ] || fail "the list doesn't start once"
# Byte for byte (a shell comparison would drop a NUL byte)
cmp -s <(sed "/^${marker}\$/,\$d" "$new") <(sed "/^${marker}\$/,\$d" "$old") || fail "the top isn't staging's"

allowed='export const ADDED_SENSE_WORDS: Record<|  SenseKey,|  \{ exact: readonly string\[\]; words: readonly string\[\]; describing: readonly string\[\] \}|> = \{|\};'
allowed+='|  (see|hear|feel|smell|taste): \{|  \},|  (see|hear|feel|smell|taste): \{ exact: \[\], words: \[\], describing: \[\] \},'
allowed+='|    (exact|words|describing): \[\],|    (exact|words|describing): \[|    \],'
allowed+='|      "[a-z]+",'
if sed -n "/^${marker}\$/,\$p" "$new" | LC_ALL=C grep -qvxE "$allowed"; then
  fail "a line that isn't a sense, a list or a lowercase word"
fi
echo "The sense words file is in the shape the job writes."
