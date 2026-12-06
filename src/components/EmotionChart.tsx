import { countLabels, LABELS } from "../lib";
import { LABEL_STYLE } from "./ui";

export function EmotionChart({ results }: { results: ReadonlyArray<{ label: string; compound: number }> }) {
  const counts = countLabels(results);
  const total = results.length;
  const mean = total ? results.reduce((s, r) => s + r.compound, 0) / total : 0;
  const pct = (n: number) => (total ? (n / total) * 100 : 0);

  return (
    <figure>
      <figcaption className="sr-only">Sentiment distribution</figcaption>
      {/* Single stacked bar: proportions at a glance. */}
      <div className="flex h-3 overflow-hidden rounded-sm bg-sunken" aria-hidden="true">
        {LABELS.map((l) =>
          counts[l] ? (
            <div key={l} className={LABEL_STYLE[l].bar} style={{ width: `${pct(counts[l])}%` }} />
          ) : null,
        )}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        {LABELS.map((l) => (
          <div key={l}>
            <dt className={`flex items-center gap-1.5 text-xs font-medium ${LABEL_STYLE[l].text}`}>
              <span aria-hidden="true" className={`size-2 rounded-sm ${LABEL_STYLE[l].bar}`} />
              {l}
            </dt>
            <dd className="num mt-0.5 text-lg font-semibold text-ink">
              {counts[l].toLocaleString()}
              <span className="ml-1 text-xs font-normal text-muted">{pct(counts[l]).toFixed(0)}%</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted">
        Mean VADER compound score: <span className="num text-ink">{mean.toFixed(3)}</span>
        <span className="text-faint"> (−1 most negative, +1 most positive)</span>
      </p>
    </figure>
  );
}
