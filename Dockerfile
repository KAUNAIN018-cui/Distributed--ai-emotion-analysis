# Backend API image (FastAPI + VADER, with Open MPI so parallel mode works).
# If MPI fails at runtime the API falls back to serial and returns a warning.
FROM python:3.12-slim-bookworm

RUN apt-get update \
 && apt-get install -y --no-install-recommends openmpi-bin libopenmpi-dev build-essential \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt requirements-mpi.txt ./
RUN pip install --no-cache-dir -r requirements-mpi.txt

COPY backend ./backend
COPY core ./core

# Open MPI refuses to run as root and to start more ranks than cores; allow oversubscription on small instances.
RUN useradd --create-home app && mkdir -p /app/data && chown -R app /app
USER app
ENV PYTHONUNBUFFERED=1 \
    OMPI_MCA_rmaps_base_oversubscribe=1 \
    PORT=8000

EXPOSE 8000
CMD ["sh", "-c", "uvicorn backend.app:app --host 0.0.0.0 --port ${PORT}"]
