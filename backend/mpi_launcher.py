"""Spawn MPI jobs via mpiexec and read JSON results; fall back to serial when MPI is unavailable."""

import importlib.util
import json
import logging
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from backend import settings
from core.serial_runner import run_serial

PROJECT_ROOT = Path(__file__).resolve().parent.parent
WINDOWS_MSMPI = Path(r"C:\Program Files\Microsoft MPI\Bin\mpiexec.exe")

log = logging.getLogger(__name__)
_mpi_slots = threading.BoundedSemaphore(settings.MAX_CONCURRENT_MPI_JOBS)


def find_mpiexec() -> str | None:
    """Return a usable mpiexec path, or None when MPI runs are impossible here.

    Needs both an mpiexec binary (MPIEXEC_PATH, PATH, or the default MS-MPI install)
    and the mpi4py package, since every rank imports it.
    """
    if importlib.util.find_spec("mpi4py") is None:
        return None
    if settings.MPIEXEC_PATH:
        return settings.MPIEXEC_PATH if Path(settings.MPIEXEC_PATH).is_file() else None
    found = shutil.which("mpiexec")
    if found:
        return found
    if WINDOWS_MSMPI.is_file():
        return str(WINDOWS_MSMPI)
    return None


def _serial_fallback(messages: list[str], warning: str) -> dict:
    data = run_serial(messages)
    data["mpi"] = False
    data["parallel_time"] = data["serial_time"]
    data["speedup"] = 1.0
    data["processors"] = 1
    data["warning"] = warning
    return data


def _last_line(text: str | None) -> str:
    lines = (text or "").strip().splitlines()
    return lines[-1][:200] if lines else ""


def _kill_tree(proc: subprocess.Popen) -> None:
    if os.name == "nt":
        proc.kill()  # MS-MPI tears down its ranks when mpiexec dies (checked on Windows 11)
    else:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass


def run_mpi_subprocess(messages: list[str], processors: int = 4) -> dict:
    """Run MPI analysis in a child process; fall back to in-process serial on any failure."""
    mpiexec = find_mpiexec()
    if not mpiexec:
        return _serial_fallback(messages, "MPI is not available on this server — ran serial fallback.")

    processors = max(1, min(processors, settings.MAX_PROCESSES))
    timeout = settings.MPI_TIMEOUT_SECONDS

    if not _mpi_slots.acquire(timeout=timeout):
        return _serial_fallback(messages, "MPI workers are busy — ran serial fallback.")
    try:
        with tempfile.TemporaryDirectory() as tmp:
            input_file = Path(tmp) / "input.json"
            output_file = Path(tmp) / "output.json"
            input_file.write_text(json.dumps({"messages": messages}), encoding="utf-8")

            # Argument list, no shell: message text never reaches a command line.
            cmd = [mpiexec, "-n", str(processors), sys.executable, "-m", "core.mpi_runner",
                   str(input_file), str(output_file)]
            try:
                proc = subprocess.Popen(
                    cmd,
                    cwd=str(PROJECT_ROOT),
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    env={**os.environ, "PYTHONPATH": str(PROJECT_ROOT)},
                    start_new_session=True,  # POSIX: own process group, so a timeout kills every rank
                )
            except OSError as exc:
                log.warning("Could not start mpiexec: %s", exc.__class__.__name__)
                return _serial_fallback(messages, "Could not start mpiexec — ran serial fallback.")
            try:
                _, stderr = proc.communicate(timeout=timeout)
            except subprocess.TimeoutExpired:
                _kill_tree(proc)
                proc.communicate()
                log.warning("MPI run timed out after %ss (processes=%d)", timeout, processors)
                return _serial_fallback(messages, f"MPI run timed out after {timeout}s — ran serial fallback.")

            if proc.returncode != 0 or not output_file.is_file():
                # Only the exit code and last stderr line are logged: never message text.
                log.warning("MPI run failed: exit code %s (processes=%d): %s",
                            proc.returncode, processors, _last_line(stderr))
                return _serial_fallback(
                    messages, f"MPI run failed (exit code {proc.returncode}) — ran serial fallback."
                )

            return json.loads(output_file.read_text(encoding="utf-8"))
    finally:
        _mpi_slots.release()
