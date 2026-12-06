"""Serial (single-process) emotion analysis."""

import time

from core.emotion import detect_emotion


def run_serial(messages: list[str]) -> dict:
    """Analyze all messages on one process and return timing + results."""
    start = time.perf_counter()
    results = []
    for msg in messages:
        t0 = time.perf_counter()
        emotion = detect_emotion(msg)
        results.append({
            "message": msg,
            "emotion": emotion["display"],
            "label": emotion["label"],
            "compound": emotion["compound"],
            "time": time.perf_counter() - t0,
            "rank": 0,
        })
    elapsed = time.perf_counter() - start
    return {
        "results": results,
        "serial_time": elapsed,
        "message_count": len(messages),
    }
