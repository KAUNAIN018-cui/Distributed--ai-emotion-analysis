import type { TimelineBlock, TimelineData } from "../api";
import { formatSeconds } from "../lib";

const PHASE_COLORS: Record<string, string> = {
  init: "bg-faint",
  sync: "bg-amber-500",
  gather: "bg-violet-500",
  done: "bg-pos",
};

// One hue per MPI rank (the slider allows up to 8 ranks).
export const RANK_COLORS = [
  "bg-indigo-600",
  "bg-teal-600",
  "bg-orange-500",
  "bg-sky-600",
  "bg-fuchsia-600",
  "bg-lime-600",
  "bg-rose-500",
  "bg-stone-500",
];

function blockColor(block: TimelineBlock) {
  if (block.phase !== "compute") return PHASE_COLORS[block.phase] ?? "bg-faint";
  return RANK_COLORS[Math.max(block.rank, 0) % RANK_COLORS.length];
}

export function ProcessingTimeline({ title, data }: { title: string; data: TimelineData }) {
  const span = Math.max(data.span, 1e-9);
  const computeBlocks = data.blocks.filter((b) => b.phase === "compute");
  const ranks = [...new Set(computeBlocks.map((b) => b.rank).filter((r) => r >= 0))].sort((a, b) => a - b);
  const phases = [...new Set(data.blocks.map((b) => b.phase))].filter((p) => p !== "compute");

  return (
    <figure className="min-w-0 rounded-md border border-line p-4">
      <figcaption className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-semibold text-ink">{title}</span>
        <span className="num text-xs text-muted">
          {data.processors} process{data.processors === 1 ? "" : "es"} · span {formatSeconds(data.span)}
        </span>
      </figcaption>
      {data.description && <p className="mb-2 text-xs text-muted">{data.description}</p>}
      {data.truncated && (
        <p className="mb-2 text-xs text-warn">
          Showing an evenly spaced sample of messages; the full list is in the results table.
        </p>
      )}

      <ul className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted" aria-label="Legend">
        {ranks.map((r) => (
          <li key={`r${r}`} className="flex items-center gap-1">
            <span aria-hidden="true" className={`size-2 rounded-sm ${RANK_COLORS[r % RANK_COLORS.length]}`} />
            Rank {r}
          </li>
        ))}
        {phases.map((p) => (
          <li key={p} className="flex items-center gap-1">
            <span aria-hidden="true" className={`size-2 rounded-sm ${PHASE_COLORS[p] ?? "bg-faint"}`} />
            {p}
          </li>
        ))}
      </ul>

      <ol className="max-h-72 space-y-1 overflow-y-auto pr-1" aria-label={`${title} blocks`}>
        {data.blocks.map((block, i) => {
          const dur = block.end - block.start;
          const left = (block.start / span) * 100;
          const width = Math.max((dur / span) * 100, 0.6);
          const desc = `${block.label}${block.message ? ` — “${block.message}”` : ""}, ${formatSeconds(dur)}`;
          return (
            <li key={i} className="flex items-center gap-2 text-[11px]" title={desc}>
              <span className="w-14 shrink-0 truncate text-muted">
                {block.rank >= 0 ? `Rank ${block.rank}` : "MPI"}
              </span>
              <div className="relative h-4 flex-1 rounded-sm bg-sunken">
                <div
                  className={`absolute inset-y-0.5 rounded-sm ${blockColor(block)}`}
                  style={{ left: `${Math.min(left, 99.4)}%`, width: `${width}%` }}
                />
              </div>
              <span className="num w-16 shrink-0 text-right text-faint">{formatSeconds(dur)}</span>
              <span className="sr-only">{desc}</span>
            </li>
          );
        })}
      </ol>

      {ranks.length > 1 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="mb-2 text-xs font-medium text-ink">Busy time per rank (sampled messages)</p>
          <ul className="space-y-1">
            {ranks.map((rank) => {
              const onRank = computeBlocks.filter((b) => b.rank === rank);
              const total = onRank.reduce((s, b) => s + (b.end - b.start), 0);
              return (
                <li key={rank} className="flex items-center gap-2 text-[11px]">
                  <span className="w-14 shrink-0 text-muted">Rank {rank}</span>
                  <div className="h-2 flex-1 rounded-sm bg-sunken">
                    <div
                      className={`h-full rounded-sm ${RANK_COLORS[rank % RANK_COLORS.length]}`}
                      style={{ width: `${(total / span) * 100}%` }}
                    />
                  </div>
                  <span className="num w-28 shrink-0 text-right text-muted">
                    {onRank.length} msg · {formatSeconds(total)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </figure>
  );
}
