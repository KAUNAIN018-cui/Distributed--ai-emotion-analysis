"""FastAPI server — REST API for the React dashboard."""

import logging
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from backend import settings
from backend.db import record_run
from backend.history import router as history_router
from backend.mpi_launcher import find_mpiexec, run_mpi_subprocess
from core.emotion import detect_emotion
from core.messages import DEFAULT_MESSAGES, generate_benchmark_messages
from core.serial_runner import run_serial
from core.timeline import attach_timelines

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

app = FastAPI(
    title="Distributed AI Emotion Analysis API",
    description="Serial and MPI-backed sentiment analysis (VADER + mpi4py)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,  # the API uses no cookies or auth headers
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)
app.include_router(history_router)


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, exc: RequestValidationError):
    # Same shape as FastAPI's default, minus `input`/`ctx`, so rejected payloads are never echoed back.
    errors = [{"type": e["type"], "loc": list(e["loc"]), "msg": e["msg"]} for e in exc.errors()]
    return JSONResponse(status_code=422, content={"detail": errors})

Message = Annotated[str, Field(max_length=settings.MAX_MESSAGE_LENGTH)]


class AnalyzeRequest(BaseModel):
    messages: list[Message] = Field(..., min_length=1, max_length=settings.MAX_MESSAGES)
    processors: int = Field(4, ge=1, le=settings.MAX_PROCESSES)
    mode: Literal["serial", "parallel"] = "parallel"

    @field_validator("messages")
    @classmethod
    def _total_size(cls, messages: list[str]) -> list[str]:
        if sum(map(len, messages)) > settings.MAX_TOTAL_CHARS:
            raise ValueError(f"messages may total at most {settings.MAX_TOTAL_CHARS} characters")
        return messages


class SingleTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=settings.MAX_MESSAGE_LENGTH)


@app.get("/api/health")
def health():
    mpi_path = find_mpiexec()
    return {
        "status": "ok",
        "mpi_available": mpi_path is not None,
        "mpi_path": mpi_path,
        "execution_mode": "mpi" if mpi_path else "serial-only",
        "limits": {
            "max_processes": settings.MAX_PROCESSES,
            "max_messages": settings.MAX_MESSAGES,
            "max_message_length": settings.MAX_MESSAGE_LENGTH,
            "max_total_chars": settings.MAX_TOTAL_CHARS,
            "max_benchmark_messages": settings.MAX_BENCHMARK_MESSAGES,
            "mpi_timeout_seconds": settings.MPI_TIMEOUT_SECONDS,
        },
    }


@app.get("/api/messages/default")
def default_messages():
    return {"messages": DEFAULT_MESSAGES}


@app.get("/api/messages/benchmark")
def benchmark_messages(count: int = Query(500, ge=1, le=settings.MAX_MESSAGES)):
    return {"messages": generate_benchmark_messages(count), "count": count}


@app.post("/api/analyze/one")
def analyze_one(body: SingleTextRequest):
    emotion = detect_emotion(body.text)
    return {"message": body.text, **emotion}


@app.post("/api/analyze")
def analyze(body: AnalyzeRequest):
    messages = [m.strip() for m in body.messages if m.strip()]
    if not messages:
        raise HTTPException(status_code=400, detail="No valid messages provided")

    if body.mode == "serial":
        data = run_serial(messages)
        data["mpi"] = False
        data["parallel_time"] = data["serial_time"]
        data["speedup"] = 1.0
        data["processors"] = 1
        data["mode"] = "serial"
        return record_run("analyze", attach_timelines(data, "serial"))

    data = run_mpi_subprocess(messages, processors=body.processors)
    data["mode"] = "parallel"
    return record_run("analyze", attach_timelines(data, "parallel"))


@app.get("/api/benchmark")
def benchmark(
    count: int = Query(500, ge=12, le=settings.MAX_BENCHMARK_MESSAGES),
    processor_counts: str = Query("1,2,4", max_length=200),
):
    """Run serial + parallel timings for several processor counts."""
    try:
        counts = sorted({int(x) for x in processor_counts.split(",") if x.strip()})
    except ValueError as exc:
        raise HTTPException(
            status_code=400, detail="processor_counts must be comma-separated integers, e.g. 1,2,4"
        ) from exc
    if not counts or counts[0] < 1 or counts[-1] > settings.MAX_PROCESSES:
        raise HTTPException(
            status_code=400,
            detail=f"processor_counts must be between 1 and {settings.MAX_PROCESSES}",
        )

    messages = generate_benchmark_messages(count)
    serial_data = run_serial(messages)
    serial_time = serial_data["serial_time"]

    points = []
    for n in counts:
        if n == 1:
            points.append({
                "processors": 1,
                "parallel_time": serial_time,
                "serial_time": serial_time,
                "speedup": 1.0,
                "mpi": False,
            })
        else:
            par = run_mpi_subprocess(messages, processors=n)
            parallel_time = par.get("parallel_time", 0)
            points.append({
                "processors": par.get("processors", n),
                "parallel_time": parallel_time,
                "serial_time": serial_time,
                # Against the shared baseline so the row's three numbers agree.
                "speedup": round(serial_time / parallel_time, 4) if parallel_time > 0 else 0.0,
                "mpi": par.get("mpi", False),
                "warning": par.get("warning"),
            })

    return record_run("benchmark", {
        "message_count": len(messages),
        "serial_time": serial_time,
        "points": points,
        "mpi_available": find_mpiexec() is not None,
    })
