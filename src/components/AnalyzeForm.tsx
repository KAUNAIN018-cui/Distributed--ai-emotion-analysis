import { useEffect, useState, type FormEvent } from "react";
import { getBenchmarkMessages, getDefaultMessages, type Limits, type Mode } from "../api";
import { parseMessages, validateMessages } from "../lib";
import { Button, Notice } from "./ui";

export function AnalyzeForm({
  apiOnline,
  mpiAvailable,
  running,
  limits,
  onAnalyze,
}: {
  apiOnline: boolean;
  limits: Limits;
  mpiAvailable: boolean | null;
  running: boolean;
  onAnalyze: (messages: string[], processors: number, mode: Mode) => void;
}) {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("parallel");
  const [processors, setProcessors] = useState(4);
  const [sampleLoading, setSampleLoading] = useState<null | "default" | "benchmark">(null);
  const [error, setError] = useState<string | null>(null);

  const messages = parseMessages(text);
  const tooMany = messages.length > limits.max_messages;
  const maxProcs = limits.max_processes;
  const procs = Math.min(processors, maxProcs);

  const loadSample = async (kind: "default" | "benchmark") => {
    setSampleLoading(kind);
    setError(null);
    try {
      const msgs = kind === "default" ? await getDefaultMessages() : await getBenchmarkMessages(500);
      setText(msgs.join("\n"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load sample messages.");
    } finally {
      setSampleLoading(null);
    }
  };

  // Prefill the sample set once the API is reachable, unless the user has typed something.
  useEffect(() => {
    if (!apiOnline) return;
    let cancelled = false;
    getDefaultMessages()
      .then((m) => !cancelled && setText((t) => (t.trim() ? t : m.join("\n"))))
      .catch(() => {}); // the header already reports an unreachable API
    return () => {
      cancelled = true;
    };
  }, [apiOnline]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (running) return;
    const invalid = validateMessages(messages, limits);
    setError(invalid);
    if (!invalid) onAnalyze(messages, procs, mode);
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <label htmlFor="messages" className="text-sm font-medium text-ink">
            Messages
          </label>
          <span
            id="messages-count"
            className={`num text-xs ${tooMany ? "text-neg" : "text-muted"}`}
            aria-live="polite"
          >
            {messages.length.toLocaleString()} / {limits.max_messages.toLocaleString()}
          </span>
        </div>
        <textarea
          id="messages"
          aria-describedby="messages-help messages-count"
          className="h-56 w-full resize-y rounded-md border border-line-strong bg-surface p-3 font-mono text-[13px] leading-relaxed text-ink placeholder:text-faint focus:border-accent focus:outline-none focus-visible:outline-2"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) submit();
          }}
          placeholder={"One message per line, e.g.\nThe release went smoothly, great work!"}
          spellCheck={false}
        />
        <p id="messages-help" className="mt-1.5 text-xs text-muted">
          One message per line. Blank lines are ignored. Ctrl + Enter runs the analysis.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            onClick={() => loadSample("default")}
            disabled={sampleLoading !== null}
            busy={sampleLoading === "default"}
          >
            Load 12 sample messages
          </Button>
          <Button
            onClick={() => loadSample("benchmark")}
            disabled={sampleLoading !== null}
            busy={sampleLoading === "benchmark"}
          >
            Load 500 generated
          </Button>
          <Button onClick={() => setText("")} disabled={!text}>
            Clear
          </Button>
        </div>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Execution mode</legend>
        <div className="grid grid-cols-2 gap-1 rounded-md border border-line-strong bg-sunken p-1">
          {(
            [
              ["parallel", "Parallel (MPI)"],
              ["serial", "Serial"],
            ] as const
          ).map(([value, label]) => (
            <label
              key={value}
              className={`flex min-h-9 cursor-pointer items-center justify-center rounded px-3 text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                mode === value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <input
                type="radio"
                name="mode"
                value={value}
                checked={mode === value}
                onChange={() => setMode(value)}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>
        {mode === "parallel" && mpiAvailable === false && (
          <p className="mt-2 text-xs text-warn">
            mpiexec was not found on the server, so parallel runs fall back to a single process.
          </p>
        )}
      </fieldset>

      <div className={mode === "serial" ? "opacity-50" : ""}>
        <div className="mb-1.5 flex items-baseline justify-between">
          <label htmlFor="processors" className="text-sm font-medium text-ink">
            MPI processes
          </label>
          <output htmlFor="processors" className="num text-sm text-ink">
            {mode === "serial" ? 1 : procs}
          </output>
        </div>
        <input
          id="processors"
          type="range"
          min={1}
          max={maxProcs}
          step={1}
          value={procs}
          onChange={(e) => setProcessors(Number(e.target.value))}
          disabled={mode === "serial"}
          aria-describedby="processors-help"
          className="w-full accent-accent"
        />
        <div aria-hidden="true" className="num mt-0.5 flex justify-between text-[11px] text-faint">
          {Array.from({ length: maxProcs }, (_, i) => (
            <span key={i}>{i + 1}</span>
          ))}
        </div>
        <p id="processors-help" className="mt-1 text-xs text-muted">
          {mode === "serial"
            ? "Serial mode always uses one process."
            : "Number of ranks passed to mpiexec -n."}
        </p>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      <Button type="submit" variant="primary" className="w-full" disabled={running} busy={running}>
        {running ? "Analyzing…" : `Analyze ${messages.length ? messages.length.toLocaleString() + " " : ""}message${messages.length === 1 ? "" : "s"}`}
      </Button>
    </form>
  );
}
