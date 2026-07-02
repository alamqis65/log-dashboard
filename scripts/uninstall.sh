#!/usr/bin/env bash
# Stops and removes the systemd service installed by install.sh.
# Usage: sudo ./scripts/uninstall.sh [app_name]
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (sudo ./scripts/uninstall.sh)." >&2
  exit 1
fi

APP_NAME="${1:-${APP_NAME:-log-dashboard}}"
UNIT_PATH="/etc/systemd/system/${APP_NAME}.service"

echo "==> Stopping and disabling $APP_NAME..."
systemctl stop "$APP_NAME" 2>/dev/null || true
systemctl disable "$APP_NAME" 2>/dev/null || true

if [[ -f "$UNIT_PATH" ]]; then
  rm -f "$UNIT_PATH"
  echo "==> Removed $UNIT_PATH"
fi

systemctl daemon-reload
echo "Done. Application files and the data/ directory were left untouched."
