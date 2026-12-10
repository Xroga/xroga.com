#!/bin/bash
# Runs one task file three times in the login-session Chromium, once per effort mode (none, adaptive, high), and prints start and end times.
# Usage: bash effort-compare.sh <task file> <log prefix> [max minutes per run]
cd "$(dirname "$0")"
TASK="$1"; PREFIX="$2"; MAX="${3:-8}"
node open-panel.mjs > /dev/null 2>&1
for mode in none adaptive high; do
  node effort-mode.mjs "$mode"
  start=$(date -u +%H:%M:%S)
  NEWCHAT=1 timeout $((MAX * 60 + 60)) node driver-realpanel.mjs ogebkgkppocnjeojdbkiokcpeaenonop "$TASK" "$PREFIX-$mode.log" "$MAX" > /dev/null 2>&1
  end=$(date -u +%H:%M:%S)
  echo "RUN $mode $start $end"
  node stop-run.mjs
  sleep 6
done
echo ALLDONE
