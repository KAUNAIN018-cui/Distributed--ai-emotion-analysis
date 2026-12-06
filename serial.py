"""CLI: serial-only baseline for comparison."""

import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")

from core.messages import DEFAULT_MESSAGES
from core.serial_runner import run_serial


def main() -> None:
    print("=" * 48)
    print("  SERIAL EMOTION ANALYSIS (VADER)")
    print("=" * 48)
    print()

    data = run_serial(DEFAULT_MESSAGES)
    for res in data["results"]:
        print(f'"{res["message"]}" -> {res["emotion"]} ({res["time"]:.6f}s)')

    print("\n" + "-" * 48)
    print(f"Total serial time: {data['serial_time']:.6f} seconds")
    print("=" * 48)


if __name__ == "__main__":
    main()
