#!/bin/sh
# Makes the copy of this repository that may be shown to everybody. Yours stays as it is.
#   sh scripts/public-copy.sh <new folder> [address to show on the commits]
# Same commits, dates and words. Left out of every one of them:
#   - Satoshi, and Clash Display from the first days. Their licence does not let us pass the files on (npm run fonts fetches what we use)
#   - JOEL.md and ENTRY.md, which are notes to ourselves
# Every commit gets a new number, because what is in it changed. It pushes nothing.
set -eu
to=${1:?"Which new folder?"} mail=${2:-}
from=$(cd "$(dirname "$0")/.." && pwd)
[ ! -e "$to" ] || { echo "$to is already there. Pick a new one."; exit 1; }
[ -z "$(git -C "$from" status --porcelain)" ] || { echo "Commit your changes first, or they will be missing."; exit 1; }

git clone -q --no-local "$from" "$to"
cd "$to"
git remote remove origin
export FILTER_BRANCH_SQUELCH_WARNING=1 PUBLIC_MAIL="$mail"
git filter-branch -f \
  --env-filter 'if [ -n "$PUBLIC_MAIL" ]; then export GIT_AUTHOR_EMAIL="$PUBLIC_MAIL" GIT_COMMITTER_EMAIL="$PUBLIC_MAIL"; fi' \
  --index-filter 'git rm -q --cached --ignore-unmatch "public/fonts/ClashDisplay-*" "public/fonts/Satoshi-*" JOEL.md ENTRY.md' \
  -- --all >/dev/null
git for-each-ref --format='%(refname)' refs/original | while read -r ref; do git update-ref -d "$ref"; done
git reflog expire --expire=now --all
git gc -q --prune=now

left=$(git rev-list --objects --all | grep -E 'public/fonts/(ClashDisplay|Satoshi)|JOEL\.md|ENTRY\.md' || true)
[ -z "$left" ] || { echo "Something is still in there:"; echo "$left"; exit 1; }
echo "Ready in $to: $(git rev-list --count HEAD) commits, $(git log --reverse --format=%ad --date=short | head -1) to $(git log -1 --format=%ad --date=short)."
echo "Addresses that will show: $(git log --format='%ae%n%ce' | sort -u | tr '\n' ' ')"
