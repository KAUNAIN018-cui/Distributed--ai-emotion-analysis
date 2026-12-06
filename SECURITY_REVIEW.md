# Security Review

Date: 2026-12-06. Scope: `backend/`, `core/`, `src/`, root scripts and config, as they stood on that date.
Method: manual read of every source file plus a pattern search for keys, tokens, passwords, `.env` files,
`shell=True`, `eval`, `innerHTML` and `dangerouslySetInnerHTML`. Dependencies were not scanned for CVEs.

## Summary

No hard-coded secrets, API keys, tokens, `.env` files or personal data were found. Nothing needs rotating.
The app has no authentication and no secrets of its own. The real risks are about running it on a
public host: CORS, resource exhaustion from MPI process spawning, and some information leaks.

| # | Severity | Finding | Owner |
|---|----------|---------|-------|
| 1 | Mitigated | Unauthenticated endpoints spawn MPI processes | backend |
| 2 | Resolved | No per-message length limit on `POST /api/analyze` | backend |
| 3 | Resolved | CORS origins were hard-coded to localhost, with `allow_credentials=True` | backend |
| 4 | Low | `/api/health` returns the server's `mpiexec` file path | backend |
| 5 | Resolved | MPI failure warnings echoed raw `stderr` to the client | backend |
| 6 | Resolved | Python dependencies were unpinned | backend |
| 10 | Medium | `DELETE /api/history/{id}` is unauthenticated | database/backend |
| 7 | Resolved | Frontend API base was hard-coded to `/api` | frontend |
| 8 | Pass | Subprocess use is safe (argument list, no shell) | – |
| 9 | Pass | No XSS sinks in the React code | – |

## Status update (same day)
The backend session fixed several findings while this review was in progress (`backend/settings.py`,
`backend/app.py`, `backend/mpi_launcher.py`): processes capped by `MAX_PROCESSES` (default 8), an MPI timeout
(`MPI_TIMEOUT_SECONDS`), at most `MAX_CONCURRENT_MPI_JOBS` (default 2) concurrent MPI runs, per-message length
limit `MAX_MESSAGE_LENGTH`, `CORS_ORIGINS` env var with `allow_credentials=False`, and generic warning text with
stderr only logged server-side. Dependencies are now pinned. Still open: 4 (path in `/api/health`) and 10 (unauthenticated DELETE).
Finding 1 is mitigated, not closed: there is still no auth or rate limit, so many cheap serial requests can still load the server.
The original text of each finding follows.

## Findings

### 1. Process spawning is a denial-of-service vector (Medium)
`backend/mpi_launcher.py` runs `mpiexec -n <processors>` with up to 32 processes per call.
`POST /api/analyze` allows `processors` up to 32, and `GET /api/benchmark` runs one MPI job per entry in
`processor_counts` (each clamped to 32, deduplicated, so up to 32 jobs in one request). There is no auth or rate limit.
On a small cloud instance (Render free tier is 0.1 CPU / 512 MB) a few concurrent requests can exhaust it.

Fix: cap processors at `os.cpu_count()` (or an env var such as `MAX_PROCESSORS`), cap the number of entries in
`processor_counts` (for example 4), and add a `timeout=` to `subprocess.run` so a hung `mpiexec` cannot block a worker forever.

### 2. No per-message length limit (Medium)
`AnalyzeRequest.messages` is `list[str]` with `max_length=5000` items, but each string is unbounded.
A single request can carry a very large body. `SingleTextRequest.text` is already capped at 5000.

Fix: `messages: list[Annotated[str, StringConstraints(max_length=1000)]]` (or similar), and consider a total body size limit.

### 3. CORS (Medium, deployment blocker)
`backend/app.py` allows only `http://localhost:3000` and `http://127.0.0.1:3000`, with `allow_credentials=True`.
A Vercel-hosted frontend on another origin will be blocked. The API uses no cookies, so credentials are not needed.

Fix: read origins from an env var, for example `CORS_ORIGINS` (comma-separated), default to the localhost pair,
and set `allow_credentials=False`. Never use `"*"` together with credentials. Restrict `allow_methods` to `GET, POST`.

### 4. Path disclosure in `/api/health` (Low)
Returns `mpi_path`, which is a filesystem path on the server (for example `C:\Program Files\Microsoft MPI\Bin\mpiexec.exe`).
Fix: drop `mpi_path` from the response, or return it only when a debug env var is set. Check the frontend does not use it first.

### 5. Raw stderr in API responses (Low)
When MPI fails, `warning` contains `proc.stderr`, which can include paths, hostnames or tracebacks.
Fix: log stderr on the server and return a generic message such as `"MPI run failed; ran serial fallback"`.

### 6. Unpinned dependencies (Low)
`requirements.txt` has no versions, so builds are not reproducible and a breaking release can land silently.
`package-lock.json` already pins the frontend. Fix: pin versions (`pip freeze` from a working venv, trimmed to direct deps).
`matplotlib` and `colorama` are only used by the CLI (`main.py`); splitting them out would slim the server image.

### 10. Anyone can delete history (Medium, once deployed)
`backend/history.py` exposes `DELETE /api/history/{run_id}` with no auth. On a public deployment any visitor can wipe
saved runs. SQL is parameterized throughout `backend/db.py` (the f-strings only splice constant column lists and a fixed
`WHERE kind = ?`), so there is no SQL injection. Fix: gate DELETE behind an admin token env var, or disable it in production.
Also note Render's free-tier disk is ephemeral, so `data/app.db` is lost on every redeploy.

### 7. API base in the frontend (Resolved during review)
`src/api.ts` originally hard-coded `/api`. The frontend session changed it to read `VITE_API_URL` (full base including `/api`),
falling back to the dev proxy.

### 8. Subprocess use (Pass)
`subprocess.run` gets an argument list, not a shell string; user messages are written to a temp JSON file, never
placed on the command line. `processors` is an int clamped to 1–32. No command injection path found.

### 9. XSS (Pass)
No `dangerouslySetInnerHTML`, `innerHTML` or `eval` in `src/`. User messages are rendered as React text nodes, which are escaped.

## Not covered
- Dependency CVE scan (`pip-audit`, `npm audit`) was not run.
- The SQLite layer was reviewed as first written (finding 10); later edits are not covered. `data/*.db` is git-ignored.
