"""Core logic: VADER emotion labels, serial runner, message generator, timeline builders."""

import pytest

from core.emotion import detect_emotion
from core.messages import DEFAULT_MESSAGES, generate_benchmark_messages
from core.serial_runner import run_serial
from core.timeline import TIMELINE_CAP, attach_timelines, build_parallel_timeline, build_serial_timeline


@pytest.mark.parametrize(
    "text,label",
    [
        ("I love this", "Positive"),
        ("Today is amazing", "Positive"),
        ("I hate this", "Negative"),
        ("I feel terrible", "Negative"),
        ("The meeting is at 3pm", "Neutral"),
        ("The sky is blue", "Neutral"),
    ],
)
def test_detect_emotion_labels(text, label):
    result = detect_emotion(text)
    assert result["label"] == label
    assert result["display"] == f"{result['emoji']} {label}"


def test_detect_emotion_thresholds_match_compound():
    for text in DEFAULT_MESSAGES:
        r = detect_emotion(text)
        c = r["compound"]
        expected = "Positive" if c >= 0.05 else "Negative" if c <= -0.05 else "Neutral"
        assert r["label"] == expected
        assert set(r["scores"]) == {"neg", "neu", "pos", "compound"}


def test_generate_benchmark_messages():
    assert generate_benchmark_messages(0) == []
    msgs = generate_benchmark_messages(30)
    assert len(msgs) == 30
    labels = {detect_emotion(m)["label"] for m in msgs}
    assert labels == {"Positive", "Negative", "Neutral"}


def test_run_serial_keeps_order_and_counts():
    data = run_serial(["I love this", "I hate this"])
    assert data["message_count"] == 2
    assert [r["label"] for r in data["results"]] == ["Positive", "Negative"]
    assert all(r["rank"] == 0 for r in data["results"])
    assert data["serial_time"] >= sum(r["time"] for r in data["results"]) * 0.5


def _rows(n, ranks=1):
    return [{"message": f"m{i}", "label": "Neutral", "time": 0.001, "rank": i % ranks, "index": i} for i in range(n)]


def test_serial_timeline_is_sequential():
    tl = build_serial_timeline(_rows(5))
    compute = [b for b in tl["blocks"] if b["phase"] == "compute"]
    assert len(compute) == 5 and not tl["truncated"]
    for a, b in zip(compute, compute[1:]):
        assert b["start"] == pytest.approx(a["end"])
    assert tl["span"] == pytest.approx(0.005)
    assert tl["blocks"][0]["phase"] == "init" and tl["blocks"][-1]["phase"] == "done"


def test_timeline_caps_long_inputs():
    tl = build_serial_timeline(_rows(TIMELINE_CAP * 3))
    assert tl["truncated"]
    assert len([b for b in tl["blocks"] if b["phase"] == "compute"]) == TIMELINE_CAP


def test_parallel_timeline_runs_ranks_concurrently():
    tl = build_parallel_timeline(_rows(8, ranks=4), processors=4, wall_time=0.01)
    compute = [b for b in tl["blocks"] if b["phase"] == "compute"]
    assert {b["rank"] for b in compute} == {0, 1, 2, 3}
    sync = tl["blocks"][0]
    assert sync["phase"] == "sync"
    # Every rank starts right after the barrier, not after the previous rank.
    firsts = {}
    for b in compute:
        firsts.setdefault(b["rank"], b["start"])
    assert all(s == pytest.approx(sync["end"]) for s in firsts.values())
    assert tl["blocks"][-1]["phase"] == "gather"
    assert tl["span"] >= 0.01


def test_attach_timelines_serial_mode_uses_one_rank():
    payload = {"results": _rows(3), "processors": 1, "serial_time": 0.003, "parallel_time": 0.003}
    out = attach_timelines(payload, "serial")
    assert out["serial_timeline"]["mode"] == "serial"
    assert out["parallel_timeline"]["processors"] == 1
