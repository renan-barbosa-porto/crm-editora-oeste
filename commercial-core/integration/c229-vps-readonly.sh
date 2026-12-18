#!/usr/bin/env bash
# COMERCIAL C.2.29 - VPS snapshot, read-only. Run manually by an authorized
# administrator from an existing trusted VPS terminal. No credentials accepted.
# Output stays in terminal: inspect and redact before sharing.
set -u
export LC_ALL=C
umask 077
section() { printf '\n===== %s =====\n' "$1"; }
run() { section "$1"; shift; "$@" 2>&1 || printf '[UNAVAILABLE] %s\n' "$1"; }
section "C2.29 - READ ONLY - UTC TIMESTAMP"
date -u '+%Y-%m-%dT%H:%M:%SZ'
run "FILESYSTEM" df -hT
run "MEMORY" free -h
run "SWAP" swapon --show
run "VMSTAT 5 SECONDS" vmstat 1 5
if command -v iostat >/dev/null 2>&1; then
  run "BLOCK I/O 5 SECONDS" iostat -xz 1 5
else
  section "BLOCK I/O"; echo "iostat unavailable; do not install packages during this diagnostic."
fi
if command -v docker >/dev/null 2>&1; then
  run "DOCKER DISK INVENTORY" docker system df -v
  run "DOCKER SWARM SERVICE LIST" docker service ls --format '{{.Name}} {{.Replicas}}'
  section "PUBLISHED PORTS FROM SWARM SERVICES"
  # Explicit projection. No full inspect / Env / secrets / credentials.
  docker service ls --format '{{.Name}}' 2>/dev/null | while IFS= read -r service; do
    case "$service" in
      '') continue;;
    esac
    echo "SERVICE $service"
    docker service inspect "$service" --format '{{json .Endpoint.Spec.Ports}}' 2>/dev/null || echo "[UNAVAILABLE]"
  done
  section "NETWORKS (NAMES, DRIVER, SCOPE)"
  docker network ls --format '{{.Name}} {{.Driver}} {{.Scope}}' 2>/dev/null || echo "[UNAVAILABLE]"
  section "CONTAINER NETWORK AND PORT NAME INVENTORY"
  # Deliberately excludes Config.Env, Mounts, labels, IPs, credentials.
  docker ps --format '{{.Names}} {{.Networks}} {{.Ports}}' 2>/dev/null || echo "[UNAVAILABLE]"
else
  section "DOCKER"; echo "docker unavailable"
fi
run "LISTENING PORTS WITHOUT PROCESS OR IP ADDRESS" sh -c "ss -lntH 2>/dev/null | awk '{print \$4}' | sed -E 's/^.*:([0-9]+)$/port:\1/' | sort -u"
section "DISK ROOTS - AGGREGATE ONLY"
# Use a fixed allowlist and one filesystem. No recursive file listing/content.
for dir in /var/lib/docker /var/log /var/backups /tmp /opt; do
  if test -d "$dir"; then du -sxh "$dir" 2>/dev/null || echo "$dir [UNAVAILABLE]"; fi
done
section "FIREWALL - HIGH LEVEL ONLY"
if command -v ufw >/dev/null 2>&1; then ufw status 2>/dev/null || echo "[UNAVAILABLE]"; fi
if command -v firewall-cmd >/dev/null 2>&1; then firewall-cmd --state 2>/dev/null || echo "[UNAVAILABLE]"; fi
section "FINISHED"
echo "No services or firewall settings were changed."
echo "Do not share unredacted output; review volume names, hostnames and paths first."
