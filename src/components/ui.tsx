import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Card({
  id,
  title,
  description,
  actions,
  children,
  className = "",
}: {
  id: string;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={`rounded-lg border border-line bg-surface p-4 sm:p-6 ${className}`}
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="text-base font-semibold text-ink">
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

const BUTTON = {
  primary: "bg-accent text-white hover:bg-accent-hover disabled:bg-line-strong",
  secondary:
    "border border-line-strong bg-surface text-ink hover:bg-sunken disabled:text-faint",
} as const;

export function Button({
  variant = "secondary",
  busy = false,
  className = "",
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof BUTTON; busy?: boolean }) {
  return (
    <button
      type="button"
      aria-busy={busy || undefined}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed ${BUTTON[variant]} ${className}`}
      {...props}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
    />
  );
}

const NOTICE = {
  info: "border-line bg-sunken text-muted",
  warn: "border-warn/30 bg-warn-soft text-warn",
  error: "border-neg/30 bg-neg-soft text-neg",
} as const;

export function Notice({
  tone,
  children,
  action,
}: {
  tone: keyof typeof NOTICE;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${NOTICE[tone]}`}
    >
      <div className="min-w-0 break-words">{children}</div>
      {action}
    </div>
  );
}

export const LABEL_STYLE: Record<string, { text: string; bg: string; bar: string }> = {
  Positive: { text: "text-pos", bg: "bg-pos-soft", bar: "bg-pos" },
  Neutral: { text: "text-neu", bg: "bg-neu-soft", bar: "bg-neu" },
  Negative: { text: "text-neg", bg: "bg-neg-soft", bar: "bg-neg" },
};

export function LabelBadge({ label }: { label: string }) {
  const s = LABEL_STYLE[label] ?? LABEL_STYLE.Neutral;
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${s.text} ${s.bg}`}>
      {label}
    </span>
  );
}
