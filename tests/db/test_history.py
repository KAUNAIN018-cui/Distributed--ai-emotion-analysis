"""History API tests against a throwaway SQLite file (DB_PATH points at tmp_path)."""

import pytest
from fastapi.testclient import TestClient

from backend.app import app
from backend.db import record_run


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    return TestClient(app)


def test_analyze_saves_run_and_crud(client):
    res = client.post("/api/analyze", json={"messages": ["I love this", "I hate this"], "mode": "serial"})
    assert res.status_code == 200
    run_id = res.json()["run_id"]
    assert isinstance(run_id, int)

    run = client.get(f"/api/history/{run_id}").json()
    assert run["kind"] == "analyze" and run["mode"] == "serial"
    assert run["message_count"] == 2 and run["process_count"] == 1
    assert sum(run["summary"]["emotion_counts"].values()) == 2

    assert client.delete(f"/api/history/{run_id}").status_code == 204
    assert client.get(f"/api/history/{run_id}").status_code == 404
    assert client.delete(f"/api/history/{run_id}").status_code == 404


def test_list_filter_and_pagination(client):
    for _ in range(3):
        record_run("analyze", {"results": [{"label": "Positive"}], "message_count": 1, "processors": 1})
    bench = record_run("benchmark", {"message_count": 12, "serial_time": 0.2, "points": [
        {"processors": 1, "parallel_time": 0.2, "speedup": 1.0, "mpi": False},
        {"processors": 4, "parallel_time": 0.1, "speedup": 2.0, "mpi": True},
    ]})

    body = client.get("/api/history").json()
    assert body["total"] == 4 and body["items"][0]["id"] == bench["run_id"]  # newest first

    b = client.get("/api/history", params={"kind": "benchmark"}).json()
    assert b["total"] == 1
    item = b["items"][0]
    assert (item["mode"], item["process_count"], item["speedup"]) == ("mpi", 4, 2.0)

    page = client.get("/api/history", params={"kind": "analyze", "limit": 2, "offset": 2}).json()
    assert page["total"] == 3 and len(page["items"]) == 1


@pytest.mark.parametrize("url", [
    "/api/history?kind=bogus", "/api/history?limit=0", "/api/history?limit=101",
    "/api/history?offset=-1", "/api/history/0", "/api/history/abc",
])
def test_invalid_input_rejected(client, url):
    assert client.get(url).status_code == 422


def test_db_failure_does_not_break_response(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path))  # a directory: sqlite cannot open it
    assert record_run("analyze", {"results": []})["run_id"] is None
