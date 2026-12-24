#!/usr/bin/env bash
set -euo pipefail

component=$1
archive=$2
reports=$3
mkdir -p "$reports"
registry=127.0.0.1:55000
clair=quay.io/projectquay/clair:4.9.0

docker run -d --name ci-registry -p "$registry:5000" registry:2.8.3
docker run -d --name ci-clair-db -p 127.0.0.1:55432:5432 \
  -e POSTGRES_USER=clair -e POSTGRES_PASSWORD=ci-only postgres:16.11-alpine
timeout 90 bash -c 'until docker exec ci-clair-db pg_isready -h 127.0.0.1 -U clair; do sleep 2; done'
docker run -d --name ci-clair --network host \
  -v "$PWD/.github/ci/clair.yaml:/config.yaml:ro" \
  -e CLAIR_CONF=/config.yaml -e CLAIR_MODE=combo "$clair"

curl -fsS --retry 20 --retry-all-errors --retry-delay 2 --max-time 5 "http://$registry/v2/" >/dev/null
skopeo copy --preserve-digests --dest-tls-verify=false "oci-archive:$archive" "docker://$registry/$component:ci"
digest=$(skopeo inspect --tls-verify=false --format '{{.Digest}}' "docker://$registry/$component:ci")
image="$registry/$component@$digest"

trivy_status=0
docker run --rm --network host -v "$reports:/reports" \
  ghcr.io/aquasecurity/trivy:0.76.2 \
  image --image-src remote --insecure --scanners vuln --severity HIGH,CRITICAL --exit-code 1 \
  --format json --output "/reports/$component-trivy.json" "$image" || trivy_status=$?

if (( trivy_status != 0 )); then
  jq -r '.Results[]?.Vulnerabilities[]? | [.Severity, .VulnerabilityID, .PkgName, .InstalledVersion] | @tsv' \
    "$reports/$component-trivy.json"
fi

release=$(jq -er '
  select(.Metadata.OS.Family == "alpine" and any(.Results[]; .Type == "alpine")
    and any(.Results[]; .Type == "node-pkg")) |
  .Metadata.OS.Name | split(".")[:2] | join(".") | select(test("^[0-9]+[.][0-9]+$"))
' "$reports/$component-trivy.json") || { echo "Trivy did not identify Alpine and Node.js in $component"; exit 1; }

updates=http://127.0.0.1:6060/matcher/api/v1/internal/update_operation
for attempt in {1..90}; do
  if curl -fsS --max-time 5 -H 'Accept: application/vnd.clair.update_operations.v1+json' \
      "$updates?kind=vulnerability&latest=true" > "$reports/clair-updates.json" 2>/dev/null &&
    jq -e --arg version "$release" '
      (.["alpine-main-v\($version)-updater"] | length > 0) and
      (.["alpine-community-v\($version)-updater"] | length > 0)' \
      "$reports/clair-updates.json" >/dev/null; then
    break
  fi
  if [[ "$attempt" == 90 || $(docker inspect --format '{{.State.Running}}' ci-clair) != true ]]; then
    docker logs --tail 50 ci-clair
    echo "Clair Alpine $release feeds did not finish updating"
    exit 1
  fi
  sleep 10
done

docker run --rm --network host --entrypoint /usr/bin/clairctl "$clair" \
  report --host http://127.0.0.1:6060 --out json "$image" > "$reports/$component-clair.json"
jq -e --arg digest "$digest" --arg version "$release" '.manifest_hash == $digest and
  any(.distributions[]; .did == "alpine" and .version == $version) and
  any(.packages[]; .name == "musl") and
  (.vulnerabilities | type == "object") and
  all(.vulnerabilities[]; (.normalized_severity | ascii_downcase) as $severity |
    $severity != "high" and $severity != "critical")' "$reports/$component-clair.json" >/dev/null ||
  { echo "Clair rejected the $component report or found High/Critical vulnerabilities"; exit 1; }
exit "$trivy_status"
