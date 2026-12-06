import { useState } from "react";
import type { MessageResult } from "../api";
import { countLabels, LABELS } from "../lib";
import { Button, LabelBadge } from "./ui";

const PAGE = 100;

export function ResultsTable({ results, showRank }: { results: MessageResult[]; showRank: boolean }) {
  const [filter, setFilter] = useState<string>("All");
  const [limit, setLimit] = useState(PAGE);
  const counts = countLabels(results);
  const rows = filter === "All" ? results : results.filter((r) => r.label === filter);
  const visible = rows.slice(0, limit);

  return (
    <div>
      <div role="group" aria-label="Filter by sentiment" className="mb-3 flex flex-wrap gap-1.5">
        {["All", ...LABELS].map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => {
              setFilter(f);
              setLimit(PAGE);
            }}
            className={`min-h-8 rounded-md border px-3 text-xs font-medium ${
              filter === f ? "border-ink bg-ink text-white" : "border-line-strong text-muted hover:text-ink"
            }`}
          >
            {f} <span className="num opacity-70">{f === "All" ? results.length : counts[f]}</span>
          </button>
        ))}
      </div>

      <div className="max-h-[28rem] overflow-auto rounded-md border border-line">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <caption className="sr-only">Per-message sentiment results</caption>
          <thead className="sticky top-0 bg-sunken text-xs text-muted">
            <tr>
              <th scope="col" className="w-12 px-3 py-2 font-medium">#</th>
              <th scope="col" className="px-3 py-2 font-medium">Message</th>
              <th scope="col" className="w-28 px-3 py-2 font-medium">Sentiment</th>
              <th scope="col" className="w-24 px-3 py-2 text-right font-medium">Compound</th>
              {showRank && <th scope="col" className="w-16 px-3 py-2 text-right font-medium">Rank</th>}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => {
              const n = results.indexOf(r) + 1;
              return (
                <tr key={n} className="border-t border-line align-top">
                  <td className="num px-3 py-2 text-faint">{n}</td>
                  <td className="px-3 py-2 text-ink">{r.message}</td>
                  <td className="px-3 py-2">
                    <LabelBadge label={r.label} />
                  </td>
                  <td className="num px-3 py-2 text-right text-ink">{r.compound.toFixed(3)}</td>
                  {showRank && <td className="num px-3 py-2 text-right text-muted">{r.rank}</td>}
                </tr>
              );
            })}
            {!visible.length && (
              <tr>
                <td colSpan={showRank ? 5 : 4} className="px-3 py-6 text-center text-sm text-muted">
                  No {filter.toLowerCase()} messages in this run.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {rows.length > limit && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>
            Showing {limit.toLocaleString()} of {rows.length.toLocaleString()}
          </span>
          <Button onClick={() => setLimit((l) => l + PAGE)}>Show {Math.min(PAGE, rows.length - limit)} more</Button>
        </div>
      )}
    </div>
  );
}
