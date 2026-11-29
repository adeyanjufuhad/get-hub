"use client";

import { ImageOff, RotateCw } from "lucide-react";
import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { cn } from "@/lib/cn";

function withRetryParam(src: string, attempt: number): string {
  if (attempt <= 0) return src;
  const sep = src.includes("?") ? "&" : "?";
  return `${src}${sep}_r=${attempt}`;
}

export interface ResilientImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> {
  src: string;
  fallbackClassName?: string;
}

/**
 * Image element built for campus mobile networks:
 * - Resets cleanly whenever `src` changes (e.g. stepping between practice/exam questions).
 * - Automatically retries once after a short backoff on transient network failures.
 * - Shows a compact reload fallback instead of a broken-image icon if loading still fails.
 */
export function ResilientImage({
  src,
  alt = "",
  className,
  fallbackClassName,
  onError,
  onLoad,
  ...rest
}: ResilientImageProps) {
  const [state, setState] = useState<{ src: string; attempt: number; failed: boolean }>({
    src,
    attempt: 0,
    failed: false,
  });

  // Reset synchronously during render when `src` changes so old question images never linger.
  const active =
    state.src === src ? state : { src, attempt: 0, failed: false };

  useEffect(() => {
    if (state.src !== src) {
      setState({ src, attempt: 0, failed: false });
    }
  }, [src, state.src]);

  // Auto-retry once on first failure (transient 3G drop or SW cache glitch).
  useEffect(() => {
    if (!active.failed || active.attempt >= 1) return;
    const timer = window.setTimeout(() => {
      setState((prev) =>
        prev.src === src && prev.failed && prev.attempt < 1
          ? { src, attempt: prev.attempt + 1, failed: false }
          : prev
      );
    }, 450);
    return () => window.clearTimeout(timer);
  }, [active.failed, active.attempt, src]);

  if (active.failed && active.attempt >= 1) {
    return (
      <div
        role="img"
        aria-label={alt || "Image failed to load"}
        className={cn(
          "flex min-h-[120px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-subtle)]/60 p-4 text-center text-xs text-[var(--text-muted)]",
          fallbackClassName
        )}
      >
        <ImageOff className="h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
        <span className="max-w-[32ch] text-balance">
          Could not load diagram. Check your connection and try again.
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setState((prev) => ({
              src,
              attempt: (prev.src === src ? prev.attempt : 1) + 1,
              failed: false,
            }));
          }}
          className="pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] cursor-pointer"
        >
          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
          Reload diagram
        </button>
      </div>
    );
  }

  const resolvedSrc = withRetryParam(src, active.attempt);

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={`${src}#${active.attempt}`}
      src={resolvedSrc}
      alt={alt}
      className={className}
      onLoad={(e) => {
        if (state.src !== src || state.failed) {
          setState({ src, attempt: active.attempt, failed: false });
        }
        onLoad?.(e);
      }}
      onError={(e) => {
        setState((prev) => ({
          src,
          attempt: prev.src === src ? prev.attempt : 0,
          failed: true,
        }));
        onError?.(e);
      }}
      {...rest}
    />
  );
}
