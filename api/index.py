"""Vercel serverless entry: serves the FastAPI app at /api/* on the same domain as the frontend."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
# Vercel's filesystem is read-only except /tmp.
# shortcut: /tmp is per-instance, so history resets on cold starts; use a hosted DB for durable history.
os.environ.setdefault("DB_PATH", "/tmp/app.db")

from backend.app import app  # noqa: E402,F401
