#!/usr/bin/env bash
set -euo pipefail

: "${CAPTURE_URL:?Set CAPTURE_URL to the exact preview URL}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR for screenshots outside the source tree}"
: "${RUNTIME_DIR:?RUNTIME_DIR must point to the worker runtime}"

run_timed() {
  /usr/bin/time -p "$@"
}

run_timed mkdir -p "$CAPTURE_DIR"
# The runtime capture helper opens this exact URL in Chromium, waits for the
# canvas to render, captures desktop/mobile PNGs, and closes its browser.
CAPTURE_READY_SELECTOR=canvas CAPTURE_STRICT=1 run_timed node \
  "$RUNTIME_DIR/scripts/default-capture.mjs"
