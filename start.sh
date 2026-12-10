#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-3000}"
OPENCODE_WEB_DIR="${OPENCODE_WEB_DIR:-${RUNNER_TEMP:-/tmp}/omgithub-web}"
OUTPUT_DIR="$PROJECT_DIR/dist"

run_timed() {
  /usr/bin/time -p "$@"
}

# This project is dependency-free static HTML, so there is nothing to install.
# Build a deployment copy inside the project, keeping the editable source in game/.
run_timed mkdir -p "$OUTPUT_DIR"
run_timed cp -a "$PROJECT_DIR/game/." "$OUTPUT_DIR/"
run_timed test -f "$OUTPUT_DIR/index.html"
run_timed mkdir -p "$OPENCODE_WEB_DIR"
run_timed python3 -c 'import json,sys; json.dump({"project":sys.argv[1],"directory":sys.argv[2]}, open(sys.argv[3], "w"))' \
  "$PROJECT_DIR" "$OUTPUT_DIR" "$OPENCODE_WEB_DIR/deployment-output.json"

# Keep the server in the foreground for the controller-owned tmux session.
run_timed python3 -m http.server "$PORT" --bind 0.0.0.0 --directory "$OUTPUT_DIR"
