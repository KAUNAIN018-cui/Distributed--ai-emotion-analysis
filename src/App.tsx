import { useCallback, useEffect, useState, type ReactNode } from "react";
import { analyze, API_BASE, getHealth, type AnalyzeResult, type Health, type Mode } from "./api";
import { AnalyzeForm } from "./components/AnalyzeForm";
import { BenchmarkPanel } from "./components/BenchmarkPanel";
import { HistoryPanel } from "./components/HistoryPanel";
import { EmotionChart } from "./components/EmotionChart";
import { ProcessingTimeline } from "./components/ProcessingTimeline";
import { ResultsTable } from "./components/ResultsTable";
import { RunSummary } from "./components/RunSummary";
import { Button, Card, Notice, Spinner } from "./components/ui";
import { DEFAULT_LIMITS } from "./lib";

type HealthState = { status: "checking" } | { status: "online"; health: Health } | { status: "offline"; error: string };

function StatusPill({ tone, children }: { tone: "ok" | "warn" | "bad" | "idle"; children: ReactNode }) {
  const dot = { ok: "bg-pos", warn: "bg-amber-500", bad: "bg-neg", idle: "bg-faint" }[tone];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink">
      <span aria-hidden="true" className={`size-1.5 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

export default function App() {
  const [health, setHealth] = useState<HealthState>({ status: "checking" });
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const bumpHistory = useCallback(() => setHistoryVersion((v) => v + 1), []);

  const checkHealth = useCallback(async () => {
    setHealth({ status: "checking" });
    try {
      setHealth({ status: "online", health: await getHealth() });
      bumpHistory();
    } catch (e) {
      setHealth({ status: "offline", error: e instanceof Error ? e.message : "API unreachable" });
    }
  }, [bumpHistory]);

  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);

  const mpiAvailable = health.status === "online" ? health.health.mpi_available : null;
  const limits = { ...DEFAULT_LIMITS, ...(health.status === "online" ? health.health.limits : {}) };

  const onAnalyze = async (messages: string[], processors: number, mode: Mode) => {
    setRunning(true);
    setError(null);
    try {
      setResult(await analyze(messages, processors, mode));
      if (health.status !== "online") void checkHealth();
      else bumpHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded focus:bg-surface focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">Distributed AI Emotion Analysis System</h1>
            <p className="text-sm text-muted">VADER sentiment scoring, distributed across MPI processes with mpi4py</p>
          </div>
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            {health.status === "checking" && (
              <StatusPill tone="idle">
                <Spinner /> Checking API…
              </StatusPill>
            )}
            {health.status === "online" && (
              <>
                <StatusPill tone="ok">API online</StatusPill>
                <StatusPill tone={health.health.mpi_available ? "ok" : "warn"}>
                  {health.health.mpi_available ? "MPI available" : "MPI not found"}
                </StatusPill>
              </>
            )}
            {health.status === "offline" && <StatusPill tone="bad">API offline</StatusPill>}
          </div>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:py-8">
        {health.status === "offline" && (
          <Notice
            tone="error"
            action={
              <Button onClick={checkHealth} className="min-h-8 px-3">
                Retry
              </Button>
            }
          >
            {health.error} Start it with <code className="font-mono">npm run api</code>
            {API_BASE === "/api" ? " (the Vite dev server proxies /api to it)." : "."}
          </Notice>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Card id="input" title="Analyze messages" description="Score each message with VADER, serially or split across MPI ranks.">
            <AnalyzeForm
              apiOnline={health.status === "online"}
              mpiAvailable={mpiAvailable}
              running={running}
              limits={limits}
              onAnalyze={onAnalyze}
            />
          </Card>

          <Card
            id="summary"
            title="Run summary"
            description={result ? `${result.message_count.toLocaleString()} messages analyzed` : undefined}
            className={running ? "opacity-60 transition-opacity" : ""}
          >
            <div aria-live="polite" aria-busy={running}>
              {error && (
                <div className="mb-4">
                  <Notice tone="error">{error}</Notice>
                </div>
              )}
              {running && !result && (
                <p className="flex items-center gap-2 py-10 text-sm text-muted">
                  <Spinner /> Running analysis…
                </p>
              )}
              {result ? (
                <div className="space-y-6">
                  <RunSummary result={result} />
                  <div className="border-t border-line pt-5">
                    <h3 className="mb-3 text-sm font-medium text-ink">Sentiment distribution</h3>
                    <EmotionChart results={result.results} />
                  </div>
                </div>
              ) : (
                !running && (
                  <div className="rounded-md border border-dashed border-line-strong px-4 py-12 text-center">
                    <p className="text-sm font-medium text-ink">No run yet</p>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
                      Run an analysis to see timings, speedup, the sentiment mix and a per-rank processing timeline.
                    </p>
                  </div>
                )
              )}
            </div>
          </Card>
        </div>

        {result?.serial_timeline && result.parallel_timeline && (
          <Card
            id="timeline"
            title="Processing timeline"
            description={result.mode === "parallel" ? "How the same messages flow through one process versus several MPI ranks. Block widths are measured per-message times." : "Messages processed one after another on a single process. Block widths are measured per-message times."}
          >
            <div className={`grid gap-4 ${result.mode === "parallel" ? "xl:grid-cols-2" : ""}`}>
              <ProcessingTimeline title="Serial pipeline" data={result.serial_timeline} />
              {result.mode === "parallel" && (
                <ProcessingTimeline
                  title={result.mpi ? "Parallel pipeline (MPI)" : "Parallel pipeline (serial fallback)"}
                  data={result.parallel_timeline}
                />
              )}
            </div>
          </Card>
        )}

        {result && (
          <Card id="results" title="Per-message results" description="Compound score from VADER; ≥ 0.05 is positive, ≤ −0.05 is negative.">
            <ResultsTable key={result.results.length + result.serial_time} results={result.results} showRank={result.mode === "parallel"} />
          </Card>
        )}

        <BenchmarkPanel mpiAvailable={mpiAvailable} limits={limits} onComplete={bumpHistory} />

        <HistoryPanel refreshKey={historyVersion} />
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-8 text-xs text-faint sm:px-6">
        FastAPI + mpi4py backend · React + TypeScript frontend · API: <code className="font-mono">{API_BASE}</code>
      </footer>
    </div>
  );
}
