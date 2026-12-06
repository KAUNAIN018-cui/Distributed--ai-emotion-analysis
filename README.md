# Distributed AI Emotion Analysis System

[![CI](https://github.com/KAUNAIN018-cui/Distributed--ai-emotion-analysis/actions/workflows/ci.yml/badge.svg)](https://github.com/KAUNAIN018-cui/Distributed--ai-emotion-analysis/actions/workflows/ci.yml)

A full-stack app that classifies short text messages as **Positive, Negative or Neutral** and compares a
**serial** run against a **parallel MPI** run, with speedup, per-processor timelines and a scalability benchmark.
Built for a Parallel & Distributed Computing course, then extended with a REST API, run history and CI.

> **Live demo:** https://distributed-ai-emotion-analysis-sys.vercel.app (Vercel, serial mode: serverless hosts have no MPI, and run history lives in `/tmp` so it resets on cold starts. Run locally for parallel MPI.)

## The problem

Sentiment analysis over many messages is "embarrassingly parallel": each message can be scored on its own.
This project measures when splitting that work across MPI processes actually pays off, and when process
start-up, barriers and gathering results cost more than they save. It shows the answer visually instead of
as a single number.

## Features

- **Emotion detection** with [VADER](https://github.com/cjhutto/vaderSentiment): compound score ≥ 0.05 is Positive,
  ≤ −0.05 is Negative, otherwise Neutral (`core/emotion.py`).
- **Serial vs parallel execution.** Parallel mode launches `mpiexec -n N python -m core.mpi_runner`; messages are
  split round-robin (`messages[rank::size]`) and gathered on rank 0 (`core/mpi_runner.py`).
- **Automatic serial fallback** when MPI is missing, fails or times out; the response carries a `warning`.
- **Processing timelines**: Gantt-style views of one CPU vs N ranks (`core/timeline.py`).
- **Scalability benchmark** across several processor counts, with a speedup chart.
- **Run history** saved to SQLite, with list / view / delete endpoints (`backend/db.py`, `backend/history.py`).
- **Configurable limits** (max processes, messages, message length, MPI timeout, concurrent MPI jobs) via env vars.
- **CLI demos**: `serial.py` (serial baseline) and `main.py` (MPI run that saves `performance_chart.png`).

## Tech stack

| Layer | Tech |
|-------|------|
| Frontend | React 19, TypeScript, Vite 6, Tailwind CSS 4 |
| API | FastAPI, Pydantic, Uvicorn |
| Compute | Python, mpi4py, MPI (`mpiexec`: MS-MPI on Windows, Open MPI on Linux), VADER |
| Storage | SQLite (Python standard library `sqlite3`) |
| Tooling | pytest, `tsc` type-check, GitHub Actions, Docker |

## Architecture

```mermaid
flowchart LR
  UI["React dashboard<br/>(src/)"] -->|"REST /api/*"| API["FastAPI<br/>backend/app.py"]
  API --> SER["Serial runner<br/>core/serial_runner.py"]
  API --> LAUNCH["MPI launcher<br/>backend/mpi_launcher.py"]
  LAUNCH -->|"mpiexec -n N"| R0["rank 0"]
  LAUNCH --> R1["rank 1"]
  LAUNCH --> RN["rank N-1"]
  R0 & R1 & RN --> VADER["VADER<br/>core/emotion.py"]
  SER --> VADER
  R1 & RN -->|"comm.gather"| R0
  API --> TL["Timelines<br/>core/timeline.py"]
  API --> DB[("SQLite<br/>data/app.db")]
```

The API passes messages to MPI through a temporary JSON file, never on the command line, and reads the
result file written by rank 0.

## Folder structure

```
backend/          FastAPI app, MPI launcher, settings, SQLite history
core/             Emotion detection, serial and MPI runners, timeline builder, sample messages
src/              React + TypeScript dashboard
tests/            pytest suite
main.py           CLI: MPI run + performance chart
serial.py         CLI: serial baseline
start.bat         Windows: start API and UI together
Dockerfile        Backend image (includes Open MPI)
render.yaml       Render blueprint for the API
vercel.json       Vercel config for the frontend
```

## Local setup

Requirements: Python 3.10+, Node.js 18+, and an MPI runtime for real parallel runs
([Microsoft MPI](https://learn.microsoft.com/en-us/message-passing-interface/microsoft-mpi) on Windows,
`openmpi-bin libopenmpi-dev` on Debian/Ubuntu). Without MPI the app still runs, in serial fallback.
Python dependencies are split: `requirements.txt` (API only, serial mode), `requirements-mpi.txt`
(adds mpi4py and the CLI's matplotlib/colorama) and `requirements-dev.txt` (adds pytest, httpx).
Building mpi4py on Linux needs the MPI development headers.

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements-mpi.txt -r requirements-dev.txt
npm install
```

Run (two terminals):

```powershell
npm run api
```

```powershell
npm run dev
```

UI: http://localhost:3000 · API docs (Swagger): http://127.0.0.1:8000/docs. On Windows, `start.bat` starts both.

CLI only:

```powershell
python serial.py
```

```powershell
mpiexec -n 4 python main.py
```

## Environment variables

See [`.env.example`](.env.example). All are optional locally.

| Variable | Used by | Default | Purpose |
|----------|---------|---------|---------|
| `VITE_API_URL` | frontend (build time) | `/api` (Vite proxy) | Full API base including `/api`, e.g. `https://your-api.onrender.com/api` |
| `CORS_ORIGINS` | backend | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated allowed origins |
| `DB_PATH` | backend | `data/app.db` | SQLite file for run history |
| `MPIEXEC_PATH` | backend | auto-detect | Explicit `mpiexec` binary |
| `MAX_PROCESSES` | backend | `8` | Max MPI ranks per run |
| `MAX_MESSAGES` | backend | `5000` | Max messages per request |
| `MAX_MESSAGE_LENGTH` | backend | `2000` | Max characters per message |
| `MAX_BENCHMARK_MESSAGES` | backend | `2000` | Max messages in a benchmark |
| `MPI_TIMEOUT_SECONDS` | backend | `60` | Kill an MPI run after this long, then fall back to serial |
| `MAX_CONCURRENT_MPI_JOBS` | backend | `2` | MPI runs allowed at the same time |
| `PORT` | Docker / Render | `8000` | Port uvicorn listens on |

## API reference

Interactive docs are served at `/docs`. Summary:

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Status, whether MPI is available, and the active limits |
| GET | `/api/messages/default` | The 12 sample messages |
| GET | `/api/messages/benchmark?count=500` | Generated mixed messages |
| POST | `/api/analyze/one` | Body `{"text": "..."}` → label, emoji, compound and raw VADER scores |
| POST | `/api/analyze` | Body `{"messages": [...], "processors": 4, "mode": "serial" \| "parallel"}` → results, times, speedup, timelines, `run_id` |
| GET | `/api/benchmark?count=500&processor_counts=1,2,4` | Serial time plus one parallel point per processor count; saved to history |
| GET | `/api/history?limit=20&offset=0&kind=analyze` | Paginated saved runs (`kind`: `analyze` or `benchmark`) |
| GET | `/api/history/{id}` | One saved run |
| DELETE | `/api/history/{id}` | Delete a saved run (204) |

Example:

```bash
curl -X POST http://127.0.0.1:8000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"messages": ["I am happy", "I hate this"], "processors": 2, "mode": "parallel"}'
```

## Testing

```powershell
pip install -r requirements-dev.txt
pytest
```

```powershell
npm run lint
```

```powershell
npm run build
```

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs the same three commands on every push and pull request. CI installs no MPI, so tests cover the serial path and fallback.

## Deployment

Not deployed yet. The configs are ready; these steps need your own accounts.

**Backend on Render (Docker)**
1. Push the repo to GitHub.
2. In Render: **New → Blueprint**, pick the repo. Render reads `render.yaml` and builds the `Dockerfile`.
3. When asked, set `CORS_ORIGINS` to your Vercel URL (you can update it after step 7).
4. Wait for the deploy; check `https://<service>.onrender.com/api/health`.

**Frontend on Vercel**
5. In Vercel: **Add New → Project**, import the same repo. The framework preset is Vite; `vercel.json` sets build and output.
6. Add env var `VITE_API_URL = https://<service>.onrender.com/api` (Production and Preview).
7. Deploy, then put the resulting `https://<project>.vercel.app` into Render's `CORS_ORIGINS` and redeploy the API.

Notes: the Docker image installs Open MPI, so parallel mode can run in the container; on a small instance the
speedup will be limited by the CPUs Render gives you. Render's free tier has an ephemeral disk, so the SQLite
history resets on each deploy and restart. Free services also sleep when idle, so the first request is slow.
The Docker build was not tested locally (Docker isn't installed on the dev machine), so the first Render build is its first real run.

## Why parallel is not always faster

Speedup = serial time ÷ parallel time. Each VADER call is very cheap, so with a handful of messages the cost of
starting MPI processes, the barriers and the gather dominates and speedup can be below 1×. Larger message sets
(the 500-message benchmark) give each rank enough work for the overhead to matter less. Results depend on the machine.

## Future work

- Auth for history deletion before a public deployment (see [SECURITY_REVIEW.md](SECURITY_REVIEW.md))
- Persistent database (e.g. Postgres) instead of SQLite on an ephemeral disk
- A heavier model (e.g. a transformer) where per-message cost makes parallelism pay off sooner
- Multi-node MPI runs on a real cluster
- Keep a pool of MPI workers running instead of starting a new `mpiexec` per request

## License

[MIT](LICENSE)
