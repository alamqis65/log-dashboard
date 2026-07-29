#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Installs the Signal log dashboard as a systemd service.
#
# Usage (run from the project root, i.e. the folder containing package.json):
#   sudo ./scripts/install.sh
#
# Optional environment overrides:
#   APP_NAME=log-dashboard   ./scripts/install.sh   # systemd unit / service name
#   PORT=4500                ./scripts/install.sh   # port the dashboard listens on
#   SERVICE_USER=youruser    ./scripts/install.sh   # user the service runs as
# ---------------------------------------------------------------------------
set -euo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Please run as root (sudo ./scripts/install.sh)." >&2
  exit 1
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="${APP_NAME:-log-dashboard}"
PORT="${PORT:-4500}"
SERVICE_USER="${SERVICE_USER:-${SUDO_USER:-$(logname 2>/dev/null || echo root)}}"

echo "==> App directory : $APP_DIR"
echo "==> Service name  : $APP_NAME"
echo "==> Port          : $PORT"
echo "==> Running as    : $SERVICE_USER"
echo

command -v node >/dev/null 2>&1 || { echo "Node.js is required but not found in PATH." >&2; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo "npm is required but not found in PATH." >&2; exit 1; }

echo "==> Installing dependencies..."
cd "$APP_DIR"
sudo -u "$SERVICE_USER" npm install --omit=dev --no-audit --no-fund

echo "==> Building production bundle..."
sudo -u "$SERVICE_USER" npm run build

echo "==> Ensuring data directory exists and is writable..."
mkdir -p "$APP_DIR/data"
chown -R "$SERVICE_USER" "$APP_DIR/data"

UNIT_PATH="/etc/systemd/system/${APP_NAME}.service"
echo "==> Writing systemd unit to $UNIT_PATH"
sed \
  -e "s|__APP_NAME__|${APP_NAME}|g" \
  -e "s|__APP_DIR__|${APP_DIR}|g" \
  -e "s|__PORT__|${PORT}|g" \
  -e "s|__SERVICE_USER__|${SERVICE_USER}|g" \
  "$APP_DIR/scripts/log-dashboard.service.template" > "$UNIT_PATH"

echo "==> Reloading systemd and starting the service..."
systemctl daemon-reload
systemctl enable "$APP_NAME"
systemctl restart "$APP_NAME"

sleep 1
systemctl --no-pager status "$APP_NAME" || true

echo
echo "Done. The dashboard should be live at:  http://<this-machine>:${PORT}"
echo "Logs tab ingests at:                    http://<this-machine>:${PORT}/api/logs"
echo "AI Requests tab ingests at:              http://<this-machine>:${PORT}/api/ai-logs"
echo "  (uses the Postgres connection in .env - table is created automatically on first request)"
echo
echo "Useful commands:"
echo "  systemctl status $APP_NAME"
echo "  systemctl restart $APP_NAME"
echo "  journalctl -u $APP_NAME -f"
