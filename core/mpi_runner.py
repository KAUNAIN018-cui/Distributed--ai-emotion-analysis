"""MPI parallel emotion analysis. Run: mpiexec -n N python -m core.mpi_runner in.json out.json"""

import json
import sys
import time

from mpi4py import MPI

from core.emotion import detect_emotion
from core.serial_runner import run_serial


def run_mpi(messages: list[str], processors: int | None = None) -> dict:
    """Distribute messages across MPI ranks and gather results on rank 0."""
    comm = MPI.COMM_WORLD
    rank = comm.Get_rank()
    size = comm.Get_size()

    if processors is not None and rank == 0 and size != processors:
        print(f"Note: launched with {size} ranks (requested {processors})", file=sys.stderr)

    comm.Barrier()
    p_start = time.perf_counter()

    local_messages = messages[rank::size]
    local_results = []
    for local_i, msg in enumerate(local_messages):
        t0 = time.perf_counter()
        emotion = detect_emotion(msg)
        local_results.append({
            "index": rank + local_i * size,
            "rank": rank,
            "message": msg,
            "emotion": emotion["display"],
            "label": emotion["label"],
            "compound": emotion["compound"],
            "time": time.perf_counter() - t0,
        })

    gathered = comm.gather(local_results, root=0)
    comm.Barrier()
    parallel_time = time.perf_counter() - p_start

    if rank != 0:
        return {}

    flat = [item for sublist in gathered for item in sublist]
    flat.sort(key=lambda r: r.get("index", r["rank"]))

    serial_data = run_serial(messages)
    serial_time = serial_data["serial_time"]
    speedup = serial_time / parallel_time if parallel_time > 0 else 0.0

    return {
        "results": flat,
        "parallel_time": parallel_time,
        "serial_time": serial_time,
        "speedup": round(speedup, 4),
        "processors": size,
        "message_count": len(messages),
        "mpi": True,
    }


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: mpiexec -n N python -m core.mpi_runner <input.json> [output.json]", file=sys.stderr)
        sys.exit(1)

    input_path = sys.argv[1]
    output_path = sys.argv[2] if len(sys.argv) > 2 else None

    with open(input_path, encoding="utf-8") as f:
        payload = json.load(f)

    messages = payload.get("messages", [])
    result = run_mpi(messages)

    if MPI.COMM_WORLD.Get_rank() == 0:
        if output_path:
            with open(output_path, "w", encoding="utf-8") as f:
                json.dump(result, f, indent=2)
        else:
            print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
