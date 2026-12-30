#!/usr/bin/env bash
# Starts a built executable against a small sample folder and checks that it serves the app.
# Usage: scripts/smoke-test.sh release/plat-<os>-<arch>[.exe]
set -euo pipefail

bin="$1"
work="$(mktemp -d)"
mkdir -p "$work/home" "$work/sample/Docs"
echo "# Hello" > "$work/sample/Docs/readme.md"
port=5390
# Git Bash on Windows: give the executable Windows paths.
native() { if command -v cygpath > /dev/null; then cygpath -w "$1"; else echo "$1"; fi; }

"$bin" --version
PLAT_HOME="$(native "$work/home")" "$bin" "$(native "$work/sample")" --no-open --port "$port" > "$work/log.txt" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT

base="http://127.0.0.1:$port"
for _ in $(seq 1 30); do
  curl -fs -o /dev/null "$base/" && break
  sleep 1
done
cat "$work/log.txt"

check() {
  local code
  code=$(curl -s --compressed -o /dev/null -w '%{http_code}' "$base$1")
  echo "$1 -> $code"
  [ "$code" = "200" ]
}
check "/"
check "/api/maps"
check "/api/maps/sample/scan"
check "/api/maps/sample/text?path=Docs/readme.md"
echo "Smoke test passed."
