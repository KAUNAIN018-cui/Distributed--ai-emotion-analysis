import { useState } from "react";
import { runBenchmark, type BenchmarkResult, type Limits } from "../api";
import { formatSeconds } from "../lib";
import { LineChart } from "./ScalabilityChart";
import { Button, Card, Notice } from "./ui";

const ALL_COUNTS = [200, 500, 1000, 2000];
const ALL_PROCS = [1, 2, 4, 8];

export function BenchmarkPanel({
  mpiAvailable,
  limits,
  onComplete,
}: {
  mpiAvailable: boolean | null;
  limits: Limits;
  onComplete: () => void;
}) {
  const COUNTS = ALL_COUNTS.filter((c) => c <= limits.max_benchmark_messages);
  const PROCS = ALL_PROCS.filter((p) => p <= limits.max_processes);
  const [count, setCount] = useState(500);
  const [selected, setProcs] = useState<number[]>(ALL_PROCS);
  const procs = selected.filter((p) => PROCS.includes(p));
  const [data, setData] = useState<(BenchmarkResult & { requested: number[] }) | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setRunning(true);
    setError(null);
    try {
      const result = await runBenchmark(Math.min(count, limits.max_benchmark_messages), procs);
      setData({ ...result, requested: procs });
      onComplete();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Benchmark failed.");
    } finally {
      setRunning(false);
    }
  };

  const toggle = (p: number) =>
    setProcs((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p].sort((a, b) => a - b)));

  // On MPI fallback the API reports processors=1, so label rows by the count we requested
  // (points come back in the same sorted order) and don't present serial-vs-serial as speedup.
  const rows = (data?.points ?? []).map((p, i) => {
    const requested = data?.requested[i] ?? p.processors;
    return { ...p, requested, fallback: requested > 1 && !p.mpi };
  });
  const points = rows.filter((r) => !r.fallback);
  const warnings = [...new Set(rows.map((p) => p.warning).filter((w): w is string => !!w))];

  return (
    <Card
      id="benchmark"
      title="Scalability benchmark"
      description="Runs the same generated workload serially and with each selected number of MPI processes, then compares wall-clock time."
    >
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div>
          <label htmlFor="bench-count" className="mb-1.5 block text-sm font-medium text-ink">
            Messages
          </label>
          <select
            id="bench-count"
            value={Math.min(count, limits.max_benchmark_messages)}
            onChange={(e) => setCount(Number(e.target.value))}
            className="num min-h-10 rounded-md border border-line-strong bg-surface px-3 text-sm text-ink"
          >
            {COUNTS.map((c) => (
              <option key={c} value={c}>
                {c.toLocaleString()}
              </option>
            ))}
          </select>
        </div>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink">Process counts</legend>
          <div className="flex gap-1.5">
            {PROCS.map((p) => (
              <label
                key={p}
                className={`num flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-md border px-3 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                  procs.includes(p) ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-muted"
                }`}
              >
                <input type="checkbox" className="sr-only" checked={procs.includes(p)} onChange={() => toggle(p)} />
                {p}
              </label>
            ))}
          </div>
        </fieldset>
        <Button variant="primary" onClick={run} disabled={running || !procs.length} busy={running}>
          {running ? "Running benchmark…" : "Run benchmark"}
        </Button>
      </div>
      {!procs.length && <p className="mt-2 text-xs text-neg">Select at least one process count.</p>}
      {mpiAvailable === false && (
        <p className="mt-3 text-xs text-warn">
          mpiexec was not found on the server: multi-process points run serially, so no speedup can be measured.
        </p>
      )}
      {running && (
        <p className="mt-3 text-xs text-muted" role="status">
          Launching one MPI job per process count; this can take several seconds.
        </p>
      )}

      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {data && !running && (
        <div className="mt-6 space-y-6">
          {warnings.map((w) => (
            <Notice key={w} tone="warn">
              {w}
            </Notice>
          ))}
          {points.length < 2 && (
            <p className="text-sm text-muted">
              Nothing to chart: no multi-process point ran on MPI. The table lists what did run.
            </p>
          )}
          {points.length >= 2 && <div className="grid gap-6 md:grid-cols-2">
            <LineChart
              title="Wall-clock time"
              xValues={points.map((p) => p.requested)}
              formatY={formatSeconds}
              series={[
                { name: "Serial", values: points.map((p) => p.serial_time), stroke: "var(--color-serial)" },
                { name: "Parallel", values: points.map((p) => p.parallel_time), stroke: "var(--color-accent)" },
              ]}
            />
            <LineChart
              title="Speedup"
              xValues={points.map((p) => p.requested)}
              formatY={(v) => `${Number(v.toPrecision(3))}×`}
              series={[
                { name: "Measured", values: points.map((p) => p.speedup), stroke: "var(--color-accent)" },
                { name: "Ideal (linear)", values: points.map((p) => p.requested), stroke: "var(--color-faint)", dashed: true },
              ]}
            />
          </div>}
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[30rem] text-sm">
              <caption className="sr-only">
                Benchmark results for {data.message_count.toLocaleString()} messages
              </caption>
              <thead className="bg-sunken text-xs text-muted">
                <tr>
                  {["Processes", "Serial", "Parallel", "Speedup", "Efficiency", "Ran on MPI"].map((h, i) => (
                    <th key={h} scope="col" className={`px-3 py-2 font-medium ${i ? "text-right" : "text-left"}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="num">
                {rows.map((p, i) => (
                  <tr key={i} className="border-t border-line">
                    <th scope="row" className="px-3 py-2 text-left font-medium text-ink">{p.requested}</th>
                    <td className="px-3 py-2 text-right">{formatSeconds(p.serial_time)}</td>
                    <td className="px-3 py-2 text-right">{formatSeconds(p.parallel_time)}</td>
                    <td className="px-3 py-2 text-right font-semibold text-ink">{p.fallback ? "—" : `${p.speedup.toFixed(2)}×`}</td>
                    <td className="px-3 py-2 text-right">{p.fallback ? "—" : `${((p.speedup / p.requested) * 100).toFixed(0)}%`}</td>
                    <td className="px-3 py-2 text-right text-muted">
                      {p.requested === 1 ? "n/a (baseline)" : p.mpi ? "yes" : "no (ran serially)"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-faint">
            {data.message_count.toLocaleString()} generated messages. The 1-process row is the serial baseline. Parallel times
            are measured inside each MPI job and exclude process launch overhead.
          </p>
        </div>
      )}
      {!data && !running && !error && (
        <p className="mt-6 rounded-md border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
          No benchmark yet. Choose a workload and run it to chart real timings from this machine.
        </p>
      )}
    </Card>
  );
}
