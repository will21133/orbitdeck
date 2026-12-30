#!/usr/bin/env bash
# Puts the pictures on a branch of their own, always as a single commit, so that the repository does not grow.
# The branch is replaced, therefore it must be one that holds nothing else.
set -euo pipefail
no() { echo "::error::$1"; exit 1; }
case "$CARD_BRANCH" in ''|-*|*[!A-Za-z0-9._/-]*|*..*) no "“$CARD_BRANCH” is no name for this branch.";; esac
case "$CARD_BRANCH" in main|master|HEAD|"${CARD_MAIN:-main}") no "The pictures need a branch of their own, not $CARD_BRANCH.";; esac
cd "$CARD_OUT"
[ -s orbitdeck.webp ] && [ -s orbitdeck.png ] || no "There is no picture."
rm -rf .git
git init -q
if [ -n "${CARD_TOKEN:-}" ]; then
  key=$(printf 'x-access-token:%s' "$CARD_TOKEN" | base64 | tr -d '\n')
  echo "::add-mask::$key"
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="http.extraheader" GIT_CONFIG_VALUE_0="AUTHORIZATION: basic $key"
fi
there=$(git ls-remote "$CARD_REMOTE" "refs/heads/$CARD_BRANCH" | cut -f1)
if [ -n "$there" ]; then
  git fetch -q --depth 1 "$CARD_REMOTE" "$there"
  if git ls-tree -r --name-only "$there" | grep -qvxE 'orbitdeck\.(webp|png)'; then no "The branch $CARD_BRANCH holds other files. Nothing was changed. Choose another name with “branch”."; fi
fi
git checkout -q --orphan card
git add orbitdeck.webp orbitdeck.png
git -c user.name='github-actions[bot]' -c user.email='41898282+github-actions[bot]@users.noreply.github.com' commit -q -m "Star system of $(date -u +%Y-%m-%d)"
# Only over what was looked at just now
git push -q --force-with-lease="refs/heads/$CARD_BRANCH:$there" "$CARD_REMOTE" "HEAD:refs/heads/$CARD_BRANCH"
echo "The pictures are on the branch $CARD_BRANCH."
