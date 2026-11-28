"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cn, num } from "@/lib/format";

/* Single-series charts in the brand tangerine (--viz-series). Every chart has a hover
 * layer and a screen-reader table, axes and grid stay recessive, and text always uses
 * text tokens, never the series colour. */

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry?.contentRect.width ?? 0)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis maximum and evenly spaced ticks (0 / 5 / 10 / 15 …). */
function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

export interface Point {
  label: string;
  /** Longer label for the tooltip. */
  title?: string;
  value: number;
}

function SrTable({ caption, points, unit }: { caption: string; points: Point[]; unit: string }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">Period</th>
          <th scope="col">{unit}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((p) => (
          <tr key={p.label}>
            <td>{p.title ?? p.label}</td>
            <td>{p.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tooltip({ x, width, title, value, unit, sub }: { x: number; width: number; title: string; value: number; unit: string; sub?: string }) {
  const left = Math.min(Math.max(x, 70), Math.max(width - 70, 70));
  return (
    <div
      className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs shadow-[0_8px_24px_rgba(20,20,19,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
      style={{ left }}
    >
      <p className="whitespace-nowrap font-medium text-[var(--text-muted)]">{title}</p>
      <p className="tabular whitespace-nowrap font-semibold text-[var(--text-primary)]">
        {num(value)} {unit}
      </p>
      {sub && <p className="tabular whitespace-nowrap text-[var(--text-muted)]">{sub}</p>}
    </div>
  );
}

/** Area-line chart over days, with crosshair + tooltip. */
export function LineChart({
  points,
  unit,
  caption,
  height = 220,
  subFor,
}: {
  points: Point[];
  unit: string;
  caption: string;
  height?: number;
  subFor?: (index: number) => string | undefined;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const padL = 36;
  const padR = 12;
  const padT = 12;
  const padB = 26;
  const ticks = useMemo(() => niceTicks(Math.max(...points.map((p) => p.value), 0)), [points]);
  const top = ticks[ticks.length - 1] ?? 1;
  const innerW = Math.max(width - padL - padR, 1);
  const innerH = height - padT - padB;
  const x = (i: number) => padL + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / top) * innerH;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const area = points.length
    ? `${line} L${x(points.length - 1).toFixed(1)},${padT + innerH} L${x(0).toFixed(1)},${padT + innerH} Z`
    : "";
  const labelIdx = points.length > 2 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : points.map((_, i) => i);
  const last = points.length - 1;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = Math.round(((px - padL) / innerW) * (points.length - 1));
    setHover(Math.min(Math.max(i, 0), points.length - 1));
  }

  const active = hover ?? null;
  const activePoint = active != null ? points[active] : undefined;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={caption}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
          className="touch-pan-y select-none"
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width - padR} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth={1} />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-[var(--text-muted)] text-[11px]">
                {num(t)}
              </text>
            </g>
          ))}
          {labelIdx.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={height - 6}
              textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
              className="fill-[var(--text-muted)] text-[11px]"
            >
              {points[i]?.label}
            </text>
          ))}
          <path d={area} fill="var(--viz-series-wash)" />
          <path d={line} fill="none" stroke="var(--viz-series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {activePoint && active != null ? (
            <>
              <line x1={x(active)} x2={x(active)} y1={padT} y2={padT + innerH} stroke="var(--border-strong)" strokeWidth={1} />
              <circle cx={x(active)} cy={y(activePoint.value)} r={5} fill="var(--viz-series)" stroke="var(--bg-surface)" strokeWidth={2} />
            </>
          ) : (
            points[last] && (
              <circle cx={x(last)} cy={y(points[last].value)} r={4.5} fill="var(--viz-series)" stroke="var(--bg-surface)" strokeWidth={2} />
            )
          )}
        </svg>
      )}
      {activePoint && active != null && (
        <Tooltip
          x={x(active)}
          width={width}
          title={activePoint.title ?? activePoint.label}
          value={activePoint.value}
          unit={unit}
          sub={subFor?.(active)}
        />
      )}
      <SrTable caption={caption} points={points} unit={unit} />
    </div>
  );
}

