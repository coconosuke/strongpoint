#!/bin/bash
# GitHub Pages（公開リポジトリの main の直下）へ出す。作業の木（wip などの worktree）の一番上で:
#   PAGES_URL=https://coconosuke.github.io/strongpoint/ PAGES_DIR=<空いた作業用の場所> bash tools/deploy_pages.sh "0.1.x"
# main を別の worktree に出し、ビルドしたアプリ版（tools/stage_repo.mjs）を写して push する。終わったら worktree を消す
set -e
ROOT="$(pwd)"; MSG="${1:-update}"
D="${PAGES_DIR:-$(mktemp -d)/pages}"
git -C "$ROOT" worktree remove --force "$D" 2>/dev/null || true
rm -rf "$D"
git -C "$ROOT" fetch -q origin main
git -C "$ROOT" worktree add -q --detach "$D" origin/main
node "$ROOT/tools/build.mjs" > /dev/null
node "$ROOT/tools/stage_repo.mjs" "$D" > /dev/null
cd "$D"
git add -A
git -c user.name="Claude" -c user.email="noreply@anthropic.com" commit -q -m "$MSG

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -q origin HEAD:main
git log --oneline -1 | cut -c1-80
ls -la "$D" | tail -n +2
cd "$ROOT"
git worktree remove --force "$D"
