#!/usr/bin/env bash
set -euo pipefail

: "${APPSCREENER_API:?Set the Solar appScreener API URL}"
: "${APPSCREENER_TOKEN:?Set the Solar appScreener token}"
: "${APPSCREENER_CLI_URL:?Set the URL for clt.jar from the scanner instance}"
: "${APPSCREENER_CLI_SHA256:?Set the trusted clt.jar SHA-256}"
: "${APPSCREENER_PROJECT:?Set the SAST project UUID}"
: "${APPSCREENER_MIN_SCORE:?Set the minimum allowed scan score}"

[[ "$APPSCREENER_API" == https://* && "$APPSCREENER_CLI_SHA256" =~ ^[a-fA-F0-9]{64}$ ]]
[[ "$APPSCREENER_MIN_SCORE" =~ ^[0-9]+([.][0-9]+)?$ ]]
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
  --max-time 120 "$APPSCREENER_CLI_URL" --output "$scratch/clt.jar"
printf '%s  %s\n' "$APPSCREENER_CLI_SHA256" "$scratch/clt.jar" | sha256sum --check --status
git archive --format=zip --output="$scratch/source.zip" HEAD backend frontend
clt=(java -jar "$scratch/clt.jar" -rest "$APPSCREENER_API" -token "$APPSCREENER_TOKEN")

result=$("${clt[@]}" start -type FILE -path "$scratch/source.zip" -uuid "$APPSCREENER_PROJECT")
scan=$(sed -n 's/^ScanUuid: //p' <<< "$result" | tr -d '\r')
[[ "$scan" =~ ^[a-fA-F0-9-]{36}$ ]] || { echo 'Solar appScreener did not return a scan UUID'; exit 1; }
for attempt in {1..60}; do
  result=$("${clt[@]}" status -scanid "$scan")
  status=$(sed -n 's/^Status: //p' <<< "$result" | tr -d '\r')
  if [[ "$status" == 'Scan completed' ]]; then
    result=$("${clt[@]}" score -scanid "$scan")
    score=$(sed -nE 's/^(score|security score|scan score):[[:space:]]*([0-9]+([.][0-9]+)?)[[:space:]]*\r?$/\2/ip' <<< "$result")
    [[ "$score" =~ ^[0-9]+([.][0-9]+)?$ ]] || { echo "Scan $scan returned no numeric score"; exit 1; }
    printf 'Solar appScreener scan %s score %s (required %s)\n' "$scan" "$score" "$APPSCREENER_MIN_SCORE"
    awk -v score="$score" -v minimum="$APPSCREENER_MIN_SCORE" 'BEGIN { exit !(score >= minimum) }'
    exit
  fi
  case "${status,,}" in
    ''|*"error"*|*"failed"*|*"cancel"*) echo "Solar appScreener scan $scan did not complete"; exit 1 ;;
  esac
  sleep 15
done
echo "Solar appScreener scan $scan timed out"
exit 1
