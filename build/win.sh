#!/usr/bin/env bash
set -euo pipefail
export PATH="$PWD/tools/go/bin:$PATH"
mkdir -p release
bash build/signing.sh
cp version.json src/windows/version.json
cp src/google-clients.json src/windows/clients.json
(cd src/windows && GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -buildvcs=false -ldflags="-H windowsgui -s -w" -o ../../release/Rollo-Windows-x64.exe .)
file release/*.exe
