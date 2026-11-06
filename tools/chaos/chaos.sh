#!/usr/bin/env bash
# Chaos drills for local Relay. Requires the dev infra from docker-compose.dev.yml
# and the API/relay/worker running (pnpm dev:api, dev:relay, dev:worker).
#
#   tools/chaos/chaos.sh redis-pause 15
#   tools/chaos/chaos.sh postgres-pause 15
#   tools/chaos/chaos.sh relay-kill
#   tools/chaos/chaos.sh worker-kill
#   tools/chaos/chaos.sh all
#
# Afterwards run tools/verify-counts.sql. With the fail-rate receiver and the
# worker's retry schedule, every event must still end up succeeded or dead, never
# lost and never delivered more than once per attempt sequence.
set -euo pipefail

COMPOSE=(docker compose -f docker-compose.dev.yml)
DURATION="${2:-15}"

require_running() {
  "${COMPOSE[@]}" ps --status running --quiet "$1" >/dev/null
}

pause_service() {
  local service="$1"
  require_running "$service"
  echo "pausing ${service} for ${DURATION}s"
  "${COMPOSE[@]}" pause "$service"
  sleep "$DURATION"
  "${COMPOSE[@]}" unpause "$service"
  echo "resumed ${service}"
}

kill_process() {
  local pattern="$1"
  local label="$2"
  # Kill only the app process, never the whole process tree by name pattern.
  local pids
  pids=$(ps -eo pid=,args= | grep -E "$pattern" | grep -v grep | awk '{print $1}' || true)
  if [ -z "$pids" ]; then
    echo "no ${label} process found (start it with pnpm dev:${label})"
    return 0
  fi
  echo "killing ${label}: ${pids}"
  # shellcheck disable=SC2086
  kill $pids
  sleep 3
  echo "restart it with: pnpm dev:${label}"
}

case "${1:-all}" in
  redis-pause) pause_service redis ;;
  postgres-pause) pause_service postgres ;;
  relay-kill) kill_process 'apps/relay/dist/index|@relay/relay.*dev' relay ;;
  worker-kill) kill_process 'apps/worker/dist/index|@relay/worker.*dev' worker ;;
  all)
    pause_service redis
    pause_service postgres
    kill_process 'apps/relay/dist/index|@relay/relay.*dev' relay
    kill_process 'apps/worker/dist/index|@relay/worker.*dev' worker
    echo "restart the killed services, then verify with tools/verify-counts.sql"
    ;;
  *)
    echo "usage: $0 {redis-pause|postgres-pause|relay-kill|worker-kill|all} [seconds]" >&2
    exit 2
    ;;
esac
