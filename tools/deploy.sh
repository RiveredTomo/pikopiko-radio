#!/bin/sh
# 組み立てたファイルを gh-pages ブランチに載せ、GitHub Pages で公開する: npm run deploy
set -e
cd "$(dirname "$0")/.."
[ -z "$(git status --porcelain)" ] || { echo '先に変更をコミットしてください。'; exit 1; }
npm test && npm run build
index=$(mktemp -u)
GIT_INDEX_FILE=$index git --work-tree=dist add -A -f .
tree=$(GIT_INDEX_FILE=$index git write-tree)
rm -f "$index"
git fetch -q origin gh-pages 2>/dev/null && parent="-p $(git rev-parse FETCH_HEAD)" || parent=
commit=$( { printf '公開用ファイルを更新 (元: %s)\n\n' "$(git rev-parse --short HEAD)"; git log -1 --format='%(trailers)'; } | git commit-tree $parent "$tree")
git push origin "$commit:refs/heads/gh-pages"
