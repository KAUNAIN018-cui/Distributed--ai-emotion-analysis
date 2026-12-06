import type { AnalyzeResult } from "../api";
import { formatSeconds } from "../lib";
import { Notice } from "./ui";

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-md border border-line bg-paper/60 px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-0.5 text-xl font-semibold text-ink">{value}</dd>
      {hint && <dd className="mt-0.5 text-[11px] text-faint">{hint}</dd>}
    </div>
  );
}

export function RunSummary({ result }: { result: AnalyzeResult }) {
  const usedMpi = result.mode === "parallel" && result.mpi === true;
  const rows = [
    { label: "Serial", value: result.serial_time, color: "bg-serial" },
    { label: usedMpi ? `Parallel (${result.processors} ranks)` : "Parallel", value: result.parallel_time, color: "bg-accent" },
  ];
  const max = Math.max(result.serial_time, result.parallel_time, 1e-12);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded bg-sunken px-2 py-0.5 font-medium text-ink">
          {result.mode === "serial" ? "Serial run" : "Parallel run"}
        </span>
        {result.mode === "parallel" && (
          <span
            className={`rounded px-2 py-0.5 font-medium ${usedMpi ? "bg-accent-soft text-accent" : "bg-warn-soft text-warn"}`}
          >
            {usedMpi ? "Executed with MPI" : "MPI not used (serial fallback)"}
          </span>
        )}
      </div>

      {result.warning && <Notice tone="warn">{result.warning}</Notice>}

      <dl className={`grid grid-cols-2 gap-2 ${result.mode === "parallel" ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
        {result.mode === "parallel" ? (
          <>
            <Metric label="Speedup" value={`${result.speedup.toFixed(2)}×`} hint="serial ÷ parallel" />
            <Metric
              label="Efficiency"
              value={`${((result.speedup / Math.max(result.processors, 1)) * 100).toFixed(0)}%`}
              hint="speedup ÷ processes"
            />
          </>
        ) : (
          <Metric label="Time" value={formatSeconds(result.serial_time)} hint="single process" />
        )}
        <Metric label="Processes" value={String(result.processors)} />
        <Metric label="Messages" value={result.message_count.toLocaleString()} />
      </dl>

      {result.mode === "parallel" && (
        <figure>
          <figcaption className="mb-2 text-sm font-medium text-ink">Wall-clock time</figcaption>
          <div className="space-y-2.5">
            {rows.map((row) => (
              <div key={row.label}>
                <div className="mb-1 flex justify-between text-xs text-muted">
                  <span>{row.label}</span>
                  <span className="num text-ink">{formatSeconds(row.value)}</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-sm bg-sunken">
                  <div
                    className={`h-full rounded-sm ${row.color} transition-[width] duration-500`}
                    style={{ width: `${(row.value / max) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          {usedMpi && result.speedup < 1 && (
            <p className="mt-3 text-xs text-muted">
              Parallel was slower here: with only {result.message_count.toLocaleString()} messages, MPI synchronisation
              and gathering cost more than the work saved. Larger inputs give each rank enough work to outweigh it.
            </p>
          )}
          <p className="mt-2 text-[11px] text-faint">
            {usedMpi
              ? "Both timings are measured inside the MPI job (serial re-run on rank 0); process launch overhead is excluded."
              : "No MPI job ran, so the parallel time equals the serial time."}
          </p>
        </figure>
      )}
      {result.mode === "serial" && (
        <p className="text-sm text-muted">Switch to parallel mode to compare this against MPI.</p>
      )}
    </div>
  );
}
