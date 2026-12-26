#!/bin/bash
# Rebuild the existing native console on a separate, sealed copy. No provider or live identity requests.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd -P)
baseline=$(cd "$1" && pwd -P)
mkdir "$2"
out=$(cd "$2" && pwd -P)
cd "$out"
mkdir -p web/{tmp,build-home} tmp
cp -cR "$baseline"/{src,public,tests} web/
cp "$baseline"/{compile.sh,components.json,index.html,mv.js,package.json,postcss.config.js,tailwind.config.js,tsconfig.json,vite.config.ts,tsconfig.people.json,vitest.people.mts} web/
cp -cR "$(cd "$baseline/node_modules" && pwd -P)" web/node_modules
python3 -IB "$here/overlay.py" "$out/web"
(cd web && node_modules/.bin/tsc --noEmit >../tsc.log 2>&1 && bash compile.sh >../web.log 2>&1)
TMPDIR="$out/tmp" node "$here/smoke.mjs" "$out" >admin-test.log 2>&1
TMPDIR="$out/tmp" node "$here/../smoke.mjs" "$out" >existing-test.log 2>&1
python3 -IB "$here/../pack.py"
shasum -a 256 build.tar.gz >build.tar.gz.sha256
cat build.tar.gz.sha256
