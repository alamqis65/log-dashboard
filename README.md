# Signal — Log & AI Request Dashboard

Two dashboards in one app:

- **Logs** — a single-endpoint log firehose for any program on your network.
  `POST` a log line, it shows up live, color-coded by level. Stored in a
  local file (`data/logs.jsonl`).
- **AI Requests** — purpose-built for tracking calls to your AI service:
  tokens, cost, latency, model, status, and the file (audio/PDF/etc) each
  request saved. Stored in Postgres, with stat cards and charts.

Built with Next.js (React) + plain JS, no build step beyond `npm run build`.

## Features

### Logs tab (unchanged)
- Single ingestion API — `POST /api/logs` with `{ type, title, description }`.
- Live updates over Server-Sent Events.
- Color-coded levels (`debug`/`info`/`success`/`warning`/`error`/`critical`),
  with common aliases (`warn`, `err`, `fatal`, ...) normalized automatically.
- Description normalization — handles a plain string, a JSON string, a real
  JSON object, or a hybrid like `"[STAGE 6] PREVIEW: {...}"`, pretty-printing
  the embedded JSON while keeping the raw original one click away.
- Search, per-level filters, date range, pause/resume live stream, export to
  JSON, clear all, per-level counts, rolling traffic sparkline.

### AI Requests tab (new)
- Single ingestion API — `POST /api/ai-logs` with token/cost/latency/model/
  status/file fields (full list below).
- **Stat cards**: total requests, total tokens, prompt/completion split,
  total cost, avg latency, p95 latency, error rate.
- **Charts** (last 1h / 24h / 7d / 30d, selectable): requests & tokens over
  time, cost & avg latency over time, requests by model, status breakdown.
- **File tracking** — pass `file_path` for any audio/PDF/image the AI
  service saved; the dashboard shows a file-type icon and the path (it does
  **not** store or serve the file itself, only the reference).
- Same live-stream, search, filter, pause/export/clear pattern as the Logs
  tab, filtered by status and model instead of level.
- Data lives in Postgres (table auto-created on first request, see below).

## Project layout

```
app/
  page.js                    Logs dashboard (client component)
  ai/page.js                 AI Requests dashboard (client component)
  layout.js / globals.css    fonts + design tokens/styles (shared)
  api/logs/route.js          POST (ingest) / GET (query) / DELETE (clear) - JSONL
  api/logs/stream/route.js   SSE feed for the Logs tab
  api/ai-logs/route.js       POST (ingest) / GET (query) / DELETE (clear) - Postgres
  api/ai-logs/stats/route.js GET aggregate stats + timeseries for charts
  api/ai-logs/stream/route.js SSE feed for the AI Requests tab
components/
  NavTabs.js, FilterBar.js, LogRow.js, StatsRow.js, PulseBar.js   (Logs tab)
  ai/AiFilterBar.js, AiLogRow.js, StatCards.js, Charts.js          (AI tab)
lib/
  storage.js       file-backed log storage (Logs tab)
  db.js            Postgres pool + auto schema init (AI Requests tab)
  normalize.js     description / level / status normalization, file-type detection
  levels.js / statuses.js   color config for each tab
  eventBus.js      in-process pub/sub feeding both SSE streams
scripts/
  install.sh / uninstall.sh / log-dashboard.service.template   systemd deployment
  forward-journal.sh          optional: bridge an existing journald unit into /api/logs
  python_log_handler.py       optional: Python helpers for both /api/logs and /api/ai-logs
.env                 Postgres connection (gitignored - already filled in for you)
.env.example         template for reference
data/logs.jsonl       (created at runtime) persisted generic log history
```

## Run it locally (development)

```bash
npm install
npm run dev
```

Logs dashboard: http://localhost:4500
AI Requests dashboard: http://localhost:4500/ai

The Postgres connection comes from `.env` (already filled in with the
credentials you gave me). The `ai_logs` table is created automatically the
first time anything hits `/api/ai-logs` — no manual migration needed.

Both `npm run dev` and `npm run start` automatically run a preflight check
first (`scripts/preflight.js`) that reports whether all dependencies are
installed and whether Postgres is reachable. It's informational only — it
never blocks startup, so the Logs tab still works fine even if the database
is down.

## Deploy as a systemd service

```bash
npm install
sudo ./scripts/install.sh
```

Builds the production bundle, writes `/etc/systemd/system/log-dashboard.service`,
starts + enables it. Override defaults with env vars:

```bash
sudo APP_NAME=signal PORT=4500 SERVICE_USER=deploy ./scripts/install.sh
```

```bash
systemctl status log-dashboard
systemctl restart log-dashboard
journalctl -u log-dashboard -f
sudo ./scripts/uninstall.sh          # stop + remove the service
```

Changed the code? Just rebuild and restart — no need to re-run install.sh
unless you're changing the port/user/service name:

```bash
npm run build && sudo systemctl restart log-dashboard
```

## API — Logs tab

### `POST /api/logs`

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
| `type`        | string            | no       | `debug`/`info`/`success`/`warning`/`error`/`critical`, or a common alias. Defaults to `info`. |
| `title`       | string            | **yes**  | short headline shown in the collapsed row.                          |
| `description` | string \| object  | no       | free text, a JSON string, or a JSON object — normalized automatically. |
| `source`      | string            | no       | e.g. `module:function:line`.                                        |
| `meta`        | object            | no       | extra structured fields, shown when expanded.                       |

`GET /api/logs` — query params: `type` (comma-separated), `q`, `source`,
`from`, `to`, `limit`, `offset`. `DELETE /api/logs` clears everything.

