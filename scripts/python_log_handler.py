"""
dashboard_log_handler.py
-------------------------------------------------------------------------
Drop-in handler for Python's stdlib `logging` (and a one-line sink for
`loguru`) that forwards records to the Signal dashboard's single ingestion
endpoint: POST /api/logs.

Sends happen on a background thread with a small queue so logging calls
never block your request/response cycle on network I/O, and a failed post
never raises inside the caller's code.

--- stdlib logging -----------------------------------------------------
    import logging
    from dashboard_log_handler import DashboardHandler

    handler = DashboardHandler(
        url="http://localhost:4500/api/logs",
        source="rag_pipeline",
    )
    logging.getLogger().addHandler(handler)
    logging.getLogger().setLevel(logging.INFO)

    logging.info("RAG process finished", extra={"meta": {"req_id": "d3267989"}})

--- loguru ---------------------------------------------------------------
    from loguru import logger
    from dashboard_log_handler import loguru_sink

    logger.add(loguru_sink("http://localhost:4500/api/logs", source="rag_pipeline"))
-------------------------------------------------------------------------
"""

import json
import logging
import queue
import threading
import urllib.request
import urllib.error

_LEVEL_MAP = {
    logging.DEBUG: "debug",
    logging.INFO: "info",
    logging.WARNING: "warning",
    logging.ERROR: "error",
    logging.CRITICAL: "critical",
}


class DashboardHandler(logging.Handler):
    def __init__(self, url, source=None, timeout=2.0):
        super().__init__()
        self.url = url
        self.source = source
        self.timeout = timeout
        self._q = queue.Queue(maxsize=1000)
        self._worker = threading.Thread(target=self._run, daemon=True)
        self._worker.start()

    def emit(self, record):
        try:
            payload = {
                "type": _LEVEL_MAP.get(record.levelno, "info"),
                "title": record.getMessage()[:200],
                "description": record.getMessage(),
                "source": self.source or f"{record.module}:{record.funcName}:{record.lineno}",
                "meta": getattr(record, "meta", None),
            }
            self._q.put_nowait(payload)
        except queue.Full:
            pass  # drop rather than block/backpressure the caller
        except Exception:
            self.handleError(record)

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


def loguru_sink(url, source=None, timeout=2.0):
    """Returns a callable suitable for `logger.add(...)` in loguru."""
    handler = DashboardHandler(url, source=source, timeout=timeout)

    def sink(message):
        record = message.record
        levelno = {
            "DEBUG": logging.DEBUG,
            "INFO": logging.INFO,
            "WARNING": logging.WARNING,
            "ERROR": logging.ERROR,
            "CRITICAL": logging.CRITICAL,
        }.get(record["level"].name, logging.INFO)

        payload = {
            "type": _LEVEL_MAP.get(levelno, "info"),
            "title": record["message"][:200],
            "description": record["message"],
            "source": source or f"{record['module']}:{record['function']}:{record['line']}",
            "meta": {"file": record["file"].name},
        }
        try:
            handler._q.put_nowait(payload)
        except queue.Full:
            pass

    return sink
