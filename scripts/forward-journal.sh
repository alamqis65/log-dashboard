#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Optional bridge for existing services that only log to journald/stdout and
# haven't been updated to POST to the dashboard directly.
#
# Usage:
#   ./scripts/forward-journal.sh <systemd-unit-name> [dashboard-url]
#
# Example:
#   ./scripts/forward-journal.sh ai-service http://localhost:4500/api/logs
#
# This is a stop-gap: point new/updated services at POST /api/logs directly
# instead, since that preserves structured type/title/description instead of
# guessing the level from raw text.
# ---------------------------------------------------------------------------
set -euo pipefail

UNIT="${1:?Usage: $0 <systemd-unit-name> [dashboard-url]}"
URL="${2:-http://localhost:4500/api/logs}"

guess_level() {
  local line="$1"
  local upper
  upper=$(echo "$line" | tr '[:lower:]' '[:upper:]')
  if   [[ "$upper" == *"CRITICAL"* || "$upper" == *"FATAL"*   ]]; then echo "critical"
  elif [[ "$upper" == *"ERROR"* || "$upper" == *"TRACEBACK"*  ]]; then echo "error"
  elif [[ "$upper" == *"WARN"*                                ]]; then echo "warning"
  elif [[ "$upper" == *"DEBUG"*                                ]]; then echo "debug"
  else echo "info"
  fi
}

json_escape() {
  python3 -c 'import json,sys; print(json.dumps(sys.stdin.read()))'
}

echo "Forwarding journalctl -u $UNIT -> $URL (Ctrl+C to stop)"

journalctl -u "$UNIT" -f -o cat --no-pager | while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  level=$(guess_level "$line")
  desc=$(printf '%s' "$line" | json_escape)
  curl -s -o /dev/null -X POST "$URL" \
    -H 'Content-Type: application/json' \
    -d "{\"type\":\"${level}\",\"title\":\"${UNIT}\",\"description\":${desc},\"source\":\"${UNIT} (journald)\"}"
done
