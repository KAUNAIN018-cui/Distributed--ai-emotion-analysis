import { useCallback, useEffect, useState } from "react";
import { ApiError, deleteRun, listHistory, type Run, type RunKind, type RunPage } from "../api";
import { formatSeconds, LABELS } from "../lib";
import { Button, Card, LabelBadge, Notice, Spinner } from "./ui";

const PAGE_SIZE = 10;
const fmtDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function RunDetails({ run }: { run: Run }) {
  if (run.kind === "analyze") {
    const counts = run.summary.emotion_counts ?? {};
    return (
      <div className="space-y-2 text-xs text-muted">
        <div className="flex flex-wrap gap-2">
          {LABELS.map((l) => (
            <span key={l} className="flex items-center gap-1">
              <LabelBadge label={l} /> <span className="num text-ink">{counts[l] ?? 0}</span>
            </span>
          ))}
        </div>
        {run.summary.requested_mode === "parallel" && run.mode === "serial" && (
          <p className="text-warn">Parallel was requested but ran serially{run.summary.warning ? `: ${run.summary.warning}` : "."}</p>
        )}
      </div>
    );
  }
  const points = run.summary.points ?? [];
  return (
    <table className="num w-full max-w-md text-xs">
      <caption className="sr-only">Benchmark points for run {run.id}</caption>
      <thead className="text-muted">
        <tr>
          <th scope="col" className="py-1 text-left font-medium">Processes</th>
          <th scope="col" className="py-1 text-right font-medium">Parallel</th>
          <th scope="col" className="py-1 text-right font-medium">Speedup</th>
          <th scope="col" className="py-1 text-right font-medium">MPI</th>
        </tr>
      </thead>
      <tbody>
        {points.map((p, i) => (
          <tr key={i} className="border-t border-line">
            <th scope="row" className="py-1 text-left font-normal">{p.processors}</th>
            <td className="py-1 text-right">{formatSeconds(p.parallel_time)}</td>
            <td className="py-1 text-right text-ink">{p.speedup.toFixed(2)}×</td>
            <td className="py-1 text-right text-muted">{i === 0 ? "baseline" : p.mpi ? "yes" : "no"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function HistoryPanel({ refreshKey }: { refreshKey: number }) {
  const [kind, setKind] = useState<RunKind | undefined>();
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<RunPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPage(await listHistory(PAGE_SIZE, offset, kind));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load run history.");
    } finally {
      setLoading(false);
    }
  }, [offset, kind]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const remove = async (run: Run) => {
    if (!window.confirm(`Delete run #${run.id} from history? This cannot be undone.`)) return;
    setDeleting(run.id);
    setError(null);
    try {
      await deleteRun(run.id);
      // Step back a page if this removed the last row on it.
      if (page && page.items.length === 1 && offset > 0) setOffset(Math.max(0, offset - PAGE_SIZE));
      else await load();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) await load(); // already gone: drop the stale row
      setError(e instanceof Error ? e.message : "Could not delete the run.");
    } finally {
      setDeleting(null);
    }
  };

  const total = page?.total ?? 0;
  const filters: Array<[RunKind | undefined, string]> = [
    [undefined, "All"],
    ["analyze", "Analyses"],
    ["benchmark", "Benchmarks"],
  ];

  return (
    <Card
      id="history"
      title="Run history"
      description="Saved by the backend after every analysis and benchmark (timings and sentiment counts; individual messages are not stored)."
      actions={
        <Button onClick={() => void load()} disabled={loading} busy={loading} className="min-h-9">
          Refresh
        </Button>
      }
    >
      <div role="group" aria-label="Filter runs" className="mb-3 flex flex-wrap gap-1.5">
        {filters.map(([k, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              setOffset(0);
            }}
            className={`min-h-8 rounded-md border px-3 text-xs font-medium ${
              kind === k ? "border-ink bg-ink text-white" : "border-line-strong text-muted hover:text-ink"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {!page && loading && (
        <p className="flex items-center gap-2 py-6 text-sm text-muted">
          <Spinner /> Loading history…
        </p>
      )}

      {page && page.items.length === 0 && (
        <p className="rounded-md border border-dashed border-line-strong px-4 py-8 text-center text-sm text-muted">
          {kind ? `No ${kind === "analyze" ? "analyses" : "benchmarks"} saved yet.` : "No runs saved yet. Run an analysis or a benchmark and it will appear here."}
        </p>
      )}

      {page && page.items.length > 0 && (
        <div className={`overflow-x-auto rounded-md border border-line ${loading ? "opacity-60" : ""}`}>
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Saved runs, newest first</caption>
            <thead className="bg-sunken text-xs text-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">Run</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">When</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Type</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Messages</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Processes</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Parallel time</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Speedup</th>
                <th scope="col" className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            {page.items.map((run) => (
              <tbody key={run.id} className="border-t border-line">
                <tr>
                  <th scope="row" className="num px-3 py-2 text-left font-medium text-ink">#{run.id}</th>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{fmtDate.format(new Date(run.created_at))}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {run.kind === "analyze" ? "Analysis" : "Benchmark"}
                    <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[11px] ${run.mode === "mpi" ? "bg-accent-soft text-accent" : "bg-sunken text-muted"}`}>
                      {run.mode === "mpi" ? "MPI" : "serial"}
                    </span>
                  </td>
                  <td className="num px-3 py-2 text-right">{run.message_count.toLocaleString()}</td>
                  <td className="num px-3 py-2 text-right">{run.kind === "benchmark" ? `up to ${run.process_count}` : run.process_count}</td>
                  <td className="num px-3 py-2 text-right">{run.parallel_time == null ? "—" : formatSeconds(run.parallel_time)}</td>
                  <td className="num px-3 py-2 text-right font-semibold text-ink">
                    {run.speedup == null ? "—" : `${run.speedup.toFixed(2)}×`}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1.5">
                      <Button
                        className="min-h-8 px-2.5 text-xs"
                        aria-expanded={open === run.id}
                        aria-controls={`run-${run.id}`}
                        onClick={() => setOpen(open === run.id ? null : run.id)}
                      >
                        {open === run.id ? "Hide" : "Details"}
                      </Button>
                      <Button
                        className="min-h-8 px-2.5 text-xs hover:text-neg"
                        aria-label={`Delete run ${run.id}`}
                        onClick={() => void remove(run)}
                        disabled={deleting === run.id}
                        busy={deleting === run.id}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
                {open === run.id && (
                  <tr id={`run-${run.id}`}>
                    <td colSpan={8} className="bg-paper/60 px-3 py-3">
                      <RunDetails run={run} />
                    </td>
                  </tr>
                )}
              </tbody>
            ))}
          </table>
        </div>
      )}

      {total > PAGE_SIZE && (
        <nav aria-label="History pages" className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span className="num">
            {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
          </span>
          <div className="flex gap-1.5">
            <Button className="min-h-8 px-3" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
              Newer
            </Button>
            <Button className="min-h-8 px-3" disabled={offset + PAGE_SIZE >= total || loading} onClick={() => setOffset(offset + PAGE_SIZE)}>
              Older
            </Button>
          </div>
        </nav>
      )}
    </Card>
  );
}
