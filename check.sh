#!/usr/bin/env bash
# Looks at the BoostBench app and the SEO BoostBench website from this machine, once.
# All addresses are checked at the same time; each gets up to 3 tries, 15 seconds apart, so one
# slow moment is not an alarm. Prints one line per address and writes the result to $1 as JSON:
#   { "place": "YYZ, CA (203.0.113.7)", "online": true, "at": "...", "results": [{ name, url, ok, why, silent }] }
# "silent" is true when the server never answered this machine at all (no refusal, no error page).
# "online" is false when this machine can't reach the internet at all: its result then doesn't count.
# Usage: bash check.sh result.json
set -u
OUT="${1:-result.json}"
PAUSE="${PAUSE:-15}"        # seconds between tries
MAX_TIME="${MAX_TIME:-20}"  # seconds to wait for an answer
TRACE_URL="${TRACE_URL:-https://www.cloudflare.com/cdn-cgi/trace}"  # says where this machine is

# name | address | text the answer must contain
CHECKS=(
  'BoostBench app (health check)|https://app.seoboostbench.com/sales-boosters/health|"ok":true'
  'BoostBench app (demo store page)|https://app.seoboostbench.com/sales-boosters/free-shipping-bar/demo/|</html>'
  'SEO BoostBench website|https://seoboostbench.com/|SEO BoostBench'
)
if [ -n "${CHECKS_FILE:-}" ]; then CHECKS=(); while IFS= read -r line; do CHECKS+=("$line"); done < "$CHECKS_FILE"; fi  # for the tests

dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT

look() { # index, "name|address|text"
  local name url want try body info code connect ended silent=false why=""
  IFS='|' read -r name url want <<< "$2"
  for try in 1 2 3; do
    info=$(curl --silent --location --max-time "$MAX_TIME" --output "$dir/body$1" --write-out '%{http_code} %{time_appconnect}' "$url" 2>/dev/null); ended=$?; silent=false
    code="${info%% *}"; connect="${info##* }"
    if [ "$code" = "200" ] && grep -qF -- "$want" "$dir/body$1" 2>/dev/null; then why=""; break; fi
    if [ -z "$code" ] || [ "$code" = "000" ]; then
      if [ "$(printf '%s' "${connect:-0}" | tr -d '0.')" = "" ]; then why="could not connect (waited up to $MAX_TIME seconds)"; [ "$ended" = "28" ] && silent=true; else why="connected, but no answer within $MAX_TIME seconds"; fi
    elif [ "$code" != "200" ]; then why="answered with error $code"
    else why="answered, but not with the expected content"; fi
    [ "$try" -lt 3 ] && sleep "$PAUSE"
  done
  jq -n --arg name "$name" --arg url "$url" --arg why "$why" --argjson silent "$silent" '{name:$name,url:$url,ok:($why==""),why:$why,silent:($why!="" and $silent)}' > "$dir/r$1.json"
  if [ -z "$why" ]; then echo "OK    $name"; else echo "FAIL  $name: $why (3 tries)"; fi
}

for i in "${!CHECKS[@]}"; do look "$i" "${CHECKS[$i]}" & done
wait

online=false; place="unknown place"
if trace=$(curl --silent --fail --max-time 15 --retry 2 "$TRACE_URL" 2>/dev/null); then
  online=true
  field() { printf '%s\n' "$trace" | sed -n "s/^$1=//p" | head -1; }
  place="$(field colo), $(field loc) ($(field ip))"
fi
# An address that answered is proof enough of a working connection.
if jq -e -s 'any(.[]; .ok)' "$dir"/r*.json >/dev/null; then online=true; fi
jq -s --arg place "$place" --argjson online "$online" --arg at "$(date -u '+%Y-%m-%d %H:%M:%S UTC')" '{place:$place,online:$online,at:$at,results:.}' "$dir"/r*.json > "$OUT"
echo "Looked from: $place; internet here: $online"
