# Signal — Log Dashboard

A single-endpoint log ingestion API with a live dashboard on top of it. Any
program on your network can `POST` a log line to one URL; it shows up in the
dashboard immediately, color-coded by level, with messy/JSON-ish descriptions
cleaned up automatically.

Built with Next.js (React) + plain JS — no database required, logs persist to
a local file so a restart doesn't lose history.

## Features

- **Single ingestion API** — `POST /api/logs` with `{ type, title, description }`.
- **Live updates** — the dashboard subscribes over Server-Sent Events, so a
  new log appears the instant it's posted, no manual refresh.
- **Color-coded levels** — `debug`, `info`, `success`, `warning`, `error`,
  `critical` each get a distinct color; unknown/aliased levels (`warn`,
  `err`, `fatal`, `crit`, `ok`, `notice`, `trace`, ...) are normalized to the
  closest known one instead of erroring.
- **Description normalization** — handles a plain string, a JSON string, an
  actual JSON object, or a hybrid like `"[STAGE 6] PREVIEW: {...}"`, and
  extracts/pretty-prints the embedded JSON while keeping the original raw
  value available behind a toggle.
- **Dashboard tooling** — free-text search, per-level filter chips, a
  date/time range, pause/resume live updates (with a "N new" catch-up
  banner), export the current view to JSON, clear all logs, per-level and
  total counts, and a rolling traffic sparkline.
- **Persistence** — logs are appended to `data/logs.jsonl` and the most
  recent 5,000 are kept in memory for fast filtering.

## Project layout

```
app/
  page.js                 dashboard UI (client component)
  layout.js / globals.css fonts + design tokens/styles
  api/logs/route.js       POST (ingest) / GET (query) / DELETE (clear all)
  api/logs/stream/route.js  Server-Sent Events feed for live updates
components/               FilterBar, LogRow, StatsRow, PulseBar
lib/
  storage.js               file-backed log storage
  normalize.js              description/level normalization
  eventBus.js               in-process pub/sub feeding the SSE stream
scripts/
  install.sh                installs + starts the systemd service
  uninstall.sh               removes the systemd service
  log-dashboard.service.template
  forward-journal.sh        optional: bridge an existing journald unit in
  python_log_handler.py     optional: drop-in Python logging handler/sink
data/logs.jsonl            (created at runtime) persisted log history
```

## Run it locally (development)

```bash
npm install
npm run dev
```

Dashboard: http://localhost:4500

## Deploy as a systemd service

From the project root, on the target Linux machine:

```bash
npm install         # first time only, or after pulling changes
sudo ./scripts/install.sh
```

This builds the production bundle, writes `/etc/systemd/system/log-dashboard.service`,
and starts + enables it so it survives reboots. Override defaults with env vars:

```bash
sudo APP_NAME=signal PORT=4500 SERVICE_USER=deploy ./scripts/install.sh
```

Manage it afterwards with:

```bash
systemctl status log-dashboard
systemctl restart log-dashboard
journalctl -u log-dashboard -f
sudo ./scripts/uninstall.sh          # stop + remove the service
```

## API

### `POST /api/logs` — the single ingestion endpoint

```bash
curl -X POST http://localhost:4500/api/logs \
  -H 'Content-Type: application/json' \
  -d '{
    "type": "error",
    "title": "Gagal mentranskripsi audio",
    "description": "[Errno 2] No such file or directory: '\''ffmpeg'\''",
    "source": "transcription:transcribe:95"
  }'
```

| field         | type              | required | notes                                                              |
|---------------|-------------------|----------|---------------------------------------------------------------------|
| `type`        | string            | no       | `debug`/`info`/`success`/`warning`/`error`/`critical`, or a common alias (`warn`, `err`, `fatal`, ...). Defaults to `info` if missing/unrecognized. |
| `title`       | string            | **yes**  | short headline shown in the collapsed row.                          |
| `description` | string \| object  | no       | free text, a JSON string, or a JSON object — normalized automatically. |
| `source`      | string            | no       | e.g. `module:function:line`, shown as a column and searchable.       |
| `meta`        | object            | no       | any extra structured fields, rendered as a key/value grid when expanded. |

Response: `201 { "ok": true, "id": "<uuid>" }`, or `400` if `title` is missing.

### `GET /api/logs` — query stored logs

Query params: `type` (comma-separated), `q` (free text over title/source/description),
`source`, `from`, `to` (ISO timestamps), `limit`, `offset`.

### `GET /api/logs/stream` — Server-Sent Events

Emits `event: log` for every new entry and `event: cleared` when the log
store is cleared. This is what the dashboard itself uses for live updates.

### `DELETE /api/logs`

Clears all stored logs (used by the "Clear all" button).

## Wiring up your existing Python services

The example logs this was built from come from a Python service (loguru +
stdlib `logging`). `scripts/python_log_handler.py` is a drop-in handler/sink
that posts straight to `/api/logs` on a background thread so logging calls
never block on network I/O:

```python
import logging
from dashboard_log_handler import DashboardHandler

logging.getLogger().addHandler(
    DashboardHandler(url="http://localhost:4500/api/logs", source="rag_pipeline")
)
```

If a service can't be changed right now, `scripts/forward-journal.sh <unit>`
tails its journald output and forwards each line, guessing a level from
keywords like `ERROR`/`WARN`/`CRITICAL` — a stop-gap until it logs
structured data directly.
