set -e
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 tools/go/bin/go build -trimpath -ldflags="-H windowsgui -s -w" -o release/Rollo-Windows-x64.exe src/windows/main.go
file release/*.exe
