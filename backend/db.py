"""SQLite persistence for analysis and benchmark runs (stdlib sqlite3, parameterized SQL only)."""

import json
import logging
import os
import sqlite3
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

log = logging.getLogger(__name__)

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "app.db"

# Plain SQL types (INTEGER/TEXT/REAL) so the schema ports to Postgres by swapping
# AUTOINCREMENT for an identity column and TEXT summary for JSONB.
SCHEMA = """
CREATE TABLE IF NOT EXISTS runs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    kind          TEXT    NOT NULL CHECK (kind IN ('analyze', 'benchmark')),
    created_at    TEXT    NOT NULL,
    message_count INTEGER NOT NULL,
    process_count INTEGER NOT NULL,
    mode          TEXT    NOT NULL CHECK (mode IN ('serial', 'mpi')),
    serial_time   REAL,
    parallel_time REAL,
    speedup       REAL,
    summary       TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs (created_at);
CREATE INDEX IF NOT EXISTS idx_runs_kind ON runs (kind);
"""

COLUMNS = "id, kind, created_at, message_count, process_count, mode, serial_time, parallel_time, speedup, summary"


def db_path() -> Path:
    return Path(os.environ.get("DB_PATH") or DEFAULT_DB_PATH)


@contextmanager
def connect():
    """Yield a connection (schema created if missing); commit on success, always close."""
    path = db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    try:
        conn.row_factory = sqlite3.Row
        conn.executescript(SCHEMA)
        with conn:
            yield conn
    finally:
        conn.close()


def _row(r: sqlite3.Row) -> dict:
    d = dict(r)
    d["summary"] = json.loads(d["summary"])
    return d


def insert_run(kind, message_count, process_count, mode, serial_time, parallel_time, speedup, summary) -> int:
    with connect() as conn:
        cur = conn.execute(
            "INSERT INTO runs (kind, created_at, message_count, process_count, mode,"
            " serial_time, parallel_time, speedup, summary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (kind, datetime.now(timezone.utc).isoformat(), message_count, process_count, mode,
             serial_time, parallel_time, speedup, json.dumps(summary)),
        )
        return cur.lastrowid


def list_runs(limit: int, offset: int, kind: str | None = None) -> tuple[list[dict], int]:
    where, args = ("WHERE kind = ?", [kind]) if kind else ("", [])
    with connect() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM runs {where}", args).fetchone()[0]
        rows = conn.execute(
            f"SELECT {COLUMNS} FROM runs {where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
            [*args, limit, offset],
        ).fetchall()
    return [_row(r) for r in rows], total


def get_run(run_id: int) -> dict | None:
    with connect() as conn:
        r = conn.execute(f"SELECT {COLUMNS} FROM runs WHERE id = ?", (run_id,)).fetchone()
    return _row(r) if r else None


def delete_run(run_id: int) -> bool:
    with connect() as conn:
        return conn.execute("DELETE FROM runs WHERE id = ?", (run_id,)).rowcount > 0


def record_run(kind: str, data: dict) -> dict:
    """Save an /api/analyze or /api/benchmark response and return it with `run_id` added.

    A DB failure is logged and yields run_id=None: history must never break the analysis itself.
    """
    try:
        if kind == "analyze":
            counts = Counter(r.get("label") for r in data.get("results", []))
            run_id = insert_run(
                "analyze", data.get("message_count", len(data.get("results", []))),
                data.get("processors", 1), "mpi" if data.get("mpi") else "serial",
                data.get("serial_time"), data.get("parallel_time"), data.get("speedup"),
                {"emotion_counts": dict(counts), "requested_mode": data.get("mode"),
                 "warning": data.get("warning")},
            )
        else:
            points = data.get("points", [])
            best = max(points, key=lambda p: p.get("speedup") or 0, default={})
            run_id = insert_run(
                "benchmark", data.get("message_count", 0),
                max((p.get("processors", 1) for p in points), default=1),
                "mpi" if any(p.get("mpi") for p in points) else "serial",
                data.get("serial_time"), best.get("parallel_time"), best.get("speedup"),
                {"points": points, "mpi_available": data.get("mpi_available")},
            )
    except Exception:
        log.exception("Failed to save %s run to history", kind)
        run_id = None
    data["run_id"] = run_id
    return data
