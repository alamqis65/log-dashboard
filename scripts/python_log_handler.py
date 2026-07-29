"""
dashboard_log_handler.py
-------------------------------------------------------------------------
Three drop-in ways to send data to the Signal dashboard from Python:

1. DashboardHandler / loguru_sink  -> generic logs, POST /api/logs
   Hooks into Python's normal logging - title and description end up being
   the SAME string, since both just come from the log message you pass to
   logging.info(...)/logger.error(...).

2. log_event(...)                  -> generic logs, POST /api/logs
   For when title and description need to be different things - e.g. a
   short label as the title and a full JSON object/result as the
   description. Call this directly instead of going through `logging`.

3. log_ai_request(...)             -> AI request logs, POST /api/ai-logs
   For a single AI call: tokens, cost, latency, model, status, and an
   optional file_path if the call also saved an audio/PDF/image file.

All entry points share ONE background worker (thread + queue) per
destination URL. Whichever one you call first for a given URL creates that
worker; every later call - from any of them, from anywhere in your code -
reuses it instead of spawning another thread. So it's safe even if you
(accidentally) construct a DashboardHandler more than once, and
/api/logs + /api/ai-logs naturally end up as two threads total, not one
per call.

Sends never block your code and never raise - a queue-full or network
failure is silently dropped rather than affecting the caller.

Dashboard levels ("type" field): debug, info, success, warning, error,
critical. Below is how to hit EVERY one of those from both stdlib
`logging` and `loguru` (they don't map 1:1 - see notes).

===========================================================================
SETUP (do this once)
===========================================================================
--- stdlib logging ---------------------------------------------------------
    import logging
    from dashboard_log_handler import DashboardHandler

    handler = DashboardHandler(url="http://localhost:4500/api/logs", source="rag_pipeline")
    logging.getLogger().addHandler(handler)
    logging.getLogger().setLevel(logging.DEBUG)  # so .debug() actually fires

--- loguru ------------------------------------------------------------------
    from loguru import logger
    from dashboard_log_handler import loguru_sink

    logger.add(
        loguru_sink("http://localhost:4500/api/logs", source="rag_pipeline"),
        level="DEBUG",  # so .debug() actually fires
    )

===========================================================================
SENDING EACH LEVEL
===========================================================================
--- debug -------------------------------------------------------------------
    logging.debug("Cache lookup missed, falling back to DB")
    logger.debug("Cache lookup missed, falling back to DB")

--- info ----------------------------------------------------------------
    logging.info("RAG process finished")
    logger.info("RAG process finished")

--- success -------------------------------------------------------------
    # loguru has a native SUCCESS level - use it directly, it maps to the
    # dashboard's "success" type automatically:
    logger.success("Document indexed successfully")

    # stdlib `logging` has NO success level (only debug/info/warning/error/
    # critical exist), so there's nothing to call on `logging` for this.
    # Go through log_event() instead when you need "success" from plain
    # logging code:
    from dashboard_log_handler import log_event
    log_event(
        url="http://localhost:4500/api/logs",
        title="Document indexed successfully",
        level="success",
        source="indexer:run:120",
    )

--- warning ---------------------------------------------------------------
    logging.warning("Retrying request, attempt 2/3")
    logger.warning("Retrying request, attempt 2/3")

--- error -----------------------------------------------------------------
    # Plain error message:
    logging.error("Failed to reach vector DB")
    logger.error("Failed to reach vector DB")

    # With a traceback attached (recommended inside an except block) - both
    # APIs capture the traceback text into `description` automatically:
    try:
        risky_call()
    except Exception:
        logging.exception("Failed to reach vector DB")   # stdlib
        logger.exception("Failed to reach vector DB")     # loguru

--- critical ----------------------------------------------------------------
    logging.critical("Service is shutting down unexpectedly")
    logger.critical("Service is shutting down unexpectedly")

===========================================================================
GENERIC LOGS WITH A STRUCTURED PAYLOAD (loguru, meta field)
===========================================================================
    payload = {
        "step": "filtering",
        "total_documents": 25,
        "filtered_documents": 18,
        "threshold": 0.72,
    }
    logger.bind(meta=payload).debug("Filtering completed")

===========================================================================
GENERIC LOGS WITH A STRUCTURED PAYLOAD (stdlib logging, meta field)
===========================================================================
    # stdlib logging attaches extra fields via `extra=`, and DashboardHandler
    # reads that field back out under the name "meta":
    logging.debug(
        "Filtering completed",
        extra={"meta": {
            "step": "filtering",
            "total_documents": 25,
            "filtered_documents": 18,
            "threshold": 0.72,
        }},
    )

===========================================================================
GENERIC LOGS, TITLE != DESCRIPTION (e.g. short label + JSON result)
===========================================================================
    from dashboard_log_handler import log_event

    result = {"matched": 12, "excluded": 3, "filters": ["age", "region"]}
    log_event(
        url="http://localhost:4500/api/logs",
        title="filtering",
        description=result,       # dict/list is sent as real JSON, no need to json.dumps() it yourself
        level="debug",
        source="filter_module:apply_filters:42",
    )

===========================================================================
AI REQUEST LOGS (tokens, cost, latency, files)
===========================================================================
    import time
    from dashboard_log_handler import log_ai_request

    t0 = time.time()
    response = call_llm(...)
    log_ai_request(
        url="http://localhost:4500/api/ai-logs",
        title="Generate clinical pathway",
        model="gpt-oss:20b",
        status="success",                 # success | error | timeout | pending | cancelled
        prompt_tokens=response.usage.prompt_tokens,
        completion_tokens=response.usage.completion_tokens,
        cost_usd=0.0043,                  # optional - compute yourself, no auto-pricing guessed
        latency_ms=int((time.time() - t0) * 1000),
        request_id="REQ-15b53e4d",
        source="pathway_generator:generate_clinical_pathway:80",
        file_path="/opt/apps/ai-service/recordings/d3267989_recording.webm",  # optional
        meta={"zone": "ZONA_MERAH"},
    )
-------------------------------------------------------------------------
"""

