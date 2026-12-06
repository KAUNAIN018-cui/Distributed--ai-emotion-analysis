"""Runtime settings, read once at import from environment variables."""

import os


def _int(name: str, default: int, minimum: int = 1) -> int:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be an integer, got {raw!r}") from exc
    if value < minimum:
        raise RuntimeError(f"{name} must be >= {minimum}, got {value}")
    return value


# Comma-separated list of allowed browser origins, e.g. "https://my-app.vercel.app".
CORS_ORIGINS = [
    o.strip()
    for o in os.environ.get("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]
# Explicit mpiexec binary; when unset it is looked up on PATH and the default MS-MPI location.
MPIEXEC_PATH = os.environ.get("MPIEXEC_PATH", "").strip() or None
MAX_PROCESSES = _int("MAX_PROCESSES", 8)
MPI_TIMEOUT_SECONDS = _int("MPI_TIMEOUT_SECONDS", 60)
MAX_CONCURRENT_MPI_JOBS = _int("MAX_CONCURRENT_MPI_JOBS", 2)
MAX_MESSAGES = _int("MAX_MESSAGES", 5000)
MAX_MESSAGE_LENGTH = _int("MAX_MESSAGE_LENGTH", 2000)
# Bounds CPU per request: VADER costs ~6 ms per 1,000 chars, so 200k chars is ~1-2 s of work.
MAX_TOTAL_CHARS = _int("MAX_TOTAL_CHARS", 200_000)
MAX_BENCHMARK_MESSAGES = _int("MAX_BENCHMARK_MESSAGES", 2000, minimum=12)
