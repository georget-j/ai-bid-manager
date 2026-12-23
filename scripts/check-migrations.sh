#!/usr/bin/env bash
# Stops a pull request whose migrations Supabase would refuse, or skip, on merge.
# Usage: scripts/check-migrations.sh <base ref, such as origin/main>
set -euo pipefail

base=$1
dir=supabase/migrations
failed=0
fail() { echo "::error::$1"; failed=1; }

# main's file names didn't match the live database until this script was added.
if ! git cat-file -e "$base:scripts/check-migrations.sh" 2>/dev/null; then
  echo "The base has no migration check yet. Nothing to compare."
  exit 0
fi

newest=$(git ls-tree --name-only "$base" "$dir/" | sed 's|.*/||; s|_.*||' | LC_ALL=C sort | tail -1)

while IFS=$'\t' read -r status path; do
  [ -n "$status" ] || continue
  name=${path##*/}
  if [ "$status" != A ]; then
    fail "$name is already on main, so it has been run. Leave it as it was and add a new migration."
  elif ! [[ $name =~ ^[0-9]{14}_[a-z0-9_]+\.sql$ ]]; then
    fail "$name must be named YYYYMMDDHHMMSS_what_it_does.sql."
  elif ! [[ ${name%%_*} > $newest ]]; then
    fail "$name must sort after $newest, the newest migration on main. Give it a later time."
  fi
done < <(git diff --no-renames --name-status "$base...HEAD" -- "$dir")

repeated=$(ls "$dir" | sed 's/_.*//' | sort | uniq -d)
[ -z "$repeated" ] || fail "Two migrations share the number $repeated."

exit $failed
