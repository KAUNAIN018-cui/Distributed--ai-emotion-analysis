// Pure helpers shared by components (covered by src/lib.test.ts).

import type { Limits } from "./api";

// Used until /api/health reports the server's limits (defaults of backend/settings.py).
export const DEFAULT_LIMITS: Limits = {
  max_processes: 8,
  max_messages: 5000,
  max_message_length: 2000,
  max_total_chars: 200_000,
  max_benchmark_messages: 2000,
};

/** One message per non-empty line, trimmed. */
export function parseMessages(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export const LABELS = ["Positive", "Neutral", "Negative"] as const;

export function countLabels(results: ReadonlyArray<{ label: string }>): Record<string, number> {
  const counts: Record<string, number> = { Positive: 0, Neutral: 0, Negative: 0 };
  for (const r of results) counts[r.label] = (counts[r.label] ?? 0) + 1;
  return counts;
}

/** Seconds as a readable duration: µs/ms below one second. */
export function formatSeconds(s: number): string {
  if (!Number.isFinite(s)) return "—";
  if (s === 0) return "0 s";
  if (s < 1e-3) return `${(s * 1e6).toFixed(0)} µs`;
  if (s < 1) return `${(s * 1e3).toFixed(s < 0.01 ? 2 : 1)} ms`;
  return `${s.toFixed(2)} s`;
}

/** Evenly spaced "nice" axis ticks from 0 to at least `max`. */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0) || !Number.isFinite(max)) return [0, 1];
  const raw = max / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = 0; v < max + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)));
  if (ticks[ticks.length - 1] < max) ticks.push(Number((ticks.length * step).toPrecision(12)));
  return ticks;
}

/** First client-side reason the API would reject these messages, or null. */
export function validateMessages(messages: string[], limits: Limits): string | null {
  if (!messages.length) return "Enter at least one message, one per line.";
  if (messages.length > limits.max_messages)
    return `The API accepts at most ${limits.max_messages.toLocaleString()} messages per run (you have ${messages.length.toLocaleString()}).`;
  const i = messages.findIndex((m) => m.length > limits.max_message_length);
  if (i >= 0) return `Message ${i + 1} is longer than ${limits.max_message_length.toLocaleString()} characters.`;
  const total = messages.reduce((n, m) => n + m.length, 0);
  if (total > limits.max_total_chars)
    return `All messages together may total at most ${limits.max_total_chars.toLocaleString()} characters (you have ${total.toLocaleString()}).`;
  return null;
}
