#!/bin/sh
# Makes the zip that gets uploaded to the Chrome Web Store.
set -e
cd "$(dirname "$0")/.."
version=$(node -p "JSON.parse(require('fs').readFileSync('extension/manifest.json')).version")
mkdir -p dist
out="$PWD/dist/skipsenpai-$version.zip"
rm -f "$out"
cd extension
zip -qr -X "$out" . -x '.*' '*/.*'
echo "Built $out"
