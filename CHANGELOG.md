# Changelog

Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]
### Added
- SQLite run history with `/api/history` list, view and delete endpoints.
- Env-configurable limits: `MAX_PROCESSES`, `MAX_MESSAGES`, `MAX_MESSAGE_LENGTH`, `MAX_BENCHMARK_MESSAGES`, `MPI_TIMEOUT_SECONDS`, `MAX_CONCURRENT_MPI_JOBS`, `MPIEXEC_PATH`.
- `CORS_ORIGINS` and `VITE_API_URL` for split frontend/backend deployment.
- pytest suite, GitHub Actions CI, Dockerfile, `render.yaml`, `vercel.json`.
- `SECURITY_REVIEW.md`, `CONTRIBUTING.md`, MIT `LICENSE`.

### Changed
- Python dependencies pinned and split into `requirements.txt` (API), `requirements-mpi.txt` and `requirements-dev.txt`.
- MPI runs now have a timeout and a concurrency limit, and fall back to serial on failure.
- README rewritten with architecture, API reference and deployment steps.

## [1.0.0]
### Added
- Course project: VADER emotion detection, serial and MPI (mpi4py) runners, FastAPI backend,
  React dashboard with timelines and a scalability benchmark, CLI demos.
