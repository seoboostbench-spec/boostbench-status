#!/usr/bin/env bash
# Checks that the BoostBench app and the SEO BoostBench website answer.
# Each address gets up to 3 tries, 15 seconds apart, so one slow moment is not an alarm.
# Prints one line per address. Writes the failed ones to $FAILED_FILE (empty when all is well).
# Usage: ./check.sh            real check
#        ./check.sh test       adds an address that always fails, to test the alarm
set -u

FAILED_FILE="${FAILED_FILE:-failed.txt}"
: > "$FAILED_FILE"

# name | address | text the answer must contain
CHECKS=(
  'BoostBench app (health check)|https://app.seoboostbench.com/sales-boosters/health|"ok":true'
  'BoostBench app (demo store page)|https://app.seoboostbench.com/sales-boosters/free-shipping-bar/demo/|</html>'
  'SEO BoostBench website|https://seoboostbench.com/|SEO BoostBench'
)
if [ "${1:-}" = "test" ]; then
  CHECKS+=('TEST of the alarm (nothing is really down)|https://app.seoboostbench.com/sales-boosters/alarm-test-address-that-does-not-exist|this text is never there')
fi

for check in "${CHECKS[@]}"; do
  IFS='|' read -r name url want <<< "$check"
  ok=no; why=""
  for try in 1 2 3; do
    body=$(curl --silent --location --max-time 20 --write-out '\n%{http_code}' "$url" 2>/dev/null) || true
    code="${body##*$'\n'}"
    if [ "$code" = "200" ] && printf '%s' "$body" | grep -qF -- "$want"; then ok=yes; break; fi
    if [ -z "$code" ] || [ "$code" = "000" ]; then why="no answer within 20 seconds"
    elif [ "$code" != "200" ]; then why="answered with error $code"
    else why="answered, but not with the expected content"; fi
    [ "$try" -lt 3 ] && sleep 15
  done
  if [ "$ok" = yes ]; then
    echo "OK    $name"
  else
    echo "DOWN  $name: $why (3 tries)"
    echo "- **$name**: $why. Address: $url" >> "$FAILED_FILE"
  fi
done
