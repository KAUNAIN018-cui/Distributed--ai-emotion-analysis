"""API endpoints via TestClient. The real-MPI test is skipped when mpiexec/mpi4py are missing."""

import subprocess

import pytest
from fastapi.testclient import TestClient

from backend import mpi_launcher, settings
from backend.app import app

HAS_MPI = mpi_launcher.find_mpiexec() is not None


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    return TestClient(app)


@pytest.fixture
def no_mpi(monkeypatch):
    monkeypatch.setattr(mpi_launcher, "find_mpiexec", lambda: None)
    monkeypatch.setattr("backend.app.find_mpiexec", lambda: None)


def test_health_reports_limits(client):
    body = client.get("/api/health").json()
    assert body["status"] == "ok"
    assert body["execution_mode"] == ("mpi" if body["mpi_available"] else "serial-only")
    assert body["limits"]["max_processes"] == settings.MAX_PROCESSES


def test_health_serial_only_without_mpi(client, no_mpi):
    body = client.get("/api/health").json()
    assert body["mpi_available"] is False and body["mpi_path"] is None
    assert body["execution_mode"] == "serial-only"


def test_default_and_benchmark_messages(client):
    assert len(client.get("/api/messages/default").json()["messages"]) == 12
    body = client.get("/api/messages/benchmark?count=7").json()
    assert body["count"] == 7 and len(body["messages"]) == 7
    assert client.get("/api/messages/benchmark?count=0").status_code == 422


def test_analyze_one(client):
    body = client.post("/api/analyze/one", json={"text": "I love this"}).json()
    assert body["label"] == "Positive" and body["message"] == "I love this"
    assert client.post("/api/analyze/one", json={"text": ""}).status_code == 422
    too_long = "a" * (settings.MAX_MESSAGE_LENGTH + 1)
    assert client.post("/api/analyze/one", json={"text": too_long}).status_code == 422


def test_analyze_serial(client):
    res = client.post("/api/analyze", json={"messages": ["I love this", " ", "I hate this"], "mode": "serial"})
    assert res.status_code == 200
    body = res.json()
    assert body["mode"] == "serial" and body["mpi"] is False and body["processors"] == 1
    assert [r["label"] for r in body["results"]] == ["Positive", "Negative"]
    assert body["serial_timeline"]["mode"] == "serial"
    assert body["parallel_timeline"]["mode"] == "parallel"


@pytest.mark.parametrize(
    "payload",
    [
        {"messages": []},
        {"messages": ["ok"], "processors": 0},
        {"messages": ["ok"], "processors": settings.MAX_PROCESSES + 1},
        {"messages": ["ok"], "mode": "gpu"},
        {"messages": ["a" * (settings.MAX_MESSAGE_LENGTH + 1)]},
        {"messages": ["x"] * (settings.MAX_MESSAGES + 1)},
        {"messages": ["a" * settings.MAX_MESSAGE_LENGTH] * (settings.MAX_TOTAL_CHARS // settings.MAX_MESSAGE_LENGTH + 1)},
        {"messages": "not a list"},
    ],
)
def test_analyze_rejects_bad_input(client, payload):
    res = client.post("/api/analyze", json=payload)
    assert res.status_code == 422
    assert all(set(e) == {"type", "loc", "msg"} for e in res.json()["detail"])  # input not echoed


def test_analyze_blank_messages_is_400(client):
    res = client.post("/api/analyze", json={"messages": ["  ", ""]})
    assert res.status_code == 400
    assert res.json()["detail"] == "No valid messages provided"


def test_analyze_parallel_falls_back_without_mpi(client, no_mpi):
    body = client.post("/api/analyze", json={"messages": ["I love this", "I hate this"], "processors": 4}).json()
    assert body["mode"] == "parallel" and body["mpi"] is False and body["processors"] == 1
    assert "serial fallback" in body["warning"]
    assert len(body["results"]) == 2


class FakePopen:
    """Stands in for mpiexec: either hangs past the timeout or exits with an error."""

    def __init__(self, cmd, hang=False, returncode=3, **kwargs):
        assert isinstance(cmd, list) and not kwargs.get("shell")
        self.cmd, self.hang, self.returncode, self.pid, self.killed = cmd, hang, returncode, 0, False

    def communicate(self, timeout=None):
        if self.hang and not self.killed:
            raise subprocess.TimeoutExpired(self.cmd, timeout)
        return "", "Traceback: secret C:\\path"

    def kill(self):
        self.killed = True


def test_mpi_timeout_kills_and_falls_back(monkeypatch):
    procs = []
    monkeypatch.setattr(mpi_launcher, "find_mpiexec", lambda: "mpiexec")
    monkeypatch.setattr(mpi_launcher.subprocess, "Popen",
                        lambda cmd, **kw: procs.append(FakePopen(cmd, hang=True, **kw)) or procs[-1])
    monkeypatch.setattr(mpi_launcher, "_kill_tree", lambda p: p.kill())
    data = mpi_launcher.run_mpi_subprocess(["I love this"], processors=2)
    assert data["mpi"] is False and "timed out" in data["warning"]
    assert procs[0].killed


def test_mpi_failure_warning_hides_stderr(monkeypatch):
    monkeypatch.setattr(mpi_launcher, "find_mpiexec", lambda: "mpiexec")
    monkeypatch.setattr(mpi_launcher.subprocess, "Popen", lambda cmd, **kw: FakePopen(cmd, **kw))
    data = mpi_launcher.run_mpi_subprocess(["I love this"], processors=2)
    assert data["warning"] == "MPI run failed (exit code 3) — ran serial fallback."


def test_benchmark_serial_only(client, no_mpi):
    body = client.get("/api/benchmark?count=24&processor_counts=1,2").json()
    assert body["message_count"] == 24 and body["mpi_available"] is False
    assert [p["processors"] for p in body["points"]] == [1, 1]
    for p in body["points"]:
        assert p["speedup"] == pytest.approx(round(p["serial_time"] / p["parallel_time"], 4))


@pytest.mark.parametrize(
    "query",
    [
        "processor_counts=abc",
        "processor_counts=",
        "processor_counts=0,2",
        f"processor_counts=1,{settings.MAX_PROCESSES + 1}",
        "count=5",
        f"count={settings.MAX_BENCHMARK_MESSAGES + 1}",
    ],
)
def test_benchmark_rejects_bad_input(client, query):
    assert client.get(f"/api/benchmark?{query}").status_code in (400, 422)


def test_cors_allows_only_configured_origins(client):
    allowed = settings.CORS_ORIGINS[0]
    ok = client.options("/api/analyze", headers={"Origin": allowed, "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("access-control-allow-origin") == allowed
    bad = client.options("/api/analyze", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in bad.headers


@pytest.mark.skipif(not HAS_MPI, reason="mpiexec or mpi4py not installed")
def test_analyze_parallel_real_mpi(client):
    msgs = ["I love this", "I hate this", "The sky is blue", "Today is amazing"]
    body = client.post("/api/analyze", json={"messages": msgs, "processors": 2}).json()
    assert body["mpi"] is True, body.get("warning")
    assert body["processors"] == 2
    assert {r["rank"] for r in body["results"]} == {0, 1}
    assert [r["message"] for r in body["results"]] == msgs
