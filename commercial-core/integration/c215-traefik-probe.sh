#!/usr/bin/env bash
# C.2.15 — disposable, local Traefik observation. Never targets a live service.
set -euo pipefail

command -v docker >/dev/null
command -v curl >/dev/null
command -v node >/dev/null

tmp="$(mktemp -d)"
container="comercial-c215-traefik-$$"
upstream_pid=""
cleanup() {
  docker rm -f "$container" >/dev/null 2>&1 || true
  if [[ -n "$upstream_pid" ]]; then kill "$upstream_pid" >/dev/null 2>&1 || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT

cat >"$tmp/dynamic.yml" <<'YAML'
http:
  routers:
    commercial:
      entryPoints: [probe]
      rule: "Host(`commercial.example.test`) && PathPrefix(`/api/commercial/v1/`) && Method(`GET`)"
      service: synthetic
  services:
    synthetic:
      loadBalancer:
        servers:
          - url: "http://127.0.0.1:18081"
YAML

node --input-type=module -e '
import { createServer } from "node:http";
createServer((req, res) => {
  res.writeHead(200, {"Content-Type":"text/plain","Cache-Control":"no-store"});
  res.end("synthetic upstream");
}).listen(18081, "127.0.0.1");
' >"$tmp/upstream.log" 2>&1 &
upstream_pid=$!

docker run -d --rm --name "$container" --network host \
  -v "$tmp/dynamic.yml:/etc/traefik/dynamic.yml:ro" \
  traefik:v3.6@sha256:31267173a15b4944e797a76ffd9c419707c8d8b32fe5b610f80cd0cfa05f372d \
  --providers.file.filename=/etc/traefik/dynamic.yml \
  --providers.file.watch=false \
  --entryPoints.probe.address=:18080 \
  --api.dashboard=false \
  --log.level=ERROR >/dev/null

probe() {
  curl --noproxy '*' --silent --output /dev/null --write-out '%{http_code}' \
    --max-time 3 -H 'Host: commercial.example.test' \
    -X "$1" "http://127.0.0.1:18080$2"
}

ready=0
for _ in $(seq 1 40); do
  if [[ "$(probe GET /api/commercial/v1/quotes 2>/dev/null || true)" == "200" ]]; then ready=1; break; fi
  sleep 0.25
done
if [[ "$ready" != "1" ]]; then
  docker logs "$container" || true
  echo "FAIL: disposable Traefik never became ready" >&2
  exit 1
fi

expect() {
  local method="$1" path="$2" expected="$3" actual
  actual="$(probe "$method" "$path")"
  if [[ "$actual" != "$expected" ]]; then
    echo "FAIL: $method $path expected $expected, got $actual" >&2
    exit 1
  fi
}

# The intentionally broad PathPrefix router DOES restrict the root native API.
expect GET /api/collections 404
expect GET /_/ 404
expect GET /api/commercial/v1/quotes 200
# But it forwards an invalid query and routes OPTIONS differently than the
# reference gateway guard. This is a demonstrable configuration gap, not a
# request to weaken the reference policy.
expect GET '/api/commercial/v1/quotes?unknown=1' 200
expect OPTIONS /api/commercial/v1/quotes 404
echo "PASS C2.15: Traefik real local probe; broad PathPrefix is NOT equivalent to gateway-policy.mjs"