import json
import logging
import queue
import threading
import urllib.request
import urllib.error

# stdlib logging levels -> dashboard "type". Plain `logging` has no native
# "success" level, so it can never produce one - use log_event(level="success")
# for that case instead (see docstring above).
_LEVEL_MAP = {
    logging.DEBUG: "debug",
    logging.INFO: "info",
    logging.WARNING: "warning",
    logging.ERROR: "error",
    logging.CRITICAL: "critical",
}

# loguru level names -> dashboard "type". loguru DOES have a native SUCCESS
# level (numeric 25, between INFO and WARNING), so it's mapped straight
# through instead of collapsing into "info".
_LOGURU_LEVEL_MAP = {
    "TRACE": "debug",
    "DEBUG": "debug",
    "INFO": "info",
    "SUCCESS": "success",
    "WARNING": "warning",
    "ERROR": "error",
    "CRITICAL": "critical",
}

# ---------------------------------------------------------------------------
# One background thread + queue per destination URL, shared by every entry
# point below. _workers is keyed by URL (not a fixed "default" key), so:
#   - two calls with the same URL always reuse the same thread
#   - two calls with different URLs (e.g. /api/logs vs /api/ai-logs, or
#     staging vs prod) each get their own thread, created lazily on first use
# ---------------------------------------------------------------------------
_workers = {}
_workers_lock = threading.Lock()


class _PostWorker:
    """Background thread that POSTs queued payloads to one fixed URL."""

    def __init__(self, url, timeout=2.0):
        self.url = url
        self.timeout = timeout
        self._q = queue.Queue(maxsize=1000)
        self._thread = threading.Thread(target=self._run, daemon=True)
        self._thread.start()

    def send(self, payload):
        try:
            self._q.put_nowait(payload)
        except queue.Full:
            pass  # drop rather than block/backpressure the caller

    def _run(self):
        while True:
            payload = self._q.get()
            self._post(payload)

    def _post(self, payload):
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            self.url, data=data, headers={"Content-Type": "application/json"}, method="POST"
        )
        try:
            urllib.request.urlopen(req, timeout=self.timeout).close()
        except (urllib.error.URLError, OSError):
            pass  # never let a dashboard hiccup take down the caller


def _get_worker(url, timeout=2.0):
    """Returns the shared worker for this URL, creating it on first use."""
    with _workers_lock:
        if url not in _workers:
            _workers[url] = _PostWorker(url, timeout=timeout)
        return _workers[url]


# ---------------------------------------------------------------------------
# Generic logs -> POST /api/logs
# ---------------------------------------------------------------------------

