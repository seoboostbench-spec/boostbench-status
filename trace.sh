#!/usr/bin/env bash
# Connection tests for the hosting company, run on the machine that just could not connect
# (they only help while the problem is happening). Does nothing when the result file has no failure.
# Never changes the alarm: it always ends well.
# Usage: bash trace.sh result.json trace.txt        (or: bash trace.sh force trace.txt)
set -u
HOST="${TRACE_HOST:-2.25.147.39}"
now() { date -u '+%Y-%m-%d %H:%M:%S UTC'; }

if [ "$1" != "force" ] && ! jq -e '.online and any(.results[]; .ok | not)' "$1" >/dev/null 2>&1; then echo "Nothing failed here: no connection tests."; exit 0; fi

{
  echo "Connection tests to $HOST, started $(now)"
  echo "From: $(curl -s --max-time 8 https://www.cloudflare.com/cdn-cgi/trace 2>/dev/null | grep -E '^(ip|colo)=' | tr '\n' ' ')"
  for port in 443 22; do
    for try in 1 2 3; do echo "$(now)  nc port $port, try $try: $(nc -vz -w 5 "$HOST" "$port" 2>&1 | tail -1)"; done
  done
  command -v mtr >/dev/null || { sudo apt-get update -qq && sudo apt-get install -y -qq mtr-tiny; } >/dev/null 2>&1
  echo; echo "$(now)  mtr -n -T -P 443 -U 30 -m 30 -r -c 100 -i 0.3"
  # -U 30: cloud networks hide their own steps of the route; without it mtr gives up after a few.
  sudo -n timeout 120 mtr -n -T -P 443 -U 30 -m 30 -r -c 100 -i 0.3 "$HOST" 2>&1
  echo; echo "$(now)  nc port 443, after: $(nc -vz -w 5 "$HOST" 443 2>&1 | tail -1)"
  echo "Finished $(now)"
} | tee "$2"
exit 0
