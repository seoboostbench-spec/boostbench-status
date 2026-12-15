#!/usr/bin/env bash
# Looks every 5 minutes, for up to $MINUTES. Stops early, and asks for more machines to look
# (look=yes), when something failed or when an alarm is open and may be over.
set -u
MINUTES="${MINUTES:-115}"; EVERY="${EVERY:-300}"
end=$(( $(date +%s) + MINUTES * 60 ))
alarm_open() { [ "$(gh issue list --state open --label down --json number --jq length 2>/dev/null || echo 0)" != "0" ]; }

# An alarm is already open: the last look was moments ago, so wait a little first.
if alarm_open; then echo "An alarm is open. Looking again in a moment."; sleep "${OPEN_WAIT:-180}"; fi
while :; do
  started=$(date +%s)
  echo "--- $(date -u '+%H:%M:%S UTC')"
  bash check.sh "$1"
  if jq -e '.online and any(.results[]; .ok | not)' "$1" >/dev/null; then echo "look=yes" >> "$GITHUB_OUTPUT"; echo "Something failed: asking other machines."; exit 0; fi
  if jq -e '.online' "$1" >/dev/null && alarm_open; then echo "look=yes" >> "$GITHUB_OUTPUT"; echo "Answers here while an alarm is open: asking other machines."; exit 0; fi
  next=$(( started + EVERY )); [ "$next" -ge "$end" ] && break
  pause=$(( next - $(date +%s) )); [ "$pause" -gt 0 ] && sleep "$pause"
done
echo "All good for the whole run."
