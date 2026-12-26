#!/bin/bash
# Offline tenant-06 build. Supply a sealed tenant directory, the application
# access overlay, a Go SDK root (go/bin/go and gopath/pkg/mod) and a new output.
set -euo pipefail
umask 077
here=$(cd "$(dirname "$0")" && pwd)
base=$(cd "$1" && pwd)
access=$(cd "$2" && pwd)
sdk=$(cd "$3" && pwd)
mkdir "$4"
out=$(cd "$4" && pwd)
cd "$out"
export PATH="$sdk/go/bin:/opt/homebrew/bin:/usr/bin:/bin"
check_sha() {
    test "$(shasum -a 256 "$1" | cut -c1-64)" = "$2" || { echo "Unexpected baseline $1" >&2; exit 1; }
}
check_sha "$base/source.sha256" f9d8a369f3f16e79551121d95140db1209ab4b8c018b12c87b08c0c9b2b35e38
check_sha "$base/ui.sha256" 4d3d914902dbee93b157e698df4d1bcc28d984bd705a4777343e45d83e5bc49e
mkdir -p home tmp gopath web/{build-home,tmp}
cp -cR "$base/source" source
cp -cR "$base"/web/{src,public,tests} web/
cp "$base"/web/{compile.sh,components.json,index.html,mv.js,package.json,postcss.config.js,tailwind.config.js,tsconfig.json,vite.config.ts,tsconfig.people.json,vitest.people.mts} web/
ln -s "$(cd "$base/web/node_modules" && pwd -P)" web/node_modules
(cd web/src && shasum -a 256 --quiet -c "$base/ui.sha256")
if [ -n "${IDC_GO_CACHE:-}" ]; then cp -cR "$IDC_GO_CACHE" cross; else mkdir cross; fi
go_offline() {
    env -i PATH="$PATH" HOME="$out/home" TMPDIR="$out/tmp" GOCACHE="$out/cross" GOTELEMETRY=off GOTOOLCHAIN=local GOSUMDB=off GOPROXY=off GOWORK=off GOMODCACHE="$sdk/gopath/pkg/mod" GOPATH="$out/gopath" CGO_ENABLED=0 "$@"
}
compile_provider() {
    go_offline GOOS=linux GOARCH=amd64 go build -mod=readonly -buildvcs=false -trimpath -p 4 -ldflags='-s -w' -o "$out/$1" .
}
(
    cd source
    shasum -a 256 --quiet -c "$base/source.sha256"
    shasum -a 256 -c "$access/baseline.sha256"
    cp "$access"/casdoor/controllers/*.go controllers/
    cp "$access"/casdoor/object/*.go "$access/apps.json" object/
    patch -p1 <"$access/casdoor.patch"
    compile_provider casdoor-base
    check_sha "$out/casdoor-base" b92e57695bd2f72e666afe9bb2d9f89440c313b4617d4eec62c1fd3bdcf6a3ba
    patch -p1 <"$here/provider.patch"
    test -f controllers/idc_managed_writes.go
    test -f controllers/idc_managed_writes_test.go
    go_offline go test -count=1 -mod=readonly -buildvcs=false -trimpath -p 4 ./controllers ./object -run 'Test(ApplicationAccess|IDCCenterAdmin|TenantManagement|IDCWechat|IDCWorkbench|IDCEmail|IDCPerson|IdentityWrite)'
    compile_provider casdoor-native-base
    check_sha "$out/casdoor-native-base" c8f3c03a33d5650ae68c411920308575aba74ca14bfe67f2c3ceff8a948e9781
    patch -p1 -F 0 <"$here/go-admin-auth/provider.patch"
    go_offline go test -count=1 -mod=readonly -buildvcs=false -trimpath -p 4 ./controllers ./object -run 'Test(ApplicationAccess|IDCCenterAdmin|TenantManagement|IDCWechat|IDCWorkbench|IDCEmail|IDCPerson|IdentityWrite)'
    compile_provider casdoor
    check_sha "$out/casdoor" 464ca49013068766035dff7664f6a855f0097bf08dc6db61ba7c52e102f26dc9
)
python3 -IB "$here/overlay.py" "$out/web"
python3 -IB "$here/admin-ui/overlay.py" "$out/web"
(cd web && node_modules/.bin/tsc --noEmit && bash compile.sh >../web.log)
TMPDIR="$out/tmp" node "$here/smoke.mjs" "$out"
TMPDIR="$out/tmp" node "$here/admin-ui/smoke.mjs" "$out"
python3 -IB "$here/pack.py"
shasum -a 256 casdoor >casdoor.sha256
shasum -a 256 build.tar.gz >build.tar.gz.sha256
cat casdoor.sha256 build.tar.gz.sha256
