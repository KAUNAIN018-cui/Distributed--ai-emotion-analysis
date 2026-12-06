"""Build Gantt-style timelines for serial vs MPI processing visualization."""

TIMELINE_CAP = 24
SYNC_DURATION_RATIO = 0.02


def _cap_results(results: list[dict]) -> tuple[list[dict], bool]:
    if len(results) <= TIMELINE_CAP:
        return results, False
    step = max(1, len(results) // TIMELINE_CAP)
    sampled = [results[i] for i in range(0, len(results), step)][:TIMELINE_CAP]
    return sampled, True


def build_serial_timeline(results: list[dict]) -> dict:
    """One CPU processes messages one after another."""
    items, truncated = _cap_results(results)
    blocks: list[dict] = []
    t = 0.0

    blocks.append({
        "phase": "init",
        "label": "Load & prepare messages",
        "start": 0.0,
        "end": 0.0,
        "rank": 0,
    })

    for i, row in enumerate(items):
        dur = max(row.get("time", 0.0), 1e-9)
        blocks.append({
            "phase": "compute",
            "label": f"Message {i + 1}",
            "message": (row.get("message") or "")[:48],
            "emotion": row.get("label", ""),
            "start": t,
            "end": t + dur,
            "rank": 0,
        })
        t += dur

    blocks.append({
        "phase": "done",
        "label": "Complete",
        "start": t,
        "end": t,
        "rank": 0,
    })

    return {
        "mode": "serial",
        "processors": 1,
        "span": t,
        "blocks": blocks,
        "truncated": truncated,
        "description": "One process handles every message in order on a single CPU.",
    }


def build_parallel_timeline(
    results: list[dict],
    processors: int,
    wall_time: float,
) -> dict:
    """Multiple ranks process subsets concurrently; gather at the end."""
    items, truncated = _cap_results(results)
    by_rank: dict[int, list[dict]] = {}
    for row in items:
        by_rank.setdefault(row.get("rank", 0), []).append(row)

    blocks: list[dict] = []
    sync_w = max(wall_time * SYNC_DURATION_RATIO, 1e-6)

    blocks.append({
        "phase": "sync",
        "label": "MPI init & barrier",
        "start": 0.0,
        "end": sync_w,
        "rank": -1,
    })

    rank_cursor = {r: sync_w for r in range(processors)}
    for rank in sorted(by_rank):
        for i, row in enumerate(sorted(by_rank[rank], key=lambda x: x.get("index", 0))):
            dur = max(row.get("time", 0.0), 1e-9)
            start = rank_cursor[rank]
            end = start + dur
            blocks.append({
                "phase": "compute",
                "label": f"P{rank} · msg {i + 1}",
                "message": (row.get("message") or "")[:48],
                "emotion": row.get("label", ""),
                "start": start,
                "end": end,
                "rank": rank,
            })
            rank_cursor[rank] = end

    compute_end = max(rank_cursor.values()) if rank_cursor else sync_w
    blocks.append({
        "phase": "gather",
        "label": "Gather results → rank 0",
        "start": compute_end,
        "end": compute_end + sync_w,
        "rank": -1,
    })

    span = max(wall_time, compute_end + sync_w)

    return {
        "mode": "parallel",
        "processors": processors,
        "span": span,
        "blocks": blocks,
        "truncated": truncated,
        "description": (
            f"Messages split round-robin across {processors} MPI ranks; "
            "each rank works in parallel, then rank 0 collects results."
        ),
    }


def attach_timelines(payload: dict, mode: str) -> dict:
    """Add serial_timeline and parallel_timeline to an analyze response."""
    results = payload.get("results") or []
    processors = payload.get("processors", 1)
    parallel_time = payload.get("parallel_time", 0.0)
    serial_time = payload.get("serial_time", 0.0)

    payload["serial_timeline"] = build_serial_timeline(results)
    if mode == "serial":
        payload["parallel_timeline"] = build_parallel_timeline(results, 1, serial_time)
    else:
        payload["parallel_timeline"] = build_parallel_timeline(
            results, processors, parallel_time
        )
    return payload
