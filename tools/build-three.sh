#!/bin/sh
# vendor/three/three-viewer.min.js を作り直す（ネットにつながる作業用の端末で1回だけ）。
# three と esbuild は一時フォルダに入れる。リポには node_modules を入れない。
set -e
THREE_VERSION=0.187.0
HERE=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
cd "$TMP"
npm init -y >/dev/null
npm i three@$THREE_VERSION esbuild@0.25 --no-audit --no-fund >/dev/null
cp "$HERE/tools/three-entry.mjs" ./entry.mjs
npx esbuild entry.mjs --bundle --format=esm --minify --legal-comments=none --target=es2020 \
  --banner:js="/* three.js r$THREE_VERSION (MIT, https://github.com/mrdoob/three.js) — COCOMI3D設計ノート用に必要な分だけまとめたもの。元: tools/three-entry.mjs */" \
  --outfile="$HERE/vendor/three/three-viewer.min.js"
cp node_modules/three/LICENSE "$HERE/vendor/three/LICENSE"
rm -rf "$TMP"
echo "done: vendor/three/three-viewer.min.js"
