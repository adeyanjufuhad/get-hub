"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { refreshSession } from "@/lib/api";
import { cn, initials, num } from "@/lib/format";

export function Card({
  title,
  subtitle,
  action,
  children,
  className,
  bodyClassName,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("min-w-0 rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{subtitle}</p>}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </header>
      )}
      <div className={cn("p-4 sm:p-5", title || action ? "pt-3 sm:pt-4" : "", bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  detail,
  icon: Icon,
  live,
}: {
  label: string;
  value: number | string;
  detail?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  live?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-medium text-[var(--text-muted)]">{label}</p>
        {live ? (
          <span className="live-dot h-2 w-2 shrink-0 rounded-full bg-[var(--success)]" aria-label="Live" />
        ) : (
          Icon && <Icon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        )}
      </div>
      <p className="tabular mt-2 text-[26px] font-semibold leading-none tracking-tight text-[var(--text-primary)]">
        {typeof value === "number" ? num(value) : value}
      </p>
      {detail && <p className="mt-2 truncate text-xs text-[var(--text-muted)]">{detail}</p>}
    </div>
  );
}

export function Avatar({
  name,
  color,
  url,
  className,
}: {
  name: string | null | undefined;
  color?: string | null;
  url?: string | null;
  className?: string;
}) {
  const rawUrl = url || "";
  const [state, setState] = useState<{ url: string; retried: boolean; failed: boolean }>({
    url: rawUrl,
    retried: false,
    failed: false,
  });

  useEffect(() => {
    if (state.url !== rawUrl) {
      setState({ url: rawUrl, retried: false, failed: false });
    }
  }, [rawUrl, state.url]);

  const active = state.url === rawUrl ? state : { url: rawUrl, retried: false, failed: false };
  const imgSrc =
    rawUrl && !active.failed
      ? active.retried
        ? `${rawUrl}${rawUrl.includes("?") ? "&" : "?"}_r=1`
        : rawUrl
      : "";

  async function handleError() {
    if (!rawUrl) return;
    if (!active.retried && rawUrl.startsWith("/api/v1/")) {
      const ok = await refreshSession();
      if (ok) {
        setState({ url: rawUrl, retried: true, failed: false });
        return;
      }
    }
    setState({ url: rawUrl, retried: true, failed: true });
  }

  return (
    <span
      translate="no"
      className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] text-[11px] font-bold text-white", className)}
      style={{ backgroundColor: color || "#686660" }}
    >
      {imgSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={imgSrc}
          src={imgSrc}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onError={() => {
            void handleError();
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "success" | "warning" | "danger" | "accent"; children: React.ReactNode }) {
  const tones = {
    neutral: "bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
    success: "bg-[var(--success-soft)] text-[var(--success)]",
    warning: "bg-[var(--warning-soft)] text-[var(--warning)]",
    danger: "bg-[var(--danger-soft)] text-[var(--danger)]",
    accent: "bg-[var(--accent-soft)] text-[var(--accent)]",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold", tones[tone])}>
      {children}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-[12px] bg-[var(--bg-subtle)] p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "pressable min-h-[32px] cursor-pointer whitespace-nowrap rounded-[10px] px-2.5 text-xs font-semibold",
            value === o.value
              ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(20,20,19,0.08)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const fieldClass =
  "min-h-[40px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]";

export function Pager({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  const from = total ? offset + 1 : 0;
  const to = Math.min(offset + limit, total);
  const btn =
    "pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-default disabled:opacity-40";
  return (
    <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
      <span className="tabular">
        {num(from)}–{num(to)} of {num(total)}
      </span>
      <div className="flex gap-1.5">
        <button type="button" className={btn} disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={btn} disabled={to >= total} onClick={() => onChange(offset + limit)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-[12px]", className)} aria-hidden="true" />;
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--danger)]/25 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
      <span>{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="pressable cursor-pointer rounded-[10px] px-3 py-1.5 text-xs font-semibold underline-offset-2 hover:underline">
          Try again
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}