class DashboardHandler(logging.Handler):
    """
    Standard `logging.Handler`. Attach it to any logger and every record
    that passes the handler's level threshold gets forwarded.

    title == description always (both come from the log message). If a
    call was logged inside an `except` block via `logging.exception(...)`
    or with `exc_info=True`, the traceback is appended to `description` so
    error logs carry useful context instead of just the bare message.

    Pass extra structured data with `extra={"meta": {...}}`:
        logging.info("Filtering completed", extra={"meta": {"total": 25}})
    """

    def __init__(self, url, source=None, timeout=2.0):
        super().__init__()
        self.url = url
        self.source = source
        self._worker = _get_worker(url, timeout=timeout)

    def emit(self, record):
        try:
            description = record.getMessage()
            if record.exc_info:
                description += "\n" + self.formatException(record.exc_info)

            payload = {
                "type": _LEVEL_MAP.get(record.levelno, "info"),
                "title": record.getMessage()[:200],
                "description": description,
                "source": self.source or f"{record.module}:{record.funcName}:{record.lineno}",
                "meta": getattr(record, "meta", None),
            }
            self._worker.send(payload)
        except Exception:
            self.handleError(record)


def loguru_sink(url, source=None, timeout=2.0):
    """
    Returns a callable suitable for `logger.add(...)` in loguru.

    title == description always (both come from the log message). loguru's
    native SUCCESS level (`logger.success(...)`) is mapped to the
    dashboard's "success" type - no separate helper needed for that case.

    Structured data via `logger.bind(meta={...}).info(...)` is merged into
    the payload's `meta` field alongside the source file name.

    `source` here is a fixed override for every record from this sink; if
    omitted, each record falls back to its own `file:function:line`.
    """
    worker = _get_worker(url, timeout=timeout)

    def sink(message):
        record = message.record
        level_name = record["level"].name
        record_source = f'{record["file"].name}:{record["function"]}:{record["line"]}'

        meta = {"file": record["file"].name}
        meta.update(record["extra"])  # e.g. from logger.bind(meta=...)

        description = record["message"]
        if record["exception"] is not None:
            description += "\n" + str(record["exception"])

        payload = {
            "type": _LOGURU_LEVEL_MAP.get(level_name, "info"),
            "title": record["message"][:200],
            "description": description,
            "source": source or record_source,
            "meta": meta,
        }
        worker.send(payload)

    return sink


def log_event(url, title, description=None, level="info", source=None, meta=None):
    """
    Fire-and-forget: sends one log entry to POST /api/logs with title and
    description set independently - unlike DashboardHandler/loguru_sink,
    where both always come from the same log message.

    Use this when your title is a short label and description is the real
    payload (a dict/list is sent as actual JSON, no need to json.dumps() it
    yourself; the dashboard's normalizer pretty-prints it either way):

        log_event(
            url="http://localhost:4500/api/logs",
            title="filtering",
            description=result,     # e.g. {"matched": 12, "excluded": 3}
            level="debug",
        )

    Also the only path to a "success" log when you're on plain stdlib
    `logging` (which has no native success level):

        log_event(url=..., title="Document indexed", level="success")

    `level` matches the dashboard's known levels (debug/info/success/
    warning/error/critical) or a common alias (warn/err/fatal/...); an
    unrecognized value falls back to "info" server-side. Never raises.
    """
    payload = {
        "type": level,
        "title": title,
        "description": description,
        "source": source,
        "meta": meta,
    }
    payload = {k: v for k, v in payload.items() if v is not None}
    _get_worker(url).send(payload)


# ---------------------------------------------------------------------------
# AI request logs -> POST /api/ai-logs
# ---------------------------------------------------------------------------

def log_ai_request(
    url,
    title,
    model=None,
    status="success",
    description=None,
    source=None,
    request_id=None,
    prompt_tokens=None,
    completion_tokens=None,
    total_tokens=None,
    cost_usd=None,
    latency_ms=None,
    file_path=None,
    file_type=None,
    meta=None,
):
    """
    Fire-and-forget: records one AI request (tokens, cost, latency, model,
    optional saved file) to the AI Requests dashboard. Never raises.
    """
    payload = {
        "title": title,
        "model": model,
        "status": status,
        "description": description,
        "source": source,
        "request_id": request_id,
        "prompt_tokens": prompt_tokens,
        "completion_tokens": completion_tokens,
        "total_tokens": total_tokens,
        "cost_usd": cost_usd,
        "latency_ms": latency_ms,
        "file_path": file_path,
        "file_type": file_type,
        "meta": meta,
    }
    # Drop keys the caller didn't set so the server applies its own defaults
    # (e.g. auto-computing total_tokens from prompt+completion).
    payload = {k: v for k, v in payload.items() if v is not None}
    _get_worker(url).send(payload)