#!/bin/bash
# Offline provider build from the sealed global-access release. Does not
# modify the baseline, the main Casdoor checkout, UI files or a running DB.
set -euo pipefail
umask 077
if [ "$#" != 3 ]; then
    echo "usage: bash replay.sh SEALED_RELEASE SDK_ROOT NEW_DIRECTORY" >&2
    exit 2
fi
here=$(cd "$(dirname "$0")" && pwd)
base=$(cd "$1" && pwd)
sdk=$(cd "$2" && pwd)
mkdir "$3"
out=$(cd "$3" && pwd)
cd "$out"
export PATH="$sdk/go/bin:/opt/homebrew/bin:/usr/bin:/bin"
check_sha() {
    test "$(shasum -a 256 "$1" | cut -c1-64)" = "$2" || { echo "Digest mismatch for $1" >&2; exit 1; }
}
prior=c8f3c03a33d5650ae68c411920308575aba74ca14bfe67f2c3ceff8a948e9781
candidate=464ca49013068766035dff7664f6a855f0097bf08dc6db61ba7c52e102f26dc9
check_sha "$base/casdoor" "$prior"
mkdir home tmp gopath
cp -cR "$base/source" source
if [ -n "${IDC_GO_CACHE:-}" ]; then cp -cR "$IDC_GO_CACHE" cross; else mkdir cross; fi
offline() {
    env -i PATH="$PATH" HOME="$out/home" TMPDIR="$out/tmp" GOCACHE="$out/cross" GOTELEMETRY=off GOTOOLCHAIN=local GOSUMDB=off GOPROXY=off GOWORK=off GOMODCACHE="$sdk/gopath/pkg/mod" GOPATH="$out/gopath" CGO_ENABLED=0 "$@"
}
compile() {
    offline GOOS=linux GOARCH=amd64 go build -mod=readonly -buildvcs=false -trimpath -p 4 -ldflags='-s -w' -o "$out/$1" .
}
cd source
compile prior
check_sha "$out/prior" "$prior"
patch -p1 -F 0 <"$here/provider.patch"
offline go test -count=1 -mod=readonly -buildvcs=false -trimpath -p 4 ./controllers ./object -run 'Test(ApplicationAccess|IDCCenterAdmin|TenantManagement|IDCWechat|IDCWorkbench|IDCEmail|IDCPerson|IdentityWrite)'
compile casdoor
cd "$out"
check_sha casdoor "$candidate"
shasum -a 256 casdoor >casdoor.sha256
cat casdoor.sha256
