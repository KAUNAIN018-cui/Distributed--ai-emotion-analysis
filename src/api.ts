// Typed client for the FastAPI backend (backend/app.py).
// Base URL: VITE_API_URL (e.g. "http://127.0.0.1:8000/api"); defaults to the Vite dev proxy at "/api".
export const API_BASE = (import.meta.env.VITE_API_URL || "/api").replace(/\/+$/, "");

export type Label = "Positive" | "Negative" | "Neutral";
export type Mode = "serial" | "parallel";

export type TimelineBlock = {
  phase: "init" | "sync" | "compute" | "gather" | "done" | string;
  label: string;
  start: number;
  end: number;
  rank: number;
  message?: string;
  emotion?: string;
};

export type TimelineData = {
  mode: string;
  processors: number;
  span: number;
  blocks: TimelineBlock[];
  truncated?: boolean;
  description?: string;
};

export type MessageResult = {
  message: string;
  emotion: string;
  label: Label | string;
  compound: number;
  time: number;
  rank: number;
  index?: number;
};

export type AnalyzeResult = {
  results: MessageResult[];
  serial_time: number;
  parallel_time: number;
  speedup: number;
  processors: number;
  message_count: number;
  mpi?: boolean;
  mode?: Mode;
  warning?: string;
  serial_timeline?: TimelineData;
  parallel_timeline?: TimelineData;
  /** History row id; null if saving failed. Absent on backends without history. */
  run_id?: number | null;
};

export type Limits = {
  max_processes: number;
  max_messages: number;
  max_message_length: number;
  max_total_chars: number;
  max_benchmark_messages: number;
};

export type Health = {
  status: string;
  mpi_available: boolean;
  limits?: Partial<Limits>;
};

export type BenchmarkPoint = {
  processors: number;
  parallel_time: number;
  serial_time: number;
  speedup: number;
  mpi?: boolean;
  warning?: string | null;
};

export type BenchmarkResult = {
  message_count: number;
  serial_time: number;
  points: BenchmarkPoint[];
  mpi_available: boolean;
  run_id?: number | null;
};

export type RunKind = "analyze" | "benchmark";

/** A saved run from /api/history (backend/db.py). Per-message results are not stored. */
export type Run = {
  id: number;
  kind: RunKind;
  created_at: string;
  message_count: number;
  process_count: number;
  /** What actually ran: an MPI fallback is recorded as serial. */
  mode: "serial" | "mpi";
  serial_time: number | null;
  parallel_time: number | null;
  speedup: number | null;
  summary: {
    emotion_counts?: Record<string, number>;
    requested_mode?: Mode;
    warning?: string | null;
    points?: BenchmarkPoint[];
    mpi_available?: boolean;
  };
};

export type RunPage = { items: Run[]; total: number; limit: number; offset: number };

export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** FastAPI returns `detail` as a string or as a list of validation errors. */
function detailMessage(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("detail" in body)) return null;
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((d) => (d && typeof d === "object" && "msg" in d ? String(d.msg) : null))
      .filter(Boolean);
    if (msgs.length) return msgs.join("; ");
  }
  return null;
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, init);
  } catch {
    throw new ApiError(`Cannot reach the API at ${API_BASE}. Is the backend running?`, 0);
  }
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    // A 5xx without a JSON body comes from a proxy (Vite answers 500 when the backend is down) or a crash.
    const fallback =
      res.status >= 500 && body === null
        ? `The API at ${API_BASE} is not responding (HTTP ${res.status}). Is the backend running?`
        : `Request failed (HTTP ${res.status})`;
    throw new ApiError(detailMessage(body) ?? fallback, res.status);
  }
  if (body === null) throw new ApiError("The API returned an invalid response.", res.status);
  return body as T;
}

export const getHealth = () => request<Health>("/health");

export const getDefaultMessages = () =>
  request<{ messages: string[] }>("/messages/default").then((d) => d.messages);

export const getBenchmarkMessages = (count: number) =>
  request<{ messages: string[] }>(`/messages/benchmark?count=${count}`).then((d) => d.messages);

export const analyze = (messages: string[], processors: number, mode: Mode) =>
  request<AnalyzeResult>("/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, processors, mode }),
  });

export const runBenchmark = (count: number, processorCounts: number[]) =>
  request<BenchmarkResult>(
    `/benchmark?${new URLSearchParams({ count: String(count), processor_counts: processorCounts.join(",") })}`,
  );

export const listHistory = (limit: number, offset: number, kind?: RunKind) =>
  request<RunPage>(
    `/history?${new URLSearchParams({ limit: String(limit), offset: String(offset), ...(kind ? { kind } : {}) })}`,
  );

export const deleteRun = (id: number) => request<void>(`/history/${id}`, { method: "DELETE" });