## API — AI Requests tab

### `POST /api/ai-logs` — the ingestion endpoint for each AI call

```bash
curl -X POST http://localhost:4500/api/ai-logs \
  -H 'Content-Type: application/json' \
  -d '{
    "title": "Generate clinical pathway",
    "model": "gpt-oss:20b",
    "status": "success",
    "prompt_tokens": 512,
    "completion_tokens": 128,
    "cost_usd": 0.0043,
    "latency_ms": 2350,
    "request_id": "REQ-15b53e4d",
    "source": "pathway_generator:generate_clinical_pathway:80",
    "description": {"zone": "ZONA_MERAH", "duration_days": 2}
  }'
```

| field                | type              | required | notes                                                                 |
|----------------------|-------------------|----------|------------------------------------------------------------------------|
| `title`              | string            | **yes**  | short headline for the row.                                            |
| `type`               | string            | no       | same level system as `/api/logs`, defaults to `info`.                  |
| `model`              | string            | no       | e.g. `gpt-oss:20b`, `whisper-large-v3`. Powers the model breakdown chart. |
| `status`             | string            | no       | `success`/`error`/`timeout`/`pending`/`cancelled`, or an alias (`ok`, `failed`, ...). Defaults to `success`. |
| `prompt_tokens`      | number            | no       | tokens in.                                                              |
| `completion_tokens`  | number            | no       | tokens out.                                                             |
| `total_tokens`       | number            | no       | auto-computed as `prompt + completion` if omitted.                     |
| `cost_usd`           | number            | no       | pass your own computed cost. **No pricing is auto-estimated** — model pricing changes too often to hardcode reliably, so this stays accurate only if you compute and send it. |
| `latency_ms`         | number            | no       | how long the call took.                                                |
| `request_id`         | string            | no       | correlate with your own `REQ-xxxx` ids for cross-referencing your service logs. |
| `source`             | string            | no       | e.g. `module:function:line`.                                           |
| `description`        | string \| object  | no       | same normalization as `/api/logs`.                                     |
| `file_path`          | string            | no       | path the AI service already saved (audio/PDF/image/etc). **The dashboard only stores this path, it does not receive or serve the file.** |
| `file_type`          | string            | no       | auto-derived from `file_path`'s extension if omitted (`audio`/`pdf`/`image`/`text`/`other`). |
| `meta`               | object            | no       | any extra structured fields, shown when expanded.                      |

`GET /api/ai-logs` — query params: `status` (comma-separated), `model`, `q`,
`from`, `to`, `limit`, `offset`.

`GET /api/ai-logs/stats?range=1h|24h|7d|30d` — aggregate totals, a timeseries
bucketed to a resolution appropriate for the range (minute/hour/day), a
per-model breakdown, and a status breakdown. This is what powers the charts;
call it directly if you want the numbers elsewhere (e.g. a weekly report).

`DELETE /api/ai-logs` clears the table.

## Database

Postgres is used **only** for the AI Requests tab — the Logs tab still uses
`data/logs.jsonl` and works even if Postgres is unreachable.

Connection settings live in `.env` at the project root (Next.js loads it
automatically, no extra setup):

```
PGHOST=192.168.90.10
PGPORT=5432
PGUSER=maia
PGPASSWORD=maiaP455w0rd.
PGDATABASE=maiaDB
```

**The `ai_logs` table is created automatically** the first time any request
touches Postgres (first `POST`, `GET`, or `/stats` call after startup) — you
don't need to run a migration by hand. Schema:

```sql
CREATE TABLE IF NOT EXISTS ai_logs (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  type TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  description JSONB,
  source TEXT,
  request_id TEXT,
  model TEXT,
  status TEXT NOT NULL DEFAULT 'success',
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  total_tokens INTEGER,
  cost_usd NUMERIC(12,6),
  latency_ms INTEGER,
  file_path TEXT,
  file_type TEXT,
  meta JSONB
);
-- plus indexes on created_at, model, status, request_id
```

If you'd rather create it yourself ahead of time, this is the exact SQL to run.

## Wiring up your existing Python services

`scripts/python_log_handler.py` covers both tabs:

**Generic logs**, same as before — a drop-in `logging.Handler` / loguru sink
that forwards to `/api/logs` on a background thread:

```python
import logging
from dashboard_log_handler import DashboardHandler

logging.getLogger().addHandler(
    DashboardHandler(url="http://localhost:4500/api/logs", source="rag_pipeline")
)
```

**AI request logs** — call `log_ai_request(...)` once per AI call, right
after you get token usage / latency back:

```python
import time
from dashboard_log_handler import log_ai_request

t0 = time.time()
response = call_llm(...)

log_ai_request(
    url="http://localhost:4500/api/ai-logs",
    title="Generate clinical pathway",
    model="gpt-oss:20b",
    status="success",
    prompt_tokens=response.usage.prompt_tokens,
    completion_tokens=response.usage.completion_tokens,
    latency_ms=int((time.time() - t0) * 1000),
    request_id="REQ-15b53e4d",
    source="pathway_generator:generate_clinical_pathway:80",
    file_path="/opt/apps/ai-service/recordings/d3267989_recording.webm",  # if this call saved a file
)
```

`log_ai_request` never raises — a network hiccup or a dashboard restart
won't affect your AI service.

If a service can't be changed right now, `scripts/forward-journal.sh <unit>`
tails its journald output and forwards lines to `/api/logs`, guessing a
level from keywords like `ERROR`/`WARN`/`CRITICAL` — a stop-gap until it logs
structured data directly.