/** Vertical columns (hours of the day, grades) with a per-column tooltip. */
export function ColumnChart({
  points,
  unit,
  caption,
  height = 180,
  showEveryLabel = true,
}: {
  points: Point[];
  unit: string;
  caption: string;
  height?: number;
  showEveryLabel?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 30;
  const padT = 10;
  const padB = 24;
  const ticks = useMemo(() => niceTicks(Math.max(...points.map((p) => p.value), 0), 3), [points]);
  const top = ticks[ticks.length - 1] ?? 1;
  const innerW = Math.max(width - padL, 1);
  const innerH = height - padT - padB;
  const band = innerW / Math.max(points.length, 1);
  const barW = Math.min(24, Math.max(band - 2, 2));
  const y = (v: number) => padT + innerH - (v / top) * innerH;
  const active = hover != null ? points[hover] : undefined;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={caption} onPointerLeave={() => setHover(null)} className="select-none">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={padL} x2={width} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth={1} />
              <text x={padL - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-[var(--text-muted)] text-[11px]">
                {num(t)}
              </text>
            </g>
          ))}
          {points.map((p, i) => {
            const cx = padL + band * i + band / 2;
            const h = Math.max(padT + innerH - y(p.value), p.value > 0 ? 2 : 0);
            const r = Math.min(4, barW / 2, h);
            const x0 = cx - barW / 2;
            const yTop = padT + innerH - h;
            const d =
              h > 0
                ? `M${x0},${padT + innerH} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + barW - r} Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r} V${padT + innerH} Z`
                : "";
            const showLabel = showEveryLabel || i % 3 === 0;
            return (
              <g key={p.label} onPointerEnter={() => setHover(i)}>
                <rect x={padL + band * i} y={padT} width={band} height={innerH + padB} fill="transparent" />
                {d && <path d={d} fill="var(--viz-series)" opacity={hover == null || hover === i ? 1 : 0.45} />}
                {showLabel && (
                  <text x={cx} y={height - 6} textAnchor="middle" className="fill-[var(--text-muted)] text-[11px]">
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {active && hover != null && (
        <Tooltip x={padL + band * hover + band / 2} width={width} title={active.title ?? active.label} value={active.value} unit={unit} />
      )}
      <SrTable caption={caption} points={points} unit={unit} />
    </div>
  );
}

/** Ranked horizontal bars with the label and value as text above each bar. */
export function BarList({
  items,
  unit,
  emptyText = "No data yet",
  format = (n: number) => num(n),
}: {
  items: { label: string; value: number; hint?: string }[];
  unit: string;
  emptyText?: string;
  format?: (n: number) => string;
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  const total = items.reduce((s, i) => s + i.value, 0);
  if (!items.length || total === 0) {
    return <p className="py-6 text-center text-sm text-[var(--text-muted)]">{emptyText}</p>;
  }
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => (
        <li key={item.label} title={`${item.label}: ${format(item.value)} ${unit}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-[var(--text-secondary)]">
              {item.label}
              {item.hint && <span className="ml-1.5 text-[var(--text-muted)]">{item.hint}</span>}
            </span>
            <span className="tabular shrink-0 font-semibold text-[var(--text-primary)]">
              {format(item.value)}
              <span className="ml-1.5 font-normal text-[var(--text-muted)]">{Math.round((item.value / total) * 100)}%</span>
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--viz-track)]">
            <div
              className={cn("h-full rounded-full bg-[var(--viz-series)]")}
              style={{ width: `${Math.max((item.value / max) * 100, 1.5)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Thin meter for a single percentage (accuracy, average score). */
export function Meter({ value, label }: { value: number | null; label: string }) {
  const v = value == null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="flex items-center gap-2" title={label}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[var(--viz-track)]" aria-hidden="true">
        <div className="h-full rounded-full bg-[var(--viz-series)]" style={{ width: `${v}%` }} />
      </div>
      <span className="tabular text-[13px] font-semibold text-[var(--text-primary)]">{value == null ? "–" : `${Math.round(v)}%`}</span>
    </div>
  );
}
