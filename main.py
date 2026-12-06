"""CLI: MPI parallel emotion analysis with terminal output and chart."""

import os
import sys
import colorama
import matplotlib.pyplot as plt
from colorama import Fore
from mpi4py import MPI

from core.messages import DEFAULT_MESSAGES
from core.mpi_runner import run_mpi

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")

colorama.init(autoreset=True)


def main() -> None:
    messages = DEFAULT_MESSAGES
    comm = MPI.COMM_WORLD
    rank = comm.Get_rank()
    size = comm.Get_size()

    if rank == 0:
        print(f"{Fore.CYAN}{'=' * 48}")
        print(f"{Fore.CYAN}  DISTRIBUTED AI EMOTION ANALYSIS SYSTEM")
        print(f"{Fore.CYAN}  VADER sentiment · {size} MPI process(es)")
        print(f"{Fore.CYAN}{'=' * 48}\n")

    result = run_mpi(messages)

    if rank == 0 and result:
        for res in result["results"]:
            rank_label = f"{Fore.YELLOW}[Processor {res['rank']}]"
            emotion = res["emotion"]
            if "Positive" in emotion:
                emotion_colored = f"{Fore.GREEN}{emotion}"
            elif "Negative" in emotion:
                emotion_colored = f"{Fore.RED}{emotion}"
            else:
                emotion_colored = f"{Fore.WHITE}{emotion}"
            print(
                f"{rank_label} \"{res['message']}\" -> "
                f"{emotion_colored} ({res['time']:.6f}s)"
            )

        parallel_time = result["parallel_time"]
        serial_time = result["serial_time"]
        speedup = result["speedup"]

        print(f"\n{'-' * 48}")
        print(f"{Fore.MAGENTA}Parallel time: {parallel_time:.6f}s")
        print(f"{Fore.MAGENTA}Serial time:   {serial_time:.6f}s")
        print(f"{Fore.MAGENTA}Speedup:       {speedup:.3f}x")
        print(f"{'-' * 48}\n")

        print(f"{Fore.CYAN}┌──────────────────────────────────┐")
        print(f"{Fore.CYAN}│     PERFORMANCE SUMMARY          │")
        print(f"{Fore.CYAN}├────────────────┬─────────────────┤")
        print(f"{Fore.CYAN}│ Serial Time    │ {serial_time:15.6f} s │")
        print(f"{Fore.CYAN}│ Parallel Time  │ {parallel_time:15.6f} s │")
        print(f"{Fore.CYAN}│ Processors     │ {size:15d} │")
        print(f"{Fore.CYAN}│ Speedup        │ {speedup:15.3f} │")
        print(f"{Fore.CYAN}└────────────────┴─────────────────┘")

        print(f"\n{Fore.GREEN}Generating performance_chart.png ...")
        plt.style.use("ggplot")
        fig, ax = plt.subplots(figsize=(8, 6))
        labels = ["Serial", "Parallel"]
        times = [serial_time, parallel_time]
        bars = ax.bar(labels, times, color=["#3498db", "#e74c3c"])
        ax.set_ylabel("Time (seconds)")
        ax.set_title("Execution Time: Serial vs Parallel (VADER + MPI)")
        for bar in bars:
            h = bar.get_height()
            ax.annotate(
                f"{h:.4f}s",
                xy=(bar.get_x() + bar.get_width() / 2, h),
                xytext=(0, 3),
                textcoords="offset points",
                ha="center",
                va="bottom",
            )
        ax.text(
            0.5, 0.95, f"Speedup: {speedup:.2f}x",
            transform=ax.transAxes, ha="center", fontsize=12,
            bbox=dict(facecolor="white", alpha=0.5),
        )
        plt.savefig("performance_chart.png", dpi=120, bbox_inches="tight")
        print(f"{Fore.GREEN}Saved performance_chart.png")
        try:
            plt.show()
        except Exception as exc:
            print(f"Note: plt.show() blocked ({exc})")


if __name__ == "__main__":
    main()
